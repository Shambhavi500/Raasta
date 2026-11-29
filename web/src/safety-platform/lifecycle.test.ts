import { describe, expect, it } from 'vitest'
import { corridor, defaultPreferences, plan } from '../engine'
import {
  applyReportExpirations,
  computeImpactMetrics,
  corroborateConcern,
  findDuplicateConcern,
  seedDemoConcerns,
  submitConcernReport,
  toPlannerEvidence,
  transitionConcernStatus,
} from './lifecycle'

describe('SafeRoute community safety & accountability lifecycle', () => {
  it('routes new public reports to awaiting_review by default and flags duplicates in the same area & category', () => {
    const now = 1_700_000_000_000
    const initial = seedDemoConcerns(now)
    const { reports, created, duplicateTarget } = submitConcernReport(
      initial,
      {
        category: 'POOR_LIGHTING',
        areaId: 'kharadi-gaon',
        placeName: 'Kharadi Gaon',
        busRoute: '235',
        description: 'Streetlamps dark near footpath turn.',
        syncState: 'synced',
      },
      () => 'test-report-1',
      now + 1000,
    )

    expect(created.id).toBe('test-report-1')
    expect(created.status).toBe('CORROBORATION_REQUESTED')
    expect(duplicateTarget?.id).toBe('demo-concern-1')
    expect(reports[0].duplicateOfId).toBe('demo-concern-1')
    expect(reports[0].syncState).toBe('synced')

    const fresh = submitConcernReport(
      initial,
      {
        category: 'UNSAFE_CROSSING',
        areaId: 'deccan-gymkhana',
        description: 'Signal timing too short.',
        syncState: 'synced',
      },
      () => 'test-report-2',
      now + 2000,
    )
    expect(fresh.created.status).toBe('AWAITING_REVIEW')
    expect(fresh.duplicateTarget).toBeUndefined()
  })

  it('queues reports offline with pending_sync state when created offline', () => {
    const now = 1_700_000_000_000
    const { created } = submitConcernReport(
      [],
      {
        category: 'BROKEN_FOOTPATH',
        areaId: 'kharadi-gaon',
        description: 'Missing slab along main bus approach.',
        syncState: 'pending_sync',
      },
      () => 'offline-1',
      now,
    )

    expect(created.syncState).toBe('pending_sync')
    expect(created.expiresAt).toBeGreaterThan(created.createdAt)
  })

  it('excludes unreviewed, rejected, expired, and resolved reports from planner evidence while keeping moderated ones bounded', () => {
    const now = 1_700_000_000_000
    const seeded = seedDemoConcerns(now)

    // demo-concern-1 (Kharadi Gaon POOR_LIGHTING) is AWAITING_REVIEW -> excluded
    // demo-concern-2 (Ramwadi FOOTPATH_PROBLEM) is IN_PROGRESS -> included
    const activeOnly = toPlannerEvidence(seeded, now)
    expect(activeOnly.some(ev => ev.place === 'Kharadi Gaon' && ev.condition === 'POOR_LIGHTING')).toBe(false)
    expect(activeOnly.some(ev => ev.place === 'Ramwadi Metro Station' && ev.condition === 'FOOTPATH_PROBLEM')).toBe(true)

    // Moderate demo-concern-1 -> POOR_LIGHTING on Kharadi Gaon / Bus 235 now affects planner ranking
    const moderated = transitionConcernStatus(seeded, 'demo-concern-1', 'MODERATED', 'moderator', { now: now + 1000 })
    const evidenceWithLighting = toPlannerEvidence(moderated, now + 2000)
    expect(evidenceWithLighting.some(ev => ev.place === 'Kharadi Gaon' && ev.condition === 'POOR_LIGHTING' && ev.route === '235')).toBe(true)

    const prefs = { ...defaultPreferences, safetyAware: true }
    const basePlan = plan(corridor.origins[0].id, 'vanaj', 20 * 60, prefs, [])
    const affectedPlan = plan(corridor.origins[0].id, 'vanaj', 20 * 60, prefs, evidenceWithLighting)

    const baseBus235 = basePlan.ranked.find(item => item.journey.busRoute === '235')
    const affectedBus235 = affectedPlan.ranked.find(item => item.journey.busRoute === '235')
    expect(affectedBus235!.score).toBeGreaterThan(baseBus235!.score)
    expect(affectedBus235!.journey.fare).toBe(baseBus235!.journey.fare)
    expect(affectedBus235!.journey.waitMin).toBe(baseBus235!.journey.waitMin)

    // Resolved or rejected removes it from active planner evidence
    const resolved = transitionConcernStatus(moderated, 'demo-concern-1', 'RESOLVED', 'institution', {
      resolutionNote: 'LED lamps repaired',
      now: now + 5000,
    })
    expect(toPlannerEvidence(resolved, now + 6000).some(ev => ev.place === 'Kharadi Gaon')).toBe(false)

    const rejected = transitionConcernStatus(moderated, 'demo-concern-1', 'REJECTED', 'moderator', { now: now + 5000 })
    expect(toPlannerEvidence(rejected, now + 6000).some(ev => ev.place === 'Kharadi Gaon')).toBe(false)

    // Expired removes aged moderated report cleanly
    const expired = applyReportExpirations(moderated, now + 40 * 86_400_000)
    expect(expired.find(r => r.id === 'demo-concern-1')?.status).toBe('EXPIRED')
    expect(toPlannerEvidence(expired, now + 40 * 86_400_000).some(ev => ev.place === 'Kharadi Gaon')).toBe(false)
  })

  it('tracks single corroboration per session and computes real institutional impact metrics', () => {
    const now = 1_700_000_000_000
    let reports = seedDemoConcerns(now)
    const beforeCorrob = reports.find(r => r.id === 'demo-concern-1')!.corroborations
    reports = corroborateConcern(reports, 'demo-concern-1', now + 1000)
    reports = corroborateConcern(reports, 'demo-concern-1', now + 2000)
    expect(reports.find(r => r.id === 'demo-concern-1')?.corroborations).toBe(beforeCorrob + 1)

    reports = transitionConcernStatus(reports, 'demo-concern-1', 'MODERATED', 'moderator', { now: now + 3_600_000 })
    reports = transitionConcernStatus(reports, 'demo-concern-1', 'RESOLVED', 'institution', {
      resolutionNote: 'Fixed',
      now: now + 7_200_000,
    })

    const metrics = computeImpactMetrics(reports, [
      { id: 'c1', journey: 'METRO_AUTO', confidenceScore: 4, createdAt: now + 8_000_000 },
      { id: 'c2', journey: 'BUS', confidenceScore: 5, createdAt: now + 9_000_000 },
    ], now + 10_000_000)

    expect(metrics.verifiedResolved).toBeGreaterThanOrEqual(2)
    expect(metrics.resolutionRatePct).toBeGreaterThan(0)
    expect(metrics.avgConfidenceScore).toBe(4.5)
    expect(findDuplicateConcern(reports, 'POOR_LIGHTING', 'kharadi-gaon', now + 10_000_000)).toBeUndefined()
  })
})
