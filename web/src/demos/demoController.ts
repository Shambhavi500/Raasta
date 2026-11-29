import {
  analyseJourney, applyStreetRanking, journeyOptions, plan, stepJourney,
  type Evidence, type Journey, type JourneyRoutes,
} from '../engine'
import type { ActiveTrip } from '../ActiveJourney'
import type { PlanSnapshot, RouteChoice, RouteVariant } from '../Routes'
import type { TripInput } from '../Planner'
import type { DemoScenario } from './scenarioTypes'

export interface PreparedDemo {
  scenario: DemoScenario
  input: TripInput
  snapshot: PlanSnapshot
  selectedIndex: number
  variant: RouteVariant
  trip: ActiveTrip | null
}

function pickOptionIndex(options: RouteChoice[], scenario: DemoScenario): number {
  if (!options.length) return 0
  if (scenario.preferredBusRoute) {
    const idx = options.findIndex(choice => choice.ranked.journey.busRoute === scenario.preferredBusRoute)
    if (idx >= 0) return idx
  }
  if (scenario.preferredKind) {
    const idx = options.findIndex(choice => choice.ranked.journey.kind === scenario.preferredKind)
    if (idx >= 0) return idx
  }
  return 0
}

function advanceTripForDemo(journey: Journey, scenario: DemoScenario): {
  minute: number
  confirmed: number[]
  awaitingBoarding?: number
  paused: boolean
} {
  let minute = journey.departMin
  const confirmed: number[] = []
  let awaitingBoarding: number | undefined

  if (scenario.advanceTo === 'bus_due') {
    const busIndex = journey.legs.findIndex(leg => leg.mode === 'BUS')
    if (busIndex >= 0) {
      const bus = journey.legs[busIndex]
      const boardAt = bus.startMin + bus.waitMin
      const stepped = stepJourney(journey, minute, Math.max(0, boardAt - minute + 1), confirmed)
      minute = stepped.minute
      awaitingBoarding = stepped.awaitingBoarding
      return { minute, confirmed, awaitingBoarding, paused: true }
    }
  }

  if (scenario.advanceTo === 'metro_wait') {
    const metroIndex = journey.legs.findIndex(leg => leg.mode === 'METRO')
    if (metroIndex >= 0) {
      for (let i = 0; i < metroIndex; i++) {
        if (journey.legs[i].mode === 'BUS') confirmed.push(i)
      }
      minute = journey.legs[metroIndex].startMin
      return { minute, confirmed, awaitingBoarding: undefined, paused: true }
    }
  }

  return { minute, confirmed, awaitingBoarding: undefined, paused: false }
}

export async function prepareDemoScenario(scenario: DemoScenario, evidence: Evidence[]): Promise<PreparedDemo> {
  const input: TripInput = {
    originId: scenario.originId,
    destinationId: scenario.destinationId,
    departAt: scenario.departAt,
  }
  const result = plan(scenario.originId, scenario.destinationId, scenario.departAt, scenario.preferences, evidence)
  const streets = new Map<Journey, JourneyRoutes | null>()
  let streetFailed = false
  if (scenario.preferences.safetyAware) {
    const found = await Promise.allSettled(
      journeyOptions(result).map(async ({ journey }) => [journey, await analyseJourney(journey, true)] as const),
    )
    for (const item of found) {
      if (item.status === 'fulfilled') streets.set(...item.value)
      else streetFailed = true
    }
    streetFailed ||= ![...streets.values()].some(Boolean)
  }

  const ranked = applyStreetRanking(result, streets)
  const options: RouteChoice[] = journeyOptions(ranked).map(option => ({
    ranked: option,
    street: streets.get(option.journey) ?? null,
  }))

  const snapshot: PlanSnapshot = {
    result: ranked,
    options,
    preferences: scenario.preferences,
    departure: scenario.departAt,
    streetFailed,
  }

  const selectedIndex = pickOptionIndex(options, scenario)
  const variant: RouteVariant = scenario.preferences.safetyAware ? 'safest' : 'shortest'
  let trip: ActiveTrip | null = null

  if (scenario.targetScreen === 'journey' && options[selectedIndex]) {
    const choice = options[selectedIndex]
    const journey = (variant === 'safest' ? choice.street?.safest : choice.street?.shortest) ?? choice.ranked.journey
    const shapes = variant === 'safest' ? choice.street?.safestShapes : choice.street?.shortestShapes
    const state = advanceTripForDemo(journey, scenario)
    trip = {
      original: journey,
      journey,
      shapes,
      destinationId: scenario.destinationId,
      preferences: scenario.preferences,
      minute: state.minute,
      confirmed: state.confirmed,
      awaitingBoarding: state.awaitingBoarding,
      arrived: false,
      paused: state.paused,
      speed: 2,
      paidBefore: 0,
      ridesBefore: 0,
      reroutes: 0,
    }
  }

  return { scenario, input, snapshot, selectedIndex, variant, trip }
}
