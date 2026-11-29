import type { CustomRouteAssessment } from '../custom-route/customRouteTypes'
import type { Journey, Mode } from '../engine/model'

export type BookingProviderId = 'pmpml' | 'pune_metro' | 'uber_auto' | 'ola_auto' | 'local_auto'
export type AutoProviderId = 'uber_auto' | 'ola_auto' | 'local_auto'
export type BookingMode = 'BUS' | 'METRO' | 'AUTO'
export type BookingKind = 'TICKET' | 'RIDE_RESERVATION'

export type BookingStatus =
  | 'PENDING'
  | 'DEMO_CONFIRMED'
  | 'ACTIVE'
  | 'USED'
  | 'CANCELLED'
  | 'REBOOKING_REQUIRED'

export type ProviderIntegrationStatus =
  | 'SIMULATED_BOOKING'
  | 'EXTERNAL_HANDOFF'
  | 'REAL_CONFIRMED'

export interface BookingProviderDescriptor {
  id: BookingProviderId
  name: string
  shortName: string
  mode: BookingMode
  bookingKind: BookingKind
  supportsExternalHandoff: boolean
  externalHandoffUrl?: string
  externalHandoffLabel?: string
  disclaimer: string
}

export interface BookingLegAssessment {
  legIndex: number
  legId: string
  mode: Mode
  requiresBooking: boolean
  supported: boolean
  reason?: string
  providerId?: BookingProviderId
  providerName?: string
  bookingKind?: BookingKind
  from: string
  to: string
  route?: string
  startMin: number
  endMin: number
  waitMin: number
  moveMin: number
  distanceM?: number
  fare: number
  boardingInstruction: string
  transferInstruction?: string
  estimatedPickupNote?: string
}

export interface BookingRecord {
  bookingId: string
  parentJourneyId: string
  legId: string
  legIndex: number
  provider: BookingProviderId
  providerName: string
  mode: BookingMode
  bookingKind: BookingKind
  routeLabel?: string
  boardingLocation: string
  dropoffLocation: string
  scheduledDepartureMin: number
  scheduledDepartureLabel: string
  estimatedPickupNote?: string
  boardingInstruction: string
  transferInstruction?: string
  fare: number
  passengerName: string
  status: BookingStatus
  isDemo: true
  ticketRef: string
  qrPayload: string
  integrationStatus: ProviderIntegrationStatus
  retainedFromPassId?: string
  supersededByPassId?: string
  notes?: string[]
}

export interface BookingDraft {
  draftId: string
  parentJourneyId: string
  idempotencyKey: string
  originId?: string
  destinationId?: string
  originName: string
  destinationName: string
  passengerName: string
  journey: Journey | null
  customRoute?: CustomRouteAssessment | null
  selectedAutoProvider: AutoProviderId
  legAssessments: BookingLegAssessment[]
  bookableCount: number
  totalEstimatedFare: number
  departMin: number | null
  arriveMin: number | null
  warnings: string[]
  isCustomWithoutSupportedLegs: boolean
  createdAt: number
}

export interface OnePassJourneyPass {
  passId: string
  passRef: string
  parentJourneyId: string
  idempotencyKey: string
  originId?: string
  destinationId?: string
  originName: string
  destinationName: string
  passengerName: string
  journey: Journey
  selectedAutoProvider: AutoProviderId
  bookings: BookingRecord[]
  retiredBookings: BookingRecord[]
  totalFare: number
  previouslyIncurredFare: number
  additionalCost: number
  departMin: number
  arriveMin: number
  bookedAt: number
  status: 'DEMO_CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
  revision: number
  previousPassId?: string
  isDemo: true
  integrationStatus: 'SIMULATED_BOOKING'
  warnings: string[]
}

export interface RebookingProposal {
  proposalId: string
  originalPass: OnePassJourneyPass
  replacementJourney: Journey
  affectedBookings: BookingRecord[]
  retainedBookings: BookingRecord[]
  usedBookings: BookingRecord[]
  newBookingsPreview: BookingLegAssessment[]
  previouslyIncurredFare: number
  retainedFare: number
  newBookingsFare: number
  estimatedAdditionalCost: number
  combinedTotalFare: number
  selectedAutoProvider: AutoProviderId
  warnings: string[]
}

export interface OnePassStoreSnapshot {
  passes: OnePassJourneyPass[]
  activePassId: string | null
}
