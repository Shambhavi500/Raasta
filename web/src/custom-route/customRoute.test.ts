import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareBookingDraft } from '../booking/bookingEngine'
import { autoFare, busFare, corridor, type CustomPathResult, type LatLon } from '../engine'
import { StreetGraph } from '../engine/street-graph'
import { StreetRouting } from '../engine/street-routing'
import { loadSafetyBundle, type SafetyBundle } from '../safety-intelligence/service'
import type { PublicConcernReport } from '../safety-platform/types'
import {
  CUSTOM_ROUTE_DISCLAIMER_WARNING,
  CUSTOM_ROUTE_INSUFFICIENT_DATA_WARNING,
  CUSTOM_ROUTE_NO_FARE_WARNING,
  CUSTOM_ROUTE_UNVERIFIED_WARNING,
  assessCustomRouteSync,
  buildCustomRouteAssessment,
  haversineDistanceM,
  pathDistanceM,
  segmentsToMapPaths,
} from './customRouteAssess'

const origin = corridor.origins[0]
const destination = corridor.destinations[0]
const midpoint: LatLon = {
  lat: (origin.lat + destination.lat) / 2,
  lon: (origin.lon + destination.lon) / 2,
}

describe('Custom Route Drawing & Assessment', () => {
  it('computes haversine and polyline path distances accurately across waypoint sequences', () => {
    expect(haversineDistanceM(origin, origin)).toBe(0)
    expect(pathDistanceM([])).toBe(0)
    expect(pathDistanceM([origin])).toBe(0)

    const direct = haversineDistanceM(origin, destination)
    const viaMid = pathDistanceM([origin, midpoint, destination])
    expect(direct).toBeGreaterThan(1000)
    expect(Math.abs(viaMid - direct)).toBeLessThan(20)

    const detour: LatLon = { lat: midpoint.lat + 0.01, lon: midpoint.lon + 0.01 }
    const detourDist = pathDistanceM([origin, detour, destination])
    expect(detourDist).toBeGreaterThan(direct)
  })

  it('falls back to an unverified straight-line polyline when street snapping is unavailable', async () => {
    const bundle = await loadSafetyBundle()
    const assessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [midpoint],
      departMin: 14 * 60,
      concerns: [],
      snappedResult: null,
      bundle,
    })

    expect(assessment.waypoints).toEqual([midpoint])
    expect(assessment.points).toEqual([
      { lat: origin.lat, lon: origin.lon },
      midpoint,
      { lat: destination.lat, lon: destination.lon },
    ])
    expect(assessment.segments).toHaveLength(2)
    expect(assessment.segments.every(s => !s.snapped)).toBe(true)
    expect(assessment.isRoadNetworkValidated).toBe(false)
    expect(assessment.snappedSegmentCount).toBe(0)
    expect(assessment.totalSegmentCount).toBe(2)
    expect(assessment.estimatedDurationMin).toBeNull()
    expect(assessment.streetIndicators).toBeNull()
    expect(assessment.totalDistanceM).toBe(
      Math.round(pathDistanceM([{ lat: origin.lat, lon: origin.lon }, midpoint, { lat: destination.lat, lon: destination.lon }])),
    )
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_UNVERIFIED_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_NO_FARE_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_DISCLAIMER_WARNING)
  })

  it('marks route as unverified when only a subset of segments snap', async () => {
    const bundle = await loadSafetyBundle()
    const partialSnap: CustomPathResult = {
      points: [{ lat: origin.lat, lon: origin.lon }, midpoint, { lat: destination.lat, lon: destination.lon }],
      snappedWaypoints: [{ lat: origin.lat, lon: origin.lon }, midpoint, { lat: destination.lat, lon: destination.lon }],
      segments: [
        { from: origin, to: midpoint, points: [origin, midpoint], lengthM: 1200, snapped: true },
        { from: midpoint, to: destination, points: [midpoint, destination], lengthM: 1400, snapped: false },
      ],
      totalDistanceM: 2600,
      isRoadNetworkValidated: false,
      snappedSegmentCount: 1,
      totalSegmentCount: 2,
      streetIndicators: { openPlaces: 4, helpPoints: 1, cameras: 0, darkM: 300, longestGapM: 300 },
    }

    const assessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [midpoint],
      departMin: 21 * 60,
      concerns: [],
      snappedResult: partialSnap,
      bundle,
    })

    expect(assessment.isRoadNetworkValidated).toBe(false)
    expect(assessment.snappedSegmentCount).toBe(1)
    expect(assessment.estimatedDurationMin).toBeNull()
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_UNVERIFIED_WARNING)
  })

  it('validates road-snapped routes and estimates ~4.5 km/h walking duration when Walk mode is chosen', async () => {
    const bundle = await loadSafetyBundle()
    const fullSnap: CustomPathResult = {
      points: [
        { lat: origin.lat, lon: origin.lon },
        { lat: 18.555, lon: 73.92 },
        { lat: destination.lat, lon: destination.lon },
      ],
      snappedWaypoints: [
        { lat: origin.lat, lon: origin.lon },
        midpoint,
        { lat: destination.lat, lon: destination.lon },
      ],
      segments: [
        { from: origin, to: midpoint, points: [origin, { lat: 18.555, lon: 73.92 }, midpoint], lengthM: 1100, snapped: true },
        { from: midpoint, to: destination, points: [midpoint, destination], lengthM: 1150, snapped: true },
      ],
      totalDistanceM: 2250,
      isRoadNetworkValidated: true,
      snappedSegmentCount: 2,
      totalSegmentCount: 2,
      streetIndicators: { openPlaces: 12, helpPoints: 3, cameras: 2, darkM: 150, longestGapM: 150 },
    }

    const assessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [midpoint],
      departMin: 11 * 60,
      transportMode: 'WALK',
      concerns: [],
      snappedResult: fullSnap,
      bundle,
    })

    expect(assessment.isRoadNetworkValidated).toBe(true)
    expect(assessment.estimatedDurationMin).toBe(Math.max(1, Math.round((2250 / 1000) / 4.5 * 60)))
    expect(assessment.estimatedFare).toBe(0)
    expect(assessment.onePassEligible).toBe(false)
    expect(assessment.streetIndicators).toEqual(fullSnap.streetIndicators)
    expect(assessment.warnings).not.toContain(CUSTOM_ROUTE_UNVERIFIED_WARNING)
    expect(assessment.warnings).not.toContain(CUSTOM_ROUTE_NO_FARE_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_DISCLAIMER_WARNING)
  })

  it('computes Safety Intelligence metrics, nearby facilities, moderated concerns, and insufficient-data sectors', async () => {
    const bundle = await loadSafetyBundle()
    const targetSeg = bundle.segments.find(
      s => s.center.lat >= Math.min(origin.lat, destination.lat) - 0.02
        && s.center.lat <= Math.max(origin.lat, destination.lat) + 0.02,
    ) ?? bundle.segments[0]
    const routePoints: LatLon[] = [
      { lat: origin.lat, lon: origin.lon },
      { lat: targetSeg.center.lat, lon: targetSeg.center.lon },
      { lat: destination.lat, lon: destination.lon },
    ]
    const now = Date.now()
    const concerns: PublicConcernReport[] = [
      {
        id: 'c-moderated',
        category: 'POOR_LIGHTING',
        areaId: targetSeg.areaId,
        areaLabel: targetSeg.name,
        placeName: targetSeg.name,
        description: 'Dark stretch near bus stop',
        status: 'MODERATED',
        createdAt: now,
        expiresAt: now + 86_400_000 * 7,
        corroborations: 2,
        syncState: 'local',
        history: [],
      },
      {
        id: 'c-unverified',
        category: 'HARASSMENT_CONCERN',
        areaId: targetSeg.areaId,
        areaLabel: targetSeg.name,
        placeName: targetSeg.name,
        description: 'Awaiting moderator review',
        status: 'AWAITING_REVIEW',
        createdAt: now,
        expiresAt: now + 86_400_000 * 7,
        corroborations: 1,
        syncState: 'local',
        history: [],
      },
    ]

    const snapped: CustomPathResult = {
      points: routePoints,
      snappedWaypoints: routePoints,
      segments: [
        { from: routePoints[0], to: routePoints[1], points: [routePoints[0], routePoints[1]], lengthM: 1200, snapped: true },
        { from: routePoints[1], to: routePoints[2], points: [routePoints[1], routePoints[2]], lengthM: 1300, snapped: true },
      ],
      totalDistanceM: 2500,
      isRoadNetworkValidated: true,
      snappedSegmentCount: 2,
      totalSegmentCount: 2,
      streetIndicators: { openPlaces: 9, helpPoints: 2, cameras: 1, darkM: 0, longestGapM: 0 },
    }

    const sparseBundle: SafetyBundle = {
      ...bundle,
      segments: [
        ...bundle.segments,
        {
          id: 'sparse-custom-sector',
          areaId: 'sparse-custom-area',
          name: 'Sparse Custom Sector',
          corridorTagged: false,
          center: midpoint,
          bounds: [
            [midpoint.lat - 0.005, midpoint.lon - 0.005],
            [midpoint.lat + 0.005, midpoint.lon + 0.005],
          ],
          metrics: {
            streetSegments: 2,
            roadLengthM: 100,
            walkableShare: 0.1,
            pedestrianInfraRatio: 0.1,
            mappedPois: 0,
            dayOpenPois: 0,
            nightOpenPois: 0,
            avgDayActivity: 0,
            avgNightActivity: 0,
            mappedCameras: 0,
            transitSegments: 0,
            lateHelpSegments: 0,
            nearestPoliceM: null,
            nearestMedicalM: null,
            emergencyFacilitiesWithin1200m: 0,
            litTagCoveragePct: null,
            streetLampCount: null,
            lightingDataStatus: 'UNAVAILABLE_IN_SNAPSHOT',
          },
        },
      ],
    }

    const assessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: routePoints[0],
      destinationPoint: routePoints[2],
      waypoints: [midpoint],
      departMin: 21 * 60 + 30,
      concerns,
      snappedResult: {
        ...snapped,
        points: [...routePoints, midpoint],
      },
      bundle: sparseBundle,
      createdAt: now,
    })

    expect(assessment.safetySummary.segmentCount).toBeGreaterThan(0)
    expect(assessment.safetySummary.avgConcernScore).not.toBeNull()
    expect(assessment.safetySummary.maxConcernScore).not.toBeNull()
    expect(assessment.nearbyPoliceCount).toBe(assessment.safetySummary.nearbyPoliceCount)
    expect(assessment.nearbyHospitalCount).toBeGreaterThanOrEqual(0)
    expect(assessment.activeModeratedConcernsCount).toBe(1)
    expect(assessment.insufficientDataSectorsCount).toBeGreaterThanOrEqual(1)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_INSUFFICIENT_DATA_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_NO_FARE_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_DISCLAIMER_WARNING)
    expect('fare' in assessment).toBe(false)
  })

  it('builds assessment asynchronously and falls back safely when worker snapping is unavailable', async () => {
    const assessment = await buildCustomRouteAssessment({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [midpoint],
      departMin: 20 * 60,
      concerns: [],
    })

    expect(assessment.isRoadNetworkValidated).toBe(false)
    expect(assessment.estimatedDurationMin).toBeNull()
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_UNVERIFIED_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_NO_FARE_WARNING)
    expect(assessment.warnings).toContain(CUSTOM_ROUTE_DISCLAIMER_WARNING)
  })

  it('routes 5+ sequential waypoints along real RSG2 streets without duplicate points or shortcuts, and prices Auto/Bus modes', async () => {
    const binPath = resolve(__dirname, '..', '..', '..', 'app', 'app', 'src', 'main', 'assets', 'street_graph.bin')
    const buf = readFileSync(binPath)
    const graph = StreetGraph.read(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
    const routing = new StreetRouting(graph)

    // 5 intermediate waypoints along Pune Kharadi -> Ramwadi -> Bund Garden -> Deccan
    const p1: LatLon = { lat: 18.5535, lon: 73.9380 }
    const p2: LatLon = { lat: 18.5565, lon: 73.9140 }
    const p3: LatLon = { lat: 18.5480, lon: 73.8920 }
    const p4: LatLon = { lat: 18.5345, lon: 73.8775 }
    const p5: LatLon = { lat: 18.5220, lon: 73.8540 }

    const snap2 = routing.snapCustomPath([origin, p1, p2], 16 * 60, 'DRIVE', false)
    expect(snap2.segments).toHaveLength(2)
    expect(snap2.isRoadNetworkValidated).toBe(true)

    const snap3 = routing.snapCustomPath([origin, p1, p2, p3], 16 * 60, 'DRIVE', false)
    expect(snap3.segments).toHaveLength(3)
    expect(snap3.isRoadNetworkValidated).toBe(true)
    // Adding P3 preserves Origin->P1->P2 prefix and appends only P2->P3
    expect(snap3.segments[0].points).toEqual(snap2.segments[0].points)
    expect(snap3.segments[1].points).toEqual(snap2.segments[1].points)
    expect(snap3.segments[2].points.length).toBeGreaterThan(5)

    const fullSnap = routing.snapCustomPath([origin, p1, p2, p3, p4, p5, destination], 16 * 60, 'DRIVE')
    expect(fullSnap.segments).toHaveLength(6)
    expect(fullSnap.isRoadNetworkValidated).toBe(true)
    expect(fullSnap.points.length).toBeGreaterThan(80)
    // Road distance must exceed straight-line chord distance
    expect(fullSnap.totalDistanceM).toBeGreaterThan(haversineDistanceM(origin, destination))

    // Zero duplicate adjacent coordinates
    for (let i = 1; i < fullSnap.points.length; i++) {
      const prev = fullSnap.points[i - 1]
      const cur = fullSnap.points[i]
      const same = Math.abs(prev.lat - cur.lat) < 1e-6 && Math.abs(prev.lon - cur.lon) < 1e-6
      expect(same).toBe(false)
    }

    // Continuous lime-green polyline merges all 6 snapped segments into 1 MapPath
    const mapPaths = segmentsToMapPaths(fullSnap.segments)
    expect(mapPaths).toHaveLength(1)
    expect(mapPaths[0].mode).toBe('CUSTOM')
    expect(mapPaths[0].approximate).toBe(false)

    // Verify Auto & Bus pricing + OnePass eligibility
    const bundle = await loadSafetyBundle()
    const autoAssessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [p1, p2, p3, p4, p5],
      departMin: 16 * 60,
      transportMode: 'AUTO',
      concerns: [],
      snappedResult: fullSnap,
      bundle,
    })
    expect(autoAssessment.estimatedFare).toBe(autoFare(corridor.fares.autoFare, fullSnap.totalDistanceM / 1000, 16 * 60 + 4))
    expect(autoAssessment.onePassEligible).toBe(true)
    const autoDraft = prepareBookingDraft({
      customRoute: autoAssessment,
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
    })
    expect(autoDraft.isCustomWithoutSupportedLegs).toBe(false)
    expect(autoDraft.bookableCount).toBe(1)

    const shortBusAssessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: p2,
      waypoints: [p1],
      departMin: 16 * 60,
      transportMode: 'BUS',
      concerns: [],
      snappedResult: snap2,
      bundle,
    })
    expect(shortBusAssessment.estimatedFare).toBe(busFare(corridor.fares.pmpmlFareSlabs, snap2.totalDistanceM / 1000))
    expect(shortBusAssessment.onePassEligible).toBe(true)
  })
})
