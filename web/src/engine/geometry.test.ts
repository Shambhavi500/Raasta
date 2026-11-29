import { describe, expect, it } from 'vitest'
import {
  bundledGeometrySources, bundledSegment, classificationLabels, corridor, distanceM, fallbackPath,
  journeyProgress, locatePlace, plan, pointAlong, recoverAtTransfer, recoverFromStop,
} from './index'
import { journeyMapPaths, journeyMapPins } from '../mapGeometry'

describe('bundled route geometry and validation', () => {
  it('provides validated geometry for all planned and recovery legs', () => {
    for (const origin of corridor.origins) {
      for (const destination of corridor.destinations) {
        for (const minute of [9 * 60, 16 * 60, 22 * 60 + 15]) {
          const result = plan(origin.id, destination.id, minute)
          for (const { journey } of result.ranked) {
            const paths = journeyMapPaths(journey)
            expect(paths).toHaveLength(journey.legs.length)
            for (const [i, leg] of journey.legs.entries()) {
              const path = paths[i]
              expect(path.points.length).toBeGreaterThanOrEqual(2)
              if (leg.mode === 'BUS') {
                expect(path.classification).toBe('NETWORK_RECONSTRUCTED')
                expect(path.points.length).toBeGreaterThan(20)
                expect(path.approximate).toBe(false)
              } else if (leg.mode === 'METRO') {
                expect(path.classification).toBe('SOURCE_PROVIDED')
                expect(path.points.length).toBeGreaterThan(50)
                expect(path.approximate).toBe(false)
              } else if (leg.mode === 'AUTO') {
                expect(path.classification).toBe('NETWORK_RECONSTRUCTED')
                expect(path.points.length).toBeGreaterThan(20)
                expect(path.approximate).toBe(false)
              }
            }
          }
        }
      }
    }

    for (const rp of corridor.recoveryPoints) {
      for (const dest of corridor.destinations) {
        const rec = recoverFromStop(rp.id, dest.id, 9 * 60 + 20, '235')
        for (const { journey } of rec.ranked) {
          for (const path of journeyMapPaths(journey)) {
            expect(path.points.length).toBeGreaterThanOrEqual(2)
          }
        }
      }
    }

    for (const dest of corridor.destinations) {
      const tr = recoverAtTransfer(dest.id, 21 * 60, false)
      for (const { journey } of tr.ranked) {
        for (const path of journeyMapPaths(journey)) {
          expect(path.points.length).toBeGreaterThanOrEqual(2)
        }
      }
    }
  })

  it('distinguishes Deccan Gymkhana and Anand Nagar metro stations from destinations', () => {
    const deccanMetro = locatePlace('Deccan Gymkhana', 'station')!
    const deccanDest = locatePlace('Deccan Gymkhana', 'destination')!
    expect(distanceM(deccanMetro, deccanDest)).toBeGreaterThan(100)

    const journey = plan('wtc', 'deccan', 16 * 60).ranked.find(o => o.journey.busRoute === '235')!.journey
    const walkLeg = journey.legs.at(-1)!
    expect(walkLeg.mode).toBe('WALK')
    expect(walkLeg.from).toBe('Deccan Gymkhana')
    expect(walkLeg.to).toBe('Deccan Gymkhana')

    const walkGeom = bundledSegment(walkLeg)!
    expect(walkGeom.classification).toBe('NETWORK_RECONSTRUCTED')
    expect(walkGeom.points.length).toBeGreaterThan(3)
    expect(distanceM(walkGeom.points[0], deccanMetro)).toBeLessThan(30)
    expect(distanceM(walkGeom.points.at(-1)!, deccanDest)).toBeLessThan(30)

    const fallback = fallbackPath(walkLeg)
    expect(distanceM(fallback[0], fallback[1])).toBeGreaterThan(100)

    const pins = journeyMapPins(journey)
    expect(pins.some(p => p.kind === 'destination' && distanceM(p.point, deccanDest) < 5)).toBe(true)
    expect(pins.some(p => p.kind === 'stop' && distanceM(p.point, deccanMetro) < 5)).toBe(true)
  })

  it('interpolates simulated movement along multi-point bus and metro polylines', () => {
    const journey = plan('wtc', 'deccan', 16 * 60).ranked.find(o => o.journey.busRoute === '235')!.journey
    const busIndex = journey.legs.findIndex(leg => leg.mode === 'BUS')
    const busLeg = journey.legs[busIndex]
    const busPath = journeyMapPaths(journey)[busIndex].points
    const boardAt = busLeg.startMin + busLeg.waitMin

    const startPos = journeyProgress(journey, boardAt, false, busPath).position!
    const midPos = journeyProgress(journey, boardAt + busLeg.moveMin / 2, false, busPath).position!
    const directMid = pointAlong([busPath[0], busPath.at(-1)!], 0.5)!

    expect(distanceM(startPos, busPath[0])).toBeLessThan(1)
    // Midpoint along real road path differs from straight-line chord midpoint by > 300 m.
    expect(distanceM(midPos, directMid)).toBeGreaterThan(300)
  })

  it('includes consistent source metadata for every geometry classification', () => {
    expect(Object.keys(classificationLabels)).toEqual([
      'SOURCE_PROVIDED',
      'NETWORK_RECONSTRUCTED',
      'APPROXIMATE',
      'SCHEMATIC',
      'UNAVAILABLE',
    ])
    expect(bundledGeometrySources.sources.length).toBeGreaterThanOrEqual(4)
  })
})
