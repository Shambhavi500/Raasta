import { describe, expect, it } from 'vitest'
import {
  assessRoutePath,
  assessSegment,
  buildAssessedSegments,
  DEFAULT_SAFETY_WEIGHTS,
  loadSafetyBundle,
} from './service'
import type { PublicConcernReport } from '../safety-platform/types'

describe('Safety Intelligence Engine', () => {
  it('loads real Pune geospatial bundle and leaves missing crime/lighting explicitly unavailable', async () => {
    const bundle = await loadSafetyBundle()
    expect(bundle.city.cityId).toBe('pune')
    expect(bundle.segments.length).toBeGreaterThan(200)
    expect(bundle.facilities.length).toBeGreaterThan(100)
    expect(bundle.crimeContext.streetLevelAvailable).toBe(false)
    expect(bundle.crimeContext.records).toEqual([])

    const assessed = buildAssessedSegments(bundle, [], 'ALL_DAY', DEFAULT_SAFETY_WEIGHTS)
    const sample = assessed[0]
    expect(sample.assessment.factors.historicalCrime.status).toBe('UNAVAILABLE')
    expect(sample.assessment.factors.historicalCrime.score).toBeNull()
    expect(sample.assessment.factors.streetLighting.status).toBe('UNAVAILABLE')
    expect(sample.assessment.factors.streetLighting.score).toBeNull()
    expect(sample.assessment.factors.communityReports.status).toBe('NO_ACTIVE_REPORTS')
    expect(sample.assessment.factors.pedestrianInfra.status).toBe('AVAILABLE')
    expect(sample.assessment.factors.emergencyAccess.status).toBe('AVAILABLE')
  })

  it('marks low-data segments as Insufficient data rather than safe', () => {
    const sparse = {
      id: 'sparse-1',
      areaId: 'test-area',
      name: 'Sparse Test Sector',
      corridorTagged: false,
      center: { lat: 18.55, lon: 73.94 },
      bounds: [[18.545, 73.935], [18.555, 73.945]] as [[number, number], [number, number]],
      metrics: {
        streetSegments: 3,
        roadLengthM: 120,
        walkableShare: 0.2,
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
    }
    const result = assessSegment(sparse)
    expect(result.indicatorScore).toBeNull()
    expect(result.assessmentLabel).toBe('Insufficient data')
    expect(result.tier).toBe('INSUFFICIENT')
    expect(result.color).toBe('#6B7280')
  })

  it('incorporates only moderated non-expired reports and excludes unverified ones from score', async () => {
    const bundle = await loadSafetyBundle()
    const targetSeg = bundle.segments.find(s => s.areaId === 'kharadi-gaon') ?? bundle.segments[0]
    const now = Date.now()
    const unverified: PublicConcernReport = {
      id: 'r-unverified',
      category: 'HARASSMENT_CONCERN',
      areaId: targetSeg.areaId,
      areaLabel: 'Kharadi Gaon & Bypass',
      placeName: 'Kharadi Gaon & Bypass',
      description: 'Unverified report',
      status: 'AWAITING_REVIEW',
      createdAt: now,
      expiresAt: now + 86_400_000 * 14,
      corroborations: 1,
      syncState: 'local',
      history: [],
    }
    const moderated: PublicConcernReport = {
      ...unverified,
      id: 'r-moderated',
      status: 'MODERATED',
      corroborations: 3,
    }

    const base = assessSegment(targetSeg, { nowMs: now, communityReports: [unverified] })
    expect(base.factors.communityReports.status).toBe('NO_ACTIVE_REPORTS')
    expect(base.unverifiedNearbyCount).toBe(1)

    const withMod = assessSegment(targetSeg, { nowMs: now, communityReports: [unverified, moderated] })
    expect(withMod.factors.communityReports.status).toBe('AVAILABLE')
    expect(withMod.activeModeratedCount).toBe(1)
    expect(withMod.indicatorScore).not.toBeNull()
  })

  it('evaluates route paths against assessed segments and emergency facilities', async () => {
    const bundle = await loadSafetyBundle()
    const assessed = buildAssessedSegments(bundle, [], 'NIGHT')
    const summary = assessRoutePath(
      [
        { lat: 18.5529, lon: 73.9478 },
        { lat: 18.5570, lon: 73.9085 },
        { lat: 18.5166, lon: 73.8430 },
      ],
      assessed,
      bundle.facilities,
    )
    expect(summary.segmentCount).toBeGreaterThan(0)
    expect(summary.avgConcernScore).not.toBeNull()
    expect(summary.confidenceScore).toBeGreaterThan(0)
  })
})
