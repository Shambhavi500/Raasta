import {
  assessRoutePath,
  assessSegment,
  DEFAULT_SAFETY_WEIGHTS,
  haversineMetres,
  type AssessedSegment,
  type EmergencyFacility,
  type SafetySegmentRaw,
  type SafetyWeights,
  type TimeBucket,
} from '../../../shared/safetyCore.mjs'
import type { PublicConcernReport } from '../safety-platform/types'

export type {
  AssessedSegment,
  EmergencyFacility,
  FactorAssessment,
  RouteSafetySummary,
  SafetyAssessment,
  SafetySegmentRaw,
  SafetyWeights,
  TimeBucket,
} from '../../../shared/safetyCore.mjs'
export { DEFAULT_SAFETY_WEIGHTS, assessRoutePath, assessSegment, haversineMetres }

export interface CrimeSourceSummary {
  id: string
  title: string
  url: string
  granularity: string
  note: string
}

export interface CrimeStatisticsContext {
  schemaVersion: string
  cityId: string
  status: string
  streetLevelAvailable: boolean
  granularity: string
  publicationYear: number
  sources: CrimeSourceSummary[]
  verifiedQualitativeContext: Array<{
    jurisdiction: string
    granularity: string
    publicationYear: number
    metric: string
    value: number
    unit: string
    sourceRef: string
  }>
  limitations: string[]
  records: unknown[]
}

export interface SafetyBundle {
  city: {
    cityId: string
    cityName: string
    state: string
    country: string
    bbox: [number, number, number, number]
    emergencyContacts: Array<{ id: string; label: string; number: string; verified: boolean }>
    defaultWeights: SafetyWeights
    corridorAreas: Array<{ id: string; label: string; lat: number; lon: number; radiusM: number }>
  }
  generatedOn: string
  sources: Array<{ id: string; title: string; url: string; retrieved: string; note: string }>
  segments: SafetySegmentRaw[]
  facilities: EmergencyFacility[]
  pedestrianSegments: Array<{ id: string; roadClass: string; lengthM: number; points: [number, number][] }>
  crimeContext: CrimeStatisticsContext
}

let cachedBundle: Promise<SafetyBundle> | undefined

export function loadSafetyBundle(): Promise<SafetyBundle> {
  cachedBundle ??= (async () => {
    const apiBase = (import.meta.env.VITE_SAFETY_API_URL as string | undefined)?.trim().replace(/\/+$/, '')
    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/safety/map`, { signal: AbortSignal.timeout(3000) })
        if (res.ok) {
          const data = await res.json() as {
            city: SafetyBundle['city']
            generatedOn: string
            sources: SafetyBundle['sources']
            segments: SafetySegmentRaw[]
            facilities: EmergencyFacility[]
            pedestrianSegments: SafetyBundle['pedestrianSegments']
            crimeContext: CrimeStatisticsContext
          }
          if (Array.isArray(data.segments) && data.segments.length > 0) {
            return {
              city: data.city,
              generatedOn: data.generatedOn,
              sources: data.sources,
              segments: data.segments,
              facilities: data.facilities,
              pedestrianSegments: data.pedestrianSegments,
              crimeContext: data.crimeContext,
            }
          }
        }
      } catch {
        // Fall back seamlessly to offline bundled assets
      }
    }

    const [segMod, facMod, pedMod, crimeMod] = await Promise.all([
      import('../data/safety/safety_segments.json'),
      import('../data/safety/emergency_facilities.json'),
      import('../data/safety/pedestrian_corridors.json'),
      import('../data/safety/crime_statistics.json'),
    ])
    const segData = segMod.default as unknown as {
      city: SafetyBundle['city']
      generatedOn: string
      sources: SafetyBundle['sources']
      segments: SafetySegmentRaw[]
    }
    const facData = facMod.default as unknown as { facilities: EmergencyFacility[] }
    const pedData = pedMod.default as unknown as { segments: SafetyBundle['pedestrianSegments'] }
    const crimeData = crimeMod.default as unknown as CrimeStatisticsContext
    return {
      city: segData.city,
      generatedOn: segData.generatedOn,
      sources: segData.sources,
      segments: segData.segments,
      facilities: facData.facilities,
      pedestrianSegments: pedData.segments,
      crimeContext: crimeData,
    }
  })()
  return cachedBundle
}

export function buildAssessedSegments(
  bundle: SafetyBundle,
  concerns: PublicConcernReport[],
  timeBucket: TimeBucket,
  weights: SafetyWeights = DEFAULT_SAFETY_WEIGHTS,
): AssessedSegment[] {
  const communityInput = concerns.map(c => ({
    category: c.category,
    areaId: c.areaId,
    status: c.status,
    createdAt: c.createdAt,
    expiresAt: c.expiresAt,
    corroborations: c.corroborations,
    duplicateOfId: c.duplicateOfId,
    approxLat: c.approxLat,
    approxLon: c.approxLon,
  }))
  return bundle.segments.map(seg => ({
    ...seg,
    assessment: assessSegment(seg, {
      weights,
      timeBucket,
      communityReports: communityInput,
    }),
  }))
}

export function findNearbyFacilities(
  facilities: EmergencyFacility[],
  lat: number,
  lon: number,
  limit = 6,
): Array<EmergencyFacility & { distanceM: number }> {
  return facilities
    .map(fac => ({ ...fac, distanceM: Math.round(haversineMetres(lat, lon, fac.lat, fac.lon)) }))
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, limit)
}

export const SAFETY_MANDATORY_DISCLAIMER =
  'Raasta provides an indicative assessment based on available public data, mapped infrastructure and community observations. ' +
  'It does not predict criminal activity or guarantee personal safety. Data may be incomplete, outdated or geographically imprecise. ' +
  'Use your judgement and contact emergency services when necessary.'
