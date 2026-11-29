import geometryBundle from '@raasta-assets/route_geometry.json'
import geometrySources from '@raasta-assets/geometry_sources.json'
import type { LatLon, Leg } from './model'

export type GeometryClassification =
  | 'SOURCE_PROVIDED'
  | 'NETWORK_RECONSTRUCTED'
  | 'APPROXIMATE'
  | 'SCHEMATIC'
  | 'UNAVAILABLE'

export interface BundledSegment {
  mode: string
  route: string
  from: string
  to: string
  classification: GeometryClassification
  sourceId: string
  lengthM: number
  points: LatLon[]
}

interface RawSegment {
  mode: string
  route: string
  from: string
  to: string
  classification: GeometryClassification
  sourceId: string
  lengthM: number
  points: [number, number][]
}

const rawSegments = (geometryBundle as unknown as { segments: Record<string, RawSegment> }).segments

export const classificationLabels: Record<GeometryClassification, string> = {
  SOURCE_PROVIDED: 'Source-provided geometry',
  NETWORK_RECONSTRUCTED: 'Network-reconstructed geometry',
  APPROXIMATE: 'Approximate geometry',
  SCHEMATIC: 'Schematic geometry',
  UNAVAILABLE: 'Unavailable geometry',
}

export const passengerGeometryLabels: Record<GeometryClassification, string> = {
  SOURCE_PROVIDED: 'Mapped track geometry',
  NETWORK_RECONSTRUCTED: 'Mapped road/path geometry',
  APPROXIMATE: 'Approximate connector',
  SCHEMATIC: 'Schematic line',
  UNAVAILABLE: 'Map shape unavailable',
}

export function segmentKey(leg: Pick<Leg, 'mode' | 'route' | 'from' | 'to'>): string {
  return `${leg.mode}|${leg.route ?? ''}|${leg.from}|${leg.to}`
}

export function bundledSegment(leg: Pick<Leg, 'mode' | 'route' | 'from' | 'to'>): BundledSegment | undefined {
  const entry = rawSegments[segmentKey(leg)]
  if (!entry || entry.points.length < 2) return undefined
  return {
    mode: entry.mode,
    route: entry.route,
    from: entry.from,
    to: entry.to,
    classification: entry.classification,
    sourceId: entry.sourceId,
    lengthM: entry.lengthM,
    points: entry.points.map(([lat, lon]) => ({ lat, lon })),
  }
}

export function geometrySourceInfo(sourceId: string) {
  return geometrySources.sources.find(source => source.id === sourceId)
}

export const bundledGeometrySources = geometrySources
