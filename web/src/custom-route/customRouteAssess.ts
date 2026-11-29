import { snapCustomPath, type CustomPathResult, type LatLon } from '../engine'
import {
  assessRoutePath,
  buildAssessedSegments,
  loadSafetyBundle,
  type AssessedSegment,
  type SafetyBundle,
  type TimeBucket,
} from '../safety-intelligence/service'
import type { PublicConcernReport } from '../safety-platform/types'
import { itemKey } from '../ui'
import type { CustomRouteAssessment, CustomRouteSegmentInfo } from './customRouteTypes'

const EARTH_RADIUS_M = 6_371_000
const WALK_PACE_KMH = 4.5
const FACILITY_RADIUS_M = 800
const CONCERN_RADIUS_M = 900
const ACTIVE_CONCERN_STATUSES = new Set<string>([
  'MODERATED',
  'ASSIGNED',
  'IN_PROGRESS',
  'OFFICIAL_DOCUMENTED',
])

export const CUSTOM_ROUTE_UNVERIFIED_WARNING =
  'Manually drawn, unverified path — some or all segments could not snap to mapped walkable streets (not a validated travel itinerary).'

export const CUSTOM_ROUTE_INSUFFICIENT_DATA_WARNING =
  'Includes sectors with limited or insufficient mapped data. Absence of data never implies safety.'

export const CUSTOM_ROUTE_NO_FARE_WARNING =
  'Fares are not estimated for arbitrary user-drawn routes.'

export const CUSTOM_ROUTE_DISCLAIMER_WARNING =
  'Indicative assessment only — never guarantees safety.'

export interface BuildCustomRouteAssessmentParams {
  originId: string
  destinationId: string
  originName: string
  destinationName: string
  originPoint: LatLon
  destinationPoint: LatLon
  waypoints: LatLon[]
  departMin: number
  concerns: PublicConcernReport[]
  snappedResult?: CustomPathResult | null
}

export interface AssessCustomRouteSyncParams extends BuildCustomRouteAssessmentParams {
  bundle: SafetyBundle
  id?: string
  createdAt?: number
}

export function haversineDistanceM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}

export function pathDistanceM(points: LatLon[]): number {
  if (points.length < 2) return 0
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += haversineDistanceM(points[i - 1], points[i])
  }
  return total
}

function timeBucketForMinute(departMin: number): TimeBucket {
  const minuteOfDay = ((departMin % 1440) + 1440) % 1440
  return (minuteOfDay >= 19 * 60 || minuteOfDay < 6 * 60) ? 'NIGHT' : 'DAY'
}

function buildFallbackSegments(fullWaypoints: LatLon[]): CustomRouteSegmentInfo[] {
  const segments: CustomRouteSegmentInfo[] = []
  for (let i = 0; i < fullWaypoints.length - 1; i++) {
    const from = fullWaypoints[i]
    const to = fullWaypoints[i + 1]
    segments.push({
      from,
      to,
      points: [from, to],
      lengthM: Math.round(haversineDistanceM(from, to)),
      snapped: false,
    })
  }
  return segments
}

function collectMatchedSegments(points: LatLon[], assessedSegments: AssessedSegment[]): AssessedSegment[] {
  const matched = new Map<string, AssessedSegment>()
  for (const pt of points) {
    for (const seg of assessedSegments) {
      const [[s, w], [n, e]] = seg.bounds
      if (pt.lat >= s && pt.lat <= n && pt.lon >= w && pt.lon <= e) {
        matched.set(seg.id, seg)
      }
    }
  }
  return [...matched.values()]
}

function sampleRoutePoints(points: LatLon[]): LatLon[] {
  if (points.length === 0) return []
  const step = Math.max(1, Math.floor(points.length / 45))
  const sampled: LatLon[] = []
  for (let i = 0; i < points.length; i += step) {
    sampled.push(points[i])
  }
  return sampled
}

export function assessCustomRouteSync(params: AssessCustomRouteSyncParams): CustomRouteAssessment {
  const {
    originId,
    destinationId,
    originName,
    destinationName,
    originPoint,
    destinationPoint,
    waypoints,
    departMin,
    concerns,
    snappedResult,
    bundle,
    id,
    createdAt,
  } = params

  const nowMs = createdAt ?? Date.now()
  const cleanWaypoints = waypoints.map(wp => ({ lat: wp.lat, lon: wp.lon }))
  const fullWaypoints: LatLon[] = [
    { lat: originPoint.lat, lon: originPoint.lon },
    ...cleanWaypoints,
    { lat: destinationPoint.lat, lon: destinationPoint.lon },
  ]

  const hasValidSnap = Boolean(snappedResult && snappedResult.points.length >= 2)
  const points = hasValidSnap ? snappedResult!.points : fullWaypoints
  const segments: CustomRouteSegmentInfo[] = hasValidSnap
    ? snappedResult!.segments
    : buildFallbackSegments(fullWaypoints)
  const totalDistanceM = hasValidSnap
    ? snappedResult!.totalDistanceM
    : Math.round(pathDistanceM(fullWaypoints))
  const isRoadNetworkValidated = hasValidSnap ? snappedResult!.isRoadNetworkValidated : false
  const snappedSegmentCount = hasValidSnap ? snappedResult!.snappedSegmentCount : 0
  const totalSegmentCount = hasValidSnap ? snappedResult!.totalSegmentCount : segments.length
  const streetIndicators = hasValidSnap ? snappedResult!.streetIndicators : null

  const estimatedDurationMin = isRoadNetworkValidated
    ? Math.max(1, Math.round((totalDistanceM / 1000) / WALK_PACE_KMH * 60))
    : null

  const timeBucket = timeBucketForMinute(departMin)
  const assessedSegments = buildAssessedSegments(bundle, concerns, timeBucket)
  const safetySummary = assessRoutePath(points, assessedSegments, bundle.facilities)

  const matchedSegments = collectMatchedSegments(points, assessedSegments)
  const insufficientDataSectorsCount = matchedSegments.filter(
    seg => seg.assessment.indicatorScore === null,
  ).length

  const sampledPoints = sampleRoutePoints(points)
  const nearbyPoliceIds = new Set<string>()
  const nearbyHospitalIds = new Set<string>()
  for (const pt of sampledPoints) {
    for (const fac of bundle.facilities) {
      if (fac.kind !== 'police' && fac.kind !== 'hospital') continue
      const d = haversineDistanceM(pt, { lat: fac.lat, lon: fac.lon })
      if (d <= FACILITY_RADIUS_M) {
        if (fac.kind === 'police') nearbyPoliceIds.add(fac.id)
        else nearbyHospitalIds.add(fac.id)
      }
    }
  }

  const matchedAreaIds = new Set(matchedSegments.map(seg => seg.areaId))
  const activeModeratedConcernsCount = concerns.filter(concern => {
    if (!ACTIVE_CONCERN_STATUSES.has(concern.status) || concern.duplicateOfId) return false
    if (concern.expiresAt && nowMs >= concern.expiresAt) return false
    if (matchedAreaIds.has(concern.areaId)) return true
    if (typeof concern.approxLat === 'number' && typeof concern.approxLon === 'number') {
      const approxPoint = { lat: concern.approxLat, lon: concern.approxLon }
      return sampledPoints.some(pt => haversineDistanceM(pt, approxPoint) <= CONCERN_RADIUS_M)
    }
    return false
  }).length

  const warnings: string[] = []
  if (!isRoadNetworkValidated) {
    warnings.push(CUSTOM_ROUTE_UNVERIFIED_WARNING)
  }
  if (
    insufficientDataSectorsCount > 0
    || safetySummary.confidenceLabel === 'INSUFFICIENT'
    || safetySummary.confidenceLabel === 'LOW'
  ) {
    warnings.push(CUSTOM_ROUTE_INSUFFICIENT_DATA_WARNING)
  }
  warnings.push(CUSTOM_ROUTE_NO_FARE_WARNING)
  warnings.push(CUSTOM_ROUTE_DISCLAIMER_WARNING)

  return {
    id: id ?? itemKey(),
    originId,
    destinationId,
    originName,
    destinationName,
    waypoints: cleanWaypoints,
    points,
    segments,
    totalDistanceM,
    estimatedDurationMin,
    isRoadNetworkValidated,
    snappedSegmentCount,
    totalSegmentCount,
    safetySummary,
    nearbyPoliceCount: nearbyPoliceIds.size,
    nearbyHospitalCount: nearbyHospitalIds.size,
    activeModeratedConcernsCount,
    insufficientDataSectorsCount,
    streetIndicators,
    warnings,
    createdAt: nowMs,
  }
}

export async function buildCustomRouteAssessment(
  params: BuildCustomRouteAssessmentParams,
): Promise<CustomRouteAssessment> {
  const fullWaypoints: LatLon[] = [
    { lat: params.originPoint.lat, lon: params.originPoint.lon },
    ...params.waypoints.map(wp => ({ lat: wp.lat, lon: wp.lon })),
    { lat: params.destinationPoint.lat, lon: params.destinationPoint.lon },
  ]

  const [snappedResult, bundle] = await Promise.all([
    params.snappedResult !== undefined
      ? Promise.resolve(params.snappedResult)
      : snapCustomPath(fullWaypoints, params.departMin).catch(() => null),
    loadSafetyBundle(),
  ])

  return assessCustomRouteSync({
    ...params,
    snappedResult,
    bundle,
  })
}
