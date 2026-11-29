import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import fixtures from '../../../docs/web/algorithm-parity.tsv?raw'
import {
  autoFare, busFare, corridor, dataChecks, defaultPreferences, fallbackPath, isWithin, journeyProgress,
  paidFare, plan, recover, recoverAtTransfer, recoverFromStop, stepJourney, tradeoffs, versusOriginal, versusWaiting,
} from './index'
import type { Evidence, Goal, PlanResult } from './model'
import { StreetGraph, route } from './street-graph'
import { StreetRouting } from './street-routing'

const lines = fixtures.trimEnd().split(/\r?\n/).filter(line => !line.startsWith('#'))
let routing: StreetRouting

function readGraph() {
  const data = readFileSync(new URL('../../../app/app/src/main/assets/street_graph.bin', import.meta.url))
  return StreetGraph.read(Uint8Array.from(data).buffer)
}

function serialize(values: unknown[]) {
  return values.map(value => value ?? '-').join(',')
}

function verifyPlan(result: PlanResult, kotlin: string, evidence: Evidence[]) {
  const [ranked, unavailable, waiting] = kotlin.split('|')
  const expected = ranked.split(';').map(line => line.split(','))
  expect(result.ranked).toHaveLength(expected.length)
  for (const [index, { journey, score, highlights }] of result.ranked.entries()) {
    const row = expected[index]
    expect(serialize([
      journey.kind, journey.busRoute, journey.totalMin, journey.fare, journey.waitMin,
      journey.walkM, journey.transfers, journey.confidence,
    ])).toBe(row.slice(0, 8).join(','))
    expect(score).toBeCloseTo(Number(row[8]), 10)
    expect(serialize([journey.retriesFailedRoute, highlights.join(':')])).toBe(row.slice(9, 11).join(','))
    const legs = journey.legs.map(leg => serialize([
      leg.mode, leg.startMin, leg.waitMin, leg.moveMin, leg.distanceM, leg.fare, leg.timeBasis, leg.fareBasis,
    ]).replaceAll(',', ':')).join('/')
    expect(legs).toBe(row[11])
    const reference = result.ranked[index === 0 ? 1 : 0]?.journey
    const trade = tradeoffs(journey, reference, evidence)
    expect(serialize([trade.pros.length, trade.cons.length])).toBe(row.slice(12).join(','))
  }
  expect(result.unavailable.map(option =>
    serialize([option.kind, option.busRoute, option.metroOpensAt, option.metroClosesBy]),
  ).join(';')).toBe(unavailable)
  const wait = versusWaiting(result)
  expect(wait ? serialize([wait.failedRoute, wait.minutesSooner, wait.extraFare]) : '').toBe(waiting)
}

describe('shared Kotlin results', () => {
  for (const line of lines) {
    const [operation, from, target, departure, goals, modifier, expected] = line.split('\t')
    const minute = Number(departure)
    const preferences = {
      goals: goals ? goals.split(',') as Goal[] : [],
      safetyAware: operation === 'street',
      avoidLongWalks: modifier === 'walk',
    }
    const evidence: Evidence[] = modifier === 'report'
      ? [{ condition: 'BUS_LATE_OR_MISSING', place: 'Kharadi Gaon', route: '235' }]
      : []
    it([operation, from, target, departure, goals || 'balanced', modifier].join(' '), () => {
      if (operation === 'stop') {
        verifyPlan(recoverFromStop(from, target, minute, modifier, preferences), expected, evidence)
      } else if (operation === 'transfer') {
        verifyPlan(recoverAtTransfer(target, minute, modifier === 'true', preferences), expected, evidence)
      } else if (operation === 'activity') {
        routing ??= new StreetRouting(readGraph())
        const spots = routing.activity(minute)
        const [summary, sample] = expected.split('|')
        expect(serialize([
          spots.length, spots.reduce((count, spot) => count + spot.openPlaces, 0),
          Math.max(...spots.map(spot => spot.openPlaces)),
        ])).toBe(summary)
        for (const [index, cell] of sample.split(';').entries()) {
          const [lat, lon, open] = cell.split(',').map(Number)
          expect(spots[index].at.lat).toBeCloseTo(lat, 10)
          expect(spots[index].at.lon).toBeCloseTo(lon, 10)
          expect(spots[index].openPlaces).toBe(open)
          expect(spots[index].radiusM).toBe(230)
          expect(spots[index].intensity).toBeCloseTo(0.12 + 0.5 * (1 - Math.exp(-open / 6)), 10)
        }
      } else if (operation === 'street') {
        routing ??= new StreetRouting(readGraph())
        const actual = plan(from, target, minute, preferences).ranked.map(({ journey }) => {
          const routes = routing.analyse(journey, true)
          return serialize([
            journey.kind, journey.busRoute, routes?.changedLegs,
            routes?.shortestExposure.score, routes?.safestExposure.score,
            routes && Math.trunc(routes.safestExposure.longestGapM), routes?.safestExposure.openPlaces,
            routes?.safest.totalMin, routes?.safest.fare, routes?.safest.walkM,
            routes?.safestShapes.map(path => path?.length ?? 0).join(':'),
          ])
        })
        expect(actual).toEqual(expected.split(';'))
      } else {
        verifyPlan(plan(from, target, minute, preferences, evidence), expected, evidence)
      }
    })
  }
})

describe('fare, simulation and street boundaries', () => {
  it('applies inclusive distance slabs and the after-midnight surcharge', () => {
    const { pmpmlFareSlabs, autoFare: rule } = corridor.fares
    expect(busFare(pmpmlFareSlabs, 5)).toBe(10)
    expect(busFare(pmpmlFareSlabs, 5.01)).toBe(20)
    expect(busFare(pmpmlFareSlabs, 25)).toBeUndefined()
    expect(autoFare(rule, 6.21, 21 * 60)).toBe(124)
    expect(autoFare(rule, 6.21, 24 * 60 + 30)).toBe(155)
    expect(autoFare(rule, 6.21, 5 * 60)).toBe(124)
    expect(isWithin(30, 23 * 60, 60)).toBe(true)
    expect(isWithin(60, 23 * 60, 60)).toBe(false)
  })

  it('accounts for boarding and previously paid fare across both recovery points', () => {
    const journey = plan('wtc', 'vanaj', 540).ranked.find(option => option.journey.busRoute === '235')!.journey
    const bus = journey.legs.find(leg => leg.mode === 'BUS')!
    const atBus = stepJourney(journey, journey.departMin, journey.totalMin, [])
    expect(atBus).toEqual({ minute: 560, awaitingBoarding: 1, arrived: false })
    expect(journeyProgress(journey, atBus.minute, true).waiting).toBe(true)
    expect(paidFare(journey, atBus.minute, true)).toBe(0)
    const missedBus = recover(journey, 'vanaj', atBus.minute, true, 'BUS_DID_NOT_COME')
    expect(missedBus.type).toBe('options')
    if (missedBus.type === 'options') {
      expect(missedBus.recovery.place).toBe('Kharadi Gaon')
      expect(missedBus.recovery.failedRoute).toBe('235')
      const retry = missedBus.recovery.result.ranked.find(option => option.journey.retriesFailedRoute)!.journey
      expect(retry.legs[0].startMin + retry.legs[0].waitMin).toBe(570)
    }
    expect(recover(journey, 'vanaj', atBus.minute + 1, false, 'RUNNING_LATE')).toEqual({ type: 'none', reason: 'ON_BOARD' })
    const metro = journey.legs.find(leg => leg.mode === 'METRO')!
    const paid = paidFare(journey, metro.startMin)
    expect(paid).toBe(bus.fare)
    const missedTrain = recover(journey, 'vanaj', metro.startMin, false, 'MISSED_CONNECTION')
    expect(missedTrain.type).toBe('options')
    if (missedTrain.type === 'options') {
      expect(missedTrain.recovery.place).toBe('Ramwadi Metro')
      const option = missedTrain.recovery.result.ranked.find(candidate => candidate.journey.kind === 'METRO')!.journey
      expect(versusOriginal(journey, paid, option)).toEqual({ lateMin: expect.any(Number), extraFare: 0 })
    }
    expect(stepJourney(journey, atBus.minute, journey.totalMin, [1])).toEqual({ minute: journey.arriveMin, arrived: true })
    expect(fallbackPath(metro).length).toBeGreaterThan(2)
  })

  it('shows source age, approximate service and unknown step-free access', () => {
    const preferences = { ...defaultPreferences, goals: ['ACCESSIBILITY'] as Goal[], safetyAware: true }
    const result = plan('wtc', 'vanaj', 1260, preferences)
    const fresh = Object.fromEntries(dataChecks(result, preferences, '2026-10-24', 0, 1, 'PARTIAL').map(check => [check.topic, check]))
    expect(fresh.BUS_TIMES.status).toBe('ESTIMATE')
    expect(fresh.STREET_SAFETY.status).toBe('ESTIMATE')
    expect(fresh.STEP_FREE_ACCESS.status).toBe('UNKNOWN')
    expect(fresh.RIDER_REPORTS.extra).toBe(1)
    expect(dataChecks(result, preferences, '2027-06-01').find(check => check.topic === 'METRO_FARES')?.status).toBe('OUTDATED')
  })

  it('enforces one-way driving while retaining walking access', () => {
    const nodes = [{ lat: 18.5, lon: 73.9 }, { lat: 18.5002, lon: 73.9 }]
    const edge = {
      a: 0, b: 1, lengthM: 22, roadClass: 5, flags: 7, openByHour: new Uint8Array(24),
      allDay: 0, lateHelp: 0, transit: 0, cameras: 0, via: [],
    }
    const graph = new StreetGraph(nodes, [edge], [])
    const length = () => edge.lengthM
    expect(route(graph, 0, 1, 'DRIVE', length)?.nodes).toEqual([0, 1])
    expect(route(graph, 1, 0, 'DRIVE', length)).toBeNull()
    expect(route(graph, 1, 0, 'WALK', length)?.nodes).toEqual([1, 0])
  })

  it('rejects a corrupt graph', () => {
    expect(() => StreetGraph.read(new ArrayBuffer(12))).toThrow('Invalid street graph header')
  })
})
