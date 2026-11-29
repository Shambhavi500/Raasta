import { fallbackPath, locatePlace } from './engine/geo'
import { bundledSegment, type GeometryClassification } from './engine/route-geometry'
import type { Journey, Leg } from './engine/model'
import type { MapPath, MapPin, MapPoint } from './MapPanel'

export { locatePlace as placePoint, pointAlong as pointAlongPath } from './engine/geo'

const modeColors = { BUS: '#F59E0B', METRO: '#38BDF8', AUTO: '#10B981' }

export function journeyMapPins(journey: Journey): MapPin[] {
  const first = journey.legs[0]
  const last = journey.legs.at(-1)
  const pins: MapPin[] = []
  const seen = new Set<string>()

  function add(label: string | undefined, kind: MapPin['kind'], color?: string, role?: 'station' | 'destination') {
    if (!label) return
    const point = locatePlace(label, role)
    if (!point) return
    const key = `${point.lat.toFixed(6)},${point.lon.toFixed(6)}:${kind}`
    if (!seen.has(key)) {
      seen.add(key)
      pins.push({ point, label, kind, color })
    }
  }

  add(first?.from, 'origin')
  add(last?.to, 'destination', undefined, last && (last.mode === 'WALK' || last.mode === 'AUTO') ? 'destination' : undefined)
  for (const leg of journey.legs) {
    if (leg.mode === 'WALK') continue
    const color = modeColors[leg.mode]
    const stationRole = leg.mode === 'METRO' ? 'station' : undefined
    add(leg.from, 'stop', color, stationRole)
    add(leg.to, 'stop', color, stationRole ?? (leg.mode === 'AUTO' ? 'destination' : undefined))
  }
  return pins
}

export function legGeometryInfo(
  leg: Leg,
  routeShape?: (leg: Leg) => MapPoint[] | undefined,
): { points: MapPoint[]; classification: GeometryClassification; sourceId?: string } {
  const custom = routeShape?.(leg)
  if (custom && custom.length > 2) {
    return { points: custom, classification: 'NETWORK_RECONSTRUCTED', sourceId: 'street_graph' }
  }
  const bundled = bundledSegment(leg)
  if (bundled) {
    return {
      points: bundled.points,
      classification: bundled.classification,
      sourceId: bundled.sourceId,
    }
  }
  const fallback = fallbackPath(leg)
  return {
    points: fallback,
    classification: fallback.length >= 2 ? 'SCHEMATIC' : 'UNAVAILABLE',
  }
}

export function journeyMapPaths(
  journey: Journey,
  routeShape?: (leg: Leg) => MapPoint[] | undefined,
  doneLegs = 0,
): MapPath[] {
  return journey.legs.map((leg, index) => {
    const info = legGeometryInfo(leg, routeShape)
    return {
      points: info.points,
      mode: leg.mode,
      classification: info.classification,
      sourceId: info.sourceId,
      approximate: info.classification === 'APPROXIMATE' || info.classification === 'SCHEMATIC',
      faded: index < doneLegs,
    }
  })
}
