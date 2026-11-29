export type ConcernCategory =
  | 'POOR_LIGHTING'
  | 'BROKEN_STREETLIGHT'
  | 'HARASSMENT_CONCERN'
  | 'BROKEN_FOOTPATH'
  | 'OBSTRUCTED_PATH'
  | 'INACCESSIBLE_STOP'
  | 'ISOLATED_WAIT_AREA'
  | 'UNSAFE_CROSSING'
  | 'TRANSIT_INFRASTRUCTURE'
  | 'OTHER'

export type ReportLifecycleStatus =
  | 'SUBMITTED'
  | 'AWAITING_REVIEW'
  | 'CORROBORATION_REQUESTED'
  | 'MODERATED'
  | 'REJECTED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'EXPIRED'

export interface StatusHistoryEntry {
  status: ReportLifecycleStatus
  at: number
  actorRole: 'passenger' | 'community' | 'moderator' | 'institution' | 'system'
  note?: string
}

export interface PublicConcernReport {
  id: string
  category: ConcernCategory
  areaId: string
  areaLabel: string
  placeName: string
  busRoute?: string
  description: string
  status: ReportLifecycleStatus
  createdAt: number
  expiresAt: number
  corroborations: number
  corroboratedBySession?: boolean
  duplicateOfId?: string
  assignedOrg?: string
  actionNote?: string
  resolutionNote?: string
  firstActionAt?: number
  resolvedAt?: number
  isSeedDemo?: boolean
  observedAt?: string
  isAnonymous?: boolean
  approxLat?: number
  approxLon?: number
  hasPhotoAttachment?: boolean
  verificationTier?: 'UNVERIFIED_COMMUNITY' | 'MODERATED_COMMUNITY' | 'OFFICIAL_DOCUMENTED'
  syncState: 'local' | 'pending_sync' | 'synced'
  history: StatusHistoryEntry[]
}

export interface PrivateIncidentNote {
  id: string
  category: ConcernCategory
  occurredAt: string
  areaLabel: string
  description: string
  privateNotes: string
  createdAt: number
  consentConfirmed: boolean
}

export interface TrustedShareRecord {
  id: string
  token: string
  label: string
  includeOrigin: boolean
  includeDestination: boolean
  includeEta: boolean
  includeSimulatedPosition: boolean
  message: string
  createdAt: number
  expiresAt: number
  revoked: boolean
}

export interface ConfidenceFeedbackEntry {
  id: string
  journey: string
  rating?: 'Good' | 'Okay' | 'Poor'
  confidenceScore?: 1 | 2 | 3 | 4 | 5
  createdAt: number
}

export interface ImpactMetrics {
  activeConcerns: number
  reviewedConcerns: number
  verifiedResolved: number
  resolutionRatePct: number | null
  medianTimeToActionHours: number | null
  medianTimeToResolutionHours: number | null
  recurringHazardLocations: { areaLabel: string; category: ConcernCategory; count: number; addressedCount: number }[]
  avgConfidenceScore: number | null
  confidenceResponses: number
  isDemoMetrics: boolean
}
