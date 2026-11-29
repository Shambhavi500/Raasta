import { corridor } from './model'
import type { LatLon, Leg } from './model'

const places = new Map<string, LatLon>()
const stations = new Map<string, LatLon>()
const destinations = new Map<string, LatLon>()

for (const station of corridor.metro.stations) {
  places.set(station.name, station)
  stations.set(station.name, station)
}
const transfer = stations.get(corridor.metro.transferStation)!
places.set(`${corridor.metro.transferStation} Metro`, transfer)
places.set(`${corridor.metro.transferStation} Metro platform`, transfer)
for (const origin of corridor.origins) {
  places.set(origin.name, origin)
  for (const access of origin.accessToMetro) {
    if (access.type !== 'bus') continue
    places.set(access.boardStop.name, access.boardStop)
    places.set(access.alightStop.name, access.alightStop)
  }
}
for (const place of corridor.recoveryPoints) places.set(place.name, place)
for (const dest of corridor.destinations) {
  places.set(dest.name, dest)
  destinations.set(dest.name, dest)
}

export function locatePlace(name: string, role?: 'station' | 'destination'): LatLon | undefined {
  const place = role === 'station'
    ? (stations.get(name) ?? places.get(name))
    : role === 'destination'
      ? (destinations.get(name) ?? places.get(name))
      : places.get(name)
  return place ? { lat: place.lat, lon: place.lon } : undefined
}

export function fallbackPath(leg: Leg): LatLon[] {
  const fromRole = leg.mode === 'METRO' || (leg.mode === 'WALK' && stations.has(leg.from) && destinations.has(leg.to))
    ? 'station'
    : undefined
  const toRole = leg.mode === 'METRO'
    ? 'station'
    : (leg.mode === 'WALK' || leg.mode === 'AUTO') && destinations.has(leg.to)
      ? 'destination'
      : undefined
  const from = locatePlace(leg.from, fromRole)
  const to = locatePlace(leg.to, toRole)
  if (!from || !to) return []
  if (leg.mode !== 'METRO') return [from, to]
  const lineStations = corridor.metro.stations
  const a = lineStations.findIndex(station => station.name === leg.from)
  const b = lineStations.findIndex(station => station.name === leg.to)
  if (a < 0 || b < 0) return [from, to]
  const path = lineStations.slice(Math.min(a, b), Math.max(a, b) + 1).map(({ lat, lon }) => ({ lat, lon }))
  return a <= b ? path : path.reverse()
}

export function distanceM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}

export function pointAlong(path: LatLon[], fraction: number): LatLon | undefined {
  if (path.length <= 1 || fraction <= 0) return path[0]
  if (fraction >= 1) return path.at(-1)
  const lengths = path.slice(1).map((point, index) => distanceM(path[index], point))
  let remaining = lengths.reduce((total, length) => total + length, 0) * fraction
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]
    if (remaining <= length && length > 0) {
      const fractionOfSegment = remaining / length
      const a = path[index]
      const b = path[index + 1]
      return { lat: a.lat + (b.lat - a.lat) * fractionOfSegment, lon: a.lon + (b.lon - a.lon) * fractionOfSegment }
    }
    remaining -= length
  }
  return path.at(-1)
}
