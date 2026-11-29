import type {
  AutoProviderId,
  BookingLegAssessment,
  BookingProviderDescriptor,
  BookingProviderId,
  BookingRecord,
  ProviderIntegrationStatus,
} from './types'

export const DEMO_TICKET_BANNER = 'DEMO — NOT VALID FOR TRAVEL'

export const INTEGRATION_STATUS_LABELS: Record<ProviderIntegrationStatus, string> = {
  SIMULATED_BOOKING: 'Simulated booking (Demo mode)',
  EXTERNAL_HANDOFF: 'External provider handoff (Not a confirmed booking)',
  REAL_CONFIRMED: 'Real confirmed booking (Requires authorized operator API)',
}

export const BOOKING_PROVIDERS: Record<BookingProviderId, BookingProviderDescriptor> = {
  pmpml: {
    id: 'pmpml',
    name: 'PMPML Bus',
    shortName: 'PMPML',
    mode: 'BUS',
    bookingKind: 'TICKET',
    supportsExternalHandoff: false,
    disclaimer: 'Demonstration ticket based on reported PMPML distance slabs. No official transit integration.',
  },
  pune_metro: {
    id: 'pune_metro',
    name: 'Pune Metro',
    shortName: 'Pune Metro',
    mode: 'METRO',
    bookingKind: 'TICKET',
    supportsExternalHandoff: true,
    externalHandoffUrl: 'https://www.punemetrorail.org/',
    externalHandoffLabel: 'Open Pune Metro website (external handoff only)',
    disclaimer: 'Demonstration ticket based on published station-to-station fares. Not valid at AFC gates.',
  },
  uber_auto: {
    id: 'uber_auto',
    name: 'Uber Auto',
    shortName: 'Uber Auto',
    mode: 'AUTO',
    bookingKind: 'RIDE_RESERVATION',
    supportsExternalHandoff: true,
    externalHandoffUrl: 'https://m.uber.com/',
    externalHandoffLabel: 'Open Uber (external handoff — does not confirm booking)',
    disclaimer: 'Simulated ride reservation using Raasta Pune meter fare estimates. Live availability, surge pricing, and driver details are not fabricated.',
  },
  ola_auto: {
    id: 'ola_auto',
    name: 'Ola Auto',
    shortName: 'Ola Auto',
    mode: 'AUTO',
    bookingKind: 'RIDE_RESERVATION',
    supportsExternalHandoff: true,
    externalHandoffUrl: 'https://book.olacabs.com/',
    externalHandoffLabel: 'Open Ola (external handoff — does not confirm booking)',
    disclaimer: 'Simulated ride reservation using Raasta Pune meter fare estimates. Live availability, surge pricing, and driver details are not fabricated.',
  },
  local_auto: {
    id: 'local_auto',
    name: 'Local auto-rickshaw',
    shortName: 'Local Auto',
    mode: 'AUTO',
    bookingKind: 'RIDE_RESERVATION',
    supportsExternalHandoff: false,
    disclaimer: 'Simulated meter-auto plan using Pune RTA fare rules. Street hail availability is unverified.',
  },
}

export const AUTO_PROVIDER_OPTIONS: BookingProviderDescriptor[] = [
  BOOKING_PROVIDERS.uber_auto,
  BOOKING_PROVIDERS.ola_auto,
  BOOKING_PROVIDERS.local_auto,
]

export interface ProviderBookingRequest {
  bookingId: string
  parentJourneyId: string
  assessment: BookingLegAssessment
  passengerName: string
  scheduledDepartureLabel: string
  ticketRef: string
}

export interface ExternalHandoffDescriptor {
  providerId: BookingProviderId
  providerName: string
  url: string
  label: string
  integrationStatus: 'EXTERNAL_HANDOFF'
  warning: string
}

export interface BookingProviderAdapter {
  descriptor: BookingProviderDescriptor
  createDemoBooking(request: ProviderBookingRequest): BookingRecord
  buildExternalHandoff?(boarding: string, dropoff: string): ExternalHandoffDescriptor | null
}

function makeQrPayload(ticketRef: string, providerId: BookingProviderId, parentJourneyId: string, legId: string): string {
  return `RAASTA-DEMO|${ticketRef}|${providerId.toUpperCase()}|${parentJourneyId}|${legId}|NOT-VALID-FOR-TRAVEL`
}

function createAdapter(providerId: BookingProviderId): BookingProviderAdapter {
  const descriptor = BOOKING_PROVIDERS[providerId]
  return {
    descriptor,
    createDemoBooking(request: ProviderBookingRequest): BookingRecord {
      const { assessment } = request
      const routeLabel = assessment.mode === 'BUS'
        ? `Bus ${assessment.route ?? ''}`.trim()
        : assessment.mode === 'METRO'
          ? (assessment.route ?? 'Aqua Line')
          : descriptor.name

      return {
        bookingId: request.bookingId,
        parentJourneyId: request.parentJourneyId,
        legId: assessment.legId,
        legIndex: assessment.legIndex,
        provider: descriptor.id,
        providerName: descriptor.name,
        mode: descriptor.mode,
        bookingKind: descriptor.bookingKind,
        routeLabel,
        boardingLocation: assessment.from,
        dropoffLocation: assessment.to,
        scheduledDepartureMin: assessment.startMin + assessment.waitMin,
        scheduledDepartureLabel: request.scheduledDepartureLabel,
        estimatedPickupNote: assessment.estimatedPickupNote,
        boardingInstruction: assessment.boardingInstruction,
        transferInstruction: assessment.transferInstruction,
        fare: assessment.fare,
        passengerName: request.passengerName,
        status: 'DEMO_CONFIRMED',
        isDemo: true,
        ticketRef: request.ticketRef,
        qrPayload: makeQrPayload(request.ticketRef, descriptor.id, request.parentJourneyId, assessment.legId),
        integrationStatus: 'SIMULATED_BOOKING',
        notes: [descriptor.disclaimer],
      }
    },
    buildExternalHandoff(boarding: string, dropoff: string): ExternalHandoffDescriptor | null {
      if (!descriptor.supportsExternalHandoff || !descriptor.externalHandoffUrl || !descriptor.externalHandoffLabel) {
        return null
      }
      return {
        providerId: descriptor.id,
        providerName: descriptor.name,
        url: descriptor.externalHandoffUrl,
        label: descriptor.externalHandoffLabel,
        integrationStatus: 'EXTERNAL_HANDOFF',
        warning: `Opening ${descriptor.name} (${boarding} → ${dropoff}) is an external handoff only and does NOT count as a confirmed Raasta booking.`,
      }
    },
  }
}

export const PROVIDER_ADAPTERS: Record<BookingProviderId, BookingProviderAdapter> = {
  pmpml: createAdapter('pmpml'),
  pune_metro: createAdapter('pune_metro'),
  uber_auto: createAdapter('uber_auto'),
  ola_auto: createAdapter('ola_auto'),
  local_auto: createAdapter('local_auto'),
}

export function getProviderAdapter(providerId: BookingProviderId): BookingProviderAdapter {
  return PROVIDER_ADAPTERS[providerId]
}

export function isAutoProviderId(value: string): value is AutoProviderId {
  return value === 'uber_auto' || value === 'ola_auto' || value === 'local_auto'
}
