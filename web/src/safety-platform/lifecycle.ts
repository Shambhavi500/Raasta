import type { Evidence } from '../engine'
import { corridorAreas, getCategoryMeta } from './categories'
import type {
  ConcernCategory, ConfidenceFeedbackEntry, ImpactMetrics, PublicConcernReport, ReportLifecycleStatus,
} from './types'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

const ACTIVE_FOR_RANKING: ReadonlySet<ReportLifecycleStatus> = new Set([
  'MODERATED',
  'ASSIGNED',
  'IN_PROGRESS',
])

const REVIEWED_STATUSES: ReadonlySet<ReportLifecycleStatus> = new Set([
  'MODERATED',
  'REJECTED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
])

export function isReportExpired(report: PublicConcernReport, now = Date.now()): boolean {
  return report.status !== 'RESOLVED' && report.status !== 'REJECTED' && now >= report.expiresAt
}

export function applyReportExpirations(reports: PublicConcernReport[], now = Date.now()): PublicConcernReport[] {
  return reports.map(report => {
    if (report.status !== 'EXPIRED' && isReportExpired(report, now)) {
      return {
        ...report,
        status: 'EXPIRED',
        history: [...report.history, { status: 'EXPIRED', at: report.expiresAt, actorRole: 'system', note: 'Category validity window elapsed.' }],
      }
    }
    return report
  })
}

export function findDuplicateConcern(
  reports: PublicConcernReport[],
  category: ConcernCategory,
  areaId: string,
  now = Date.now(),
): PublicConcernReport | undefined {
  return reports.find(report =>
    report.category === category
    && report.areaId === areaId
    && !report.duplicateOfId
    && report.status !== 'REJECTED'
    && report.status !== 'RESOLVED'
    && report.status !== 'EXPIRED'
    && now < report.expiresAt,
  )
}

export function submitConcernReport(
  existing: PublicConcernReport[],
  draft: {
    category: ConcernCategory
    areaId: string
    placeName?: string
    busRoute?: string
    description: string
    observedAt?: string
    isAnonymous?: boolean
    approxLat?: number
    approxLon?: number
    hasPhotoAttachment?: boolean
    isSeedDemo?: boolean
    syncState?: PublicConcernReport['syncState']
  },
  idGenerator: () => string,
  now = Date.now(),
): { reports: PublicConcernReport[]; created: PublicConcernReport; duplicateTarget?: PublicConcernReport } {
  const area = corridorAreas.find(item => item.id === draft.areaId) ?? corridorAreas[0]
  const meta = getCategoryMeta(draft.category)
  const placeName = meta.sensitive ? area.label : (draft.placeName || area.placeNames[0])
  const duplicate = findDuplicateConcern(existing, draft.category, area.id, now)

  const created: PublicConcernReport = {
    id: idGenerator(),
    category: draft.category,
    areaId: area.id,
    areaLabel: area.label,
    placeName,
    busRoute: draft.busRoute,
    description: draft.description.trim(),
    status: duplicate ? 'CORROBORATION_REQUESTED' : 'AWAITING_REVIEW',
    createdAt: now,
    expiresAt: now + meta.expiryDays * DAY_MS,
    corroborations: 1,
    duplicateOfId: duplicate?.id,
    observedAt: draft.observedAt ?? new Date(now).toISOString(),
    isAnonymous: draft.isAnonymous !== false,
    approxLat: meta.sensitive ? undefined : draft.approxLat,
    approxLon: meta.sensitive ? undefined : draft.approxLon,
    hasPhotoAttachment: meta.sensitive ? false : Boolean(draft.hasPhotoAttachment),
    verificationTier: 'UNVERIFIED_COMMUNITY',
    isSeedDemo: draft.isSeedDemo,
    syncState: draft.syncState ?? 'local',
    history: [
      { status: 'SUBMITTED', at: now, actorRole: 'passenger' },
      {
        status: duplicate ? 'CORROBORATION_REQUESTED' : 'AWAITING_REVIEW',
        at: now,
        actorRole: 'system',
        note: duplicate ? `Potential duplicate of ${duplicate.id}` : 'Queued for moderation review.',
      },
    ],
  }

  const updated = existing.map(item =>
    duplicate && item.id === duplicate.id
      ? { ...item, corroborations: item.corroborations + 1 }
      : item,
  )

  return {
    reports: [created, ...updated],
    created,
    duplicateTarget: duplicate,
  }
}

export function corroborateConcern(
  reports: PublicConcernReport[],
  reportId: string,
  now = Date.now(),
): PublicConcernReport[] {
  return reports.map(report => {
    if (report.id !== reportId || report.corroboratedBySession) return report
    if (report.status === 'REJECTED' || report.status === 'EXPIRED') return report
    return {
      ...report,
      corroborations: report.corroborations + 1,
      corroboratedBySession: true,
      history: [
        ...report.history,
        {
          status: report.status,
          at: now,
          actorRole: 'community',
          note: 'Community corroboration recorded (not independent verification).',
        },
      ],
    }
  })
}

export function transitionConcernStatus(
  reports: PublicConcernReport[],
  reportId: string,
  nextStatus: ReportLifecycleStatus,
  actorRole: 'moderator' | 'institution',
  options: { assignedOrg?: string; note?: string; resolutionNote?: string; now?: number } = {},
): PublicConcernReport[] {
  const now = options.now ?? Date.now()
  return reports.map(report => {
    if (report.id !== reportId) return report
    const isAction = nextStatus === 'MODERATED' || nextStatus === 'ASSIGNED' || nextStatus === 'IN_PROGRESS' || nextStatus === 'RESOLVED'
    return {
      ...report,
      status: nextStatus,
      assignedOrg: options.assignedOrg ?? report.assignedOrg,
      actionNote: nextStatus === 'IN_PROGRESS' || nextStatus === 'ASSIGNED' ? (options.note ?? report.actionNote) : report.actionNote,
      resolutionNote: nextStatus === 'RESOLVED' ? (options.resolutionNote ?? options.note ?? report.resolutionNote) : report.resolutionNote,
      firstActionAt: isAction && !report.firstActionAt ? now : report.firstActionAt,
      resolvedAt: nextStatus === 'RESOLVED' ? now : report.resolvedAt,
      history: [
        ...report.history,
        {
          status: nextStatus,
          at: now,
          actorRole,
          note: options.resolutionNote ?? options.note,
        },
      ],
    }
  })
}

/**
 * Converts ONLY eligible moderated, active, non-expired, non-resolved community reports
 * into bounded planner evidence. Unreviewed, rejected, expired, duplicate, and resolved
 * reports are excluded.
 */
export function toPlannerEvidence(reports: PublicConcernReport[], now = Date.now()): Evidence[] {
  const active = applyReportExpirations(reports, now).filter(report =>
    ACTIVE_FOR_RANKING.has(report.status) && !report.duplicateOfId && now < report.expiresAt,
  )
  const seenKey = new Set<string>()
  const result: Evidence[] = []
  for (const report of active) {
    const meta = getCategoryMeta(report.category)
    const area = corridorAreas.find(item => item.id === report.areaId)
    const places = area ? area.placeNames : [report.placeName]
    for (const place of places) {
      const dedupeKey = `${meta.plannerCondition}|${place}|${report.busRoute ?? ''}`
      if (seenKey.has(dedupeKey)) continue
      seenKey.add(dedupeKey)
      result.push({
        condition: meta.plannerCondition,
        place,
        route: report.busRoute,
      })
    }
  }
  return result
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function computeImpactMetrics(
  rawReports: PublicConcernReport[],
  feedback: ConfidenceFeedbackEntry[],
  now = Date.now(),
): ImpactMetrics {
  const reports = applyReportExpirations(rawReports, now).filter(r => !r.duplicateOfId)
  const activeConcerns = reports.filter(r => ACTIVE_FOR_RANKING.has(r.status) || r.status === 'AWAITING_REVIEW' || r.status === 'CORROBORATION_REQUESTED').length
  const reviewed = reports.filter(r => REVIEWED_STATUSES.has(r.status))
  const resolved = reviewed.filter(r => r.status === 'RESOLVED')
  const actionHours = reviewed
    .filter(r => r.firstActionAt !== undefined && r.firstActionAt >= r.createdAt)
    .map(r => Math.round(((r.firstActionAt! - r.createdAt) / HOUR_MS) * 10) / 10)
  const resolveHours = resolved
    .filter(r => r.resolvedAt !== undefined && r.resolvedAt >= r.createdAt)
    .map(r => Math.round(((r.resolvedAt! - r.createdAt) / HOUR_MS) * 10) / 10)

  const groups = new Map<string, { areaLabel: string; category: ConcernCategory; count: number; addressedCount: number }>()
  for (const report of reports) {
    if (report.status === 'REJECTED') continue
    const key = `${report.areaId}|${report.category}`
    const current = groups.get(key) ?? { areaLabel: report.areaLabel, category: report.category, count: 0, addressedCount: 0 }
    current.count++
    if (report.status === 'ASSIGNED' || report.status === 'IN_PROGRESS' || report.status === 'RESOLVED') {
      current.addressedCount++
    }
    groups.set(key, current)
  }

  const confScores = feedback.map(item => item.confidenceScore).filter((s): s is 1 | 2 | 3 | 4 | 5 => s !== undefined)
  const avgConf = confScores.length
    ? Math.round((confScores.reduce((sum, v) => sum + v, 0) / confScores.length) * 10) / 10
    : null

  return {
    activeConcerns,
    reviewedConcerns: reviewed.length,
    verifiedResolved: resolved.length,
    resolutionRatePct: reviewed.length ? Math.round((resolved.length / reviewed.length) * 100) : null,
    medianTimeToActionHours: median(actionHours),
    medianTimeToResolutionHours: median(resolveHours),
    recurringHazardLocations: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 6),
    avgConfidenceScore: avgConf,
    confidenceResponses: confScores.length,
    isDemoMetrics: reports.some(r => r.isSeedDemo),
  }
}

export function seedDemoConcerns(now = Date.now()): PublicConcernReport[] {
  return [
    {
      id: 'demo-concern-1',
      category: 'POOR_LIGHTING',
      areaId: 'kharadi-gaon',
      areaLabel: 'Kharadi Gaon & Bypass',
      placeName: 'Kharadi Gaon',
      busRoute: '235',
      description: 'Fictional demo concern: Two streetlamps near the Kharadi Gaon bus bay are unlit after 20:00.',
      status: 'AWAITING_REVIEW',
      createdAt: now - 18 * HOUR_MS,
      expiresAt: now + 13 * DAY_MS,
      corroborations: 2,
      isSeedDemo: true,
      syncState: 'local',
      history: [
        { status: 'SUBMITTED', at: now - 18 * HOUR_MS, actorRole: 'passenger' },
        { status: 'AWAITING_REVIEW', at: now - 18 * HOUR_MS, actorRole: 'system', note: 'Awaiting moderation review (does not affect routes yet).' },
      ],
    },
    {
      id: 'demo-concern-2',
      category: 'BROKEN_FOOTPATH',
      areaId: 'ramwadi-nagar-rd',
      areaLabel: 'Ramwadi Metro & Nagar Rd',
      placeName: 'Ramwadi Metro Station',
      description: 'Fictional demo concern: Uneven paving slabs along the pedestrian transfer walkway.',
      status: 'IN_PROGRESS',
      createdAt: now - 48 * HOUR_MS,
      expiresAt: now + 28 * DAY_MS,
      corroborations: 3,
      assignedOrg: 'PMC Road & Footpath Maintenance',
      actionNote: 'Crew scheduled for walkway slab repair.',
      firstActionAt: now - 36 * HOUR_MS,
      isSeedDemo: true,
      syncState: 'local',
      history: [
        { status: 'SUBMITTED', at: now - 48 * HOUR_MS, actorRole: 'passenger' },
        { status: 'MODERATED', at: now - 40 * HOUR_MS, actorRole: 'moderator' },
        { status: 'ASSIGNED', at: now - 36 * HOUR_MS, actorRole: 'institution', note: 'Assigned to PMC Road & Footpath Maintenance' },
        { status: 'IN_PROGRESS', at: now - 20 * HOUR_MS, actorRole: 'institution', note: 'Crew scheduled for walkway slab repair.' },
      ],
    },
    {
      id: 'demo-concern-3',
      category: 'BROKEN_STREETLIGHT',
      areaId: 'deccan-gymkhana',
      areaLabel: 'Deccan Gymkhana',
      placeName: 'Deccan Gymkhana',
      description: 'Fictional demo concern: Flickering lamp near Deccan station east exit (resolved example).',
      status: 'RESOLVED',
      createdAt: now - 72 * HOUR_MS,
      expiresAt: now + 11 * DAY_MS,
      corroborations: 5,
      assignedOrg: 'PMC Streetlight & Electrical Cell',
      actionNote: 'LED fixture replaced.',
      resolutionNote: 'Light restored and verified in demo maintenance log.',
      firstActionAt: now - 60 * HOUR_MS,
      resolvedAt: now - 24 * HOUR_MS,
      isSeedDemo: true,
      syncState: 'local',
      history: [
        { status: 'SUBMITTED', at: now - 72 * HOUR_MS, actorRole: 'passenger' },
        { status: 'MODERATED', at: now - 66 * HOUR_MS, actorRole: 'moderator' },
        { status: 'ASSIGNED', at: now - 60 * HOUR_MS, actorRole: 'institution' },
        { status: 'RESOLVED', at: now - 24 * HOUR_MS, actorRole: 'institution', note: 'Light restored and verified in demo maintenance log.' },
      ],
    },
  ]
}
