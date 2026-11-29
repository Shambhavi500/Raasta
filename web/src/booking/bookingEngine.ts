import type { CustomRouteAssessment } from '../custom-route/customRouteTypes'
import { journeyProgress } from '../engine/journey'
import { cautionLabel, journeyWithLegs, type Journey, type Leg } from '../engine/model'
import { formatClock, puneMinute } from '../engine/planner'
import { BOOKING_PROVIDERS, getProviderAdapter } from './providers'
import type {
  AutoProviderId,
  BookingDraft,
  BookingLegAssessment,
  BookingRecord,
  OnePassJourneyPass,
  RebookingProposal,
} from './types'

function shortHash(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36).toUpperCase().padStart(6, '0').slice(0, 6)
}

function generateUniqueId(prefix: string): string {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

export function normalizePassengerName(name?: string | null): string {
  const trimmed = name?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : 'Registered Commuter (Local Demo)'
}

export function buildLegId(leg: Leg, index: number): string {
  const slug = `${leg.mode}-${leg.route ?? 'direct'}-${leg.from}-${leg.to}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32)
  return `leg-${index}-${slug}`
}

function buildTransferInstruction(legs: Leg[], index: number): string | undefined {
  const current = legs[index]
  if (current.mode === 'WALK') return undefined

  for (let nextIndex = index + 1; nextIndex < legs.length; nextIndex += 1) {
    const next = legs[nextIndex]
    if (next.mode === 'WALK') continue
    const walkSteps = legs.slice(index + 1, nextIndex).filter(step => step.mode === 'WALK')
    const walkSummary = walkSteps.length > 0
      ? `Walk ${walkSteps.reduce((sum, w) => sum + (w.distanceM ?? 0), 0)} m (${walkSteps.reduce((sum, w) => sum + w.moveMin, 0)} min) from ${current.to} to ${next.from}, then `
      : 'Transfer to '
    const nextLabel = next.mode === 'METRO'
      ? `${next.route ?? 'Pune Metro'} at ${next.from}`
      : next.mode === 'BUS'
        ? `PMPML Bus ${next.route ?? ''} at ${next.from}`.trim()
        : `Auto at ${next.from}`
    return `${walkSummary}board ${nextLabel}.`
  }

  const tailWalk = legs.slice(index + 1).filter(step => step.mode === 'WALK')
  if (tailWalk.length > 0) {
    const walkM = tailWalk.reduce((sum, w) => sum + (w.distanceM ?? 0), 0)
    const walkMin = tailWalk.reduce((sum, w) => sum + w.moveMin, 0)
    return `After alighting at ${current.to}, walk ${walkM} m (${walkMin} min) to ${legs[legs.length - 1].to}.`
  }
  return undefined
}

export function assessJourneyLeg(
  leg: Leg,
  index: number,
  legs: Leg[],
  autoProvider: AutoProviderId,
): BookingLegAssessment {
  const legId = buildLegId(leg, index)
  const departLabel = formatClock(leg.startMin + leg.waitMin)
  const transferInstruction = buildTransferInstruction(legs, index)

  if (leg.mode === 'WALK') {
    return {
      legIndex: index,
      legId,
      mode: 'WALK',
      requiresBooking: false,
      supported: true,
      reason: 'Walking segment — no ticket or reservation required.',
      from: leg.from,
      to: leg.to,
      startMin: leg.startMin,
      endMin: leg.endMin,
      waitMin: leg.waitMin,
      moveMin: leg.moveMin,
      distanceM: leg.distanceM,
      fare: 0,
      boardingInstruction: `Walk from ${leg.from} to ${leg.to}${leg.distanceM ? ` (${leg.distanceM} m)` : ''}.`,
    }
  }

  if (leg.mode === 'BUS') {
    const provider = BOOKING_PROVIDERS.pmpml
    return {
      legIndex: index,
      legId,
      mode: 'BUS',
      requiresBooking: true,
      supported: true,
      providerId: provider.id,
      providerName: provider.name,
      bookingKind: provider.bookingKind,
      from: leg.from,
      to: leg.to,
      route: leg.route,
      startMin: leg.startMin,
      endMin: leg.endMin,
      waitMin: leg.waitMin,
      moveMin: leg.moveMin,
      distanceM: leg.distanceM,
      fare: leg.fare,
      boardingInstruction: `Board PMPML Bus ${leg.route ?? ''} at ${leg.from} (scheduled ${departLabel}) and alight at ${leg.to}.`.replace(/\s+/g, ' '),
      transferInstruction,
    }
  }

  if (leg.mode === 'METRO') {
    const provider = BOOKING_PROVIDERS.pune_metro
    return {
      legIndex: index,
      legId,
      mode: 'METRO',
      requiresBooking: true,
      supported: true,
      providerId: provider.id,
      providerName: provider.name,
      bookingKind: provider.bookingKind,
      from: leg.from,
      to: leg.to,
      route: leg.route ?? 'Aqua Line',
      startMin: leg.startMin,
      endMin: leg.endMin,
      waitMin: leg.waitMin,
      moveMin: leg.moveMin,
      distanceM: leg.distanceM,
      fare: leg.fare,
      boardingInstruction: `Enter ${leg.from} Metro station (~${departLabel}) and ride ${leg.route ?? 'Aqua Line'} to ${leg.to}.`,
      transferInstruction,
    }
  }

  // AUTO
  const provider = BOOKING_PROVIDERS[autoProvider]
  return {
    legIndex: index,
    legId,
    mode: 'AUTO',
    requiresBooking: true,
    supported: true,
    providerId: provider.id,
    providerName: provider.name,
    bookingKind: provider.bookingKind,
    from: leg.from,
    to: leg.to,
    startMin: leg.startMin,
    endMin: leg.endMin,
    waitMin: leg.waitMin,
    moveMin: leg.moveMin,
    distanceM: leg.distanceM,
    fare: leg.fare,
    estimatedPickupNote: `Estimated pickup at ${departLabel} (~${leg.waitMin} min wait · simulated)`,
    boardingInstruction: `Simulated ${provider.name} pickup at ${leg.from} (est. ${departLabel}) to ${leg.to}.`,
    transferInstruction,
  }
}

function buildJourneySignature(journey: Journey): string {
  return [
    journey.kind,
    journey.busRoute ?? '',
    journey.departMin,
    journey.arriveMin,
    journey.fare,
    ...journey.legs.map(l => `${l.mode}:${l.route ?? ''}:${l.from}->${l.to}:${l.startMin}:${l.fare}`),
  ].join('|')
}

export function prepareBookingDraft(params: {
  journey?: Journey | null
  customRoute?: CustomRouteAssessment | null
  originId?: string
  destinationId?: string
  originName: string
  destinationName: string
  passengerName?: string | null
  selectedAutoProvider?: AutoProviderId
  parentJourneyId?: string
}): BookingDraft {
  const autoProvider: AutoProviderId = params.selectedAutoProvider ?? 'uber_auto'
  const passengerName = normalizePassengerName(params.passengerName)

  if (!params.journey && params.customRoute) {
    const custom = params.customRoute
    if (
      custom.isRoadNetworkValidated
      && custom.onePassEligible
      && (custom.transportMode === 'AUTO' || custom.transportMode === 'BUS')
      && custom.estimatedFare !== null
      && custom.estimatedDurationMin !== null
    ) {
      const departMin = puneMinute()
      const waitMin = custom.transportMode === 'AUTO' ? 4 : 6
      const moveMin = Math.max(1, custom.estimatedDurationMin - waitMin)
      const leg: Leg = {
        mode: custom.transportMode,
        from: custom.originName,
        to: custom.destinationName,
        route: custom.transportMode === 'BUS' ? 'Custom Corridor' : undefined,
        startMin: departMin,
        endMin: departMin + waitMin + moveMin,
        waitMin,
        moveMin,
        distanceM: custom.totalDistanceM,
        fare: custom.estimatedFare,
        timeBasis: 'ESTIMATE',
        fareBasis: 'REPORTED',
      }
      const syntheticJourney = journeyWithLegs(
        {
          kind: custom.transportMode === 'AUTO' ? 'AUTO_DIRECT' : 'BUS_METRO',
          busRoute: custom.transportMode === 'BUS' ? 'Custom' : undefined,
          cautions: custom.transportMode === 'AUTO' ? [{ type: 'AUTO_AVAILABILITY_UNKNOWN' }] : [],
          uncertainty: 0.3,
          retriesFailedRoute: false,
        },
        [leg],
      )
      const assessment = assessJourneyLeg(leg, 0, [leg], autoProvider)
      return {
        draftId: generateUniqueId('DRAFT'),
        parentJourneyId: params.parentJourneyId ?? `CUSTOM-${custom.id}`,
        idempotencyKey: `CUSTOM-${shortHash(custom.id + custom.transportMode)}`,
        originId: params.originId ?? custom.originId,
        destinationId: params.destinationId ?? custom.destinationId,
        originName: custom.originName,
        destinationName: custom.destinationName,
        passengerName,
        journey: syntheticJourney,
        customRoute: custom,
        selectedAutoProvider: autoProvider,
        legAssessments: [assessment],
        bookableCount: assessment.requiresBooking && assessment.supported ? 1 : 0,
        totalEstimatedFare: custom.estimatedFare,
        departMin: syntheticJourney.departMin,
        arriveMin: syntheticJourney.arriveMin,
        warnings: [...custom.warnings],
        isCustomWithoutSupportedLegs: false,
        createdAt: Date.now(),
      }
    }

    const customLeg: BookingLegAssessment = {
      legIndex: 0,
      legId: `custom-${custom.id}`,
      mode: 'WALK',
      requiresBooking: false,
      supported: false,
      reason: 'Manually drawn path uses unverified / unknown transport services — route assessment only, no ticket or fare invented.',
      from: custom.originName,
      to: custom.destinationName,
      startMin: 0,
      endMin: custom.estimatedDurationMin ?? 0,
      waitMin: 0,
      moveMin: custom.estimatedDurationMin ?? 0,
      distanceM: custom.totalDistanceM,
      fare: 0,
      boardingInstruction: `Manually drawn path from ${custom.originName} to ${custom.destinationName} (${custom.waypoints.length} custom waypoints).`,
    }

    return {
      draftId: generateUniqueId('DRAFT'),
      parentJourneyId: params.parentJourneyId ?? `CUSTOM-${custom.id}`,
      idempotencyKey: `CUSTOM-${shortHash(custom.id)}`,
      originId: params.originId ?? custom.originId,
      destinationId: params.destinationId ?? custom.destinationId,
      originName: custom.originName,
      destinationName: custom.destinationName,
      passengerName,
      journey: null,
      customRoute: custom,
      selectedAutoProvider: autoProvider,
      legAssessments: [customLeg],
      bookableCount: 0,
      totalEstimatedFare: 0,
      departMin: null,
      arriveMin: null,
      warnings: [
        'This custom route has no identifiable supported transit legs (PMPML Bus, Pune Metro, or Auto). Raasta provides route assessment only without inventing tickets or fares.',
        ...custom.warnings,
      ],
      isCustomWithoutSupportedLegs: true,
      createdAt: Date.now(),
    }
  }

  const journey = params.journey!
  const signature = buildJourneySignature(journey)
  const sigHash = shortHash(signature)
  const parentJourneyId = params.parentJourneyId ?? `JRN-${sigHash}`
  const legAssessments = journey.legs.map((leg, index) => assessJourneyLeg(leg, index, journey.legs, autoProvider))
  const bookableCount = legAssessments.filter(item => item.requiresBooking && item.supported).length
  const totalEstimatedFare = legAssessments.reduce((sum, item) => sum + item.fare, 0)
  const warnings = journey.cautions.map(cautionLabel)

  return {
    draftId: generateUniqueId('DRAFT'),
    parentJourneyId,
    idempotencyKey: `PASS-${sigHash}`,
    originId: params.originId,
    destinationId: params.destinationId,
    originName: params.originName,
    destinationName: params.destinationName,
    passengerName,
    journey,
    customRoute: null,
    selectedAutoProvider: autoProvider,
    legAssessments,
    bookableCount,
    totalEstimatedFare,
    departMin: journey.departMin,
    arriveMin: journey.arriveMin,
    warnings,
    isCustomWithoutSupportedLegs: false,
    createdAt: Date.now(),
  }
}

export function updateDraftAutoProvider(draft: BookingDraft, autoProvider: AutoProviderId): BookingDraft {
  if (!draft.journey) {
    return { ...draft, selectedAutoProvider: autoProvider }
  }
  const legAssessments = draft.journey.legs.map((leg, index) =>
    assessJourneyLeg(leg, index, draft.journey!.legs, autoProvider),
  )
  return {
    ...draft,
    selectedAutoProvider: autoProvider,
    legAssessments,
  }
}

export function confirmDemoBooking(
  draft: BookingDraft,
  existingPasses: OnePassJourneyPass[],
): { pass: OnePassJourneyPass; created: boolean } {
  if (!draft.journey || draft.bookableCount === 0) {
    throw new Error('Cannot confirm demo booking without identifiable supported transport legs.')
  }

  const existing = existingPasses.find(
    pass => pass.idempotencyKey === draft.idempotencyKey && pass.status !== 'CANCELLED',
  )
  if (existing) {
    return { pass: existing, created: false }
  }

  const passId = generateUniqueId('ONEPASS')
  const passRef = `OP-${shortHash(`${passId}-${draft.idempotencyKey}`)}`
  const bookableAssessments = draft.legAssessments.filter(item => item.requiresBooking && item.supported)

  const bookings: BookingRecord[] = bookableAssessments.map(assessment => {
    const providerId = assessment.providerId!
    const adapter = getProviderAdapter(providerId)
    const bookingId = generateUniqueId('BK')
    const ticketRef = `DEMO-${adapter.descriptor.shortName.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6)}-${shortHash(`${bookingId}-${assessment.legId}`)}`
    return adapter.createDemoBooking({
      bookingId,
      parentJourneyId: draft.parentJourneyId,
      assessment,
      passengerName: draft.passengerName,
      scheduledDepartureLabel: formatClock(assessment.startMin + assessment.waitMin),
      ticketRef,
    })
  })

  const pass: OnePassJourneyPass = {
    passId,
    passRef,
    parentJourneyId: draft.parentJourneyId,
    idempotencyKey: draft.idempotencyKey,
    originId: draft.originId,
    destinationId: draft.destinationId,
    originName: draft.originName,
    destinationName: draft.destinationName,
    passengerName: draft.passengerName,
    journey: draft.journey,
    selectedAutoProvider: draft.selectedAutoProvider,
    bookings,
    retiredBookings: [],
    totalFare: draft.totalEstimatedFare,
    previouslyIncurredFare: 0,
    additionalCost: 0,
    departMin: draft.journey.departMin,
    arriveMin: draft.journey.arriveMin,
    bookedAt: Date.now(),
    status: 'DEMO_CONFIRMED',
    revision: 1,
    isDemo: true,
    integrationStatus: 'SIMULATED_BOOKING',
    warnings: draft.warnings,
  }

  return { pass, created: true }
}

export function syncPassWithTripProgress(
  pass: OnePassJourneyPass,
  journey: Journey,
  minute: number,
  awaitingBoarding = false,
): OnePassJourneyPass {
  if (pass.status === 'CANCELLED') return pass

  const progress = journeyProgress(journey, minute, awaitingBoarding)
  const arrived = minute >= journey.arriveMin

  let changed = false
  const nextBookings = pass.bookings.map((booking): BookingRecord => {
    if (booking.status === 'CANCELLED' || booking.status === 'REBOOKING_REQUIRED') {
      return booking
    }
    const leg = journey.legs[booking.legIndex]
    if (!leg) return booking

    let nextStatus: BookingRecord['status']
    if (arrived || minute >= leg.endMin || booking.legIndex < progress.legIndex) {
      nextStatus = 'USED'
    } else if (booking.legIndex === progress.legIndex) {
      nextStatus = 'ACTIVE'
    } else {
      nextStatus = 'DEMO_CONFIRMED'
    }

    if (nextStatus !== booking.status) {
      changed = true
      return { ...booking, status: nextStatus }
    }
    return booking
  })

  const nextPassStatus: OnePassJourneyPass['status'] = arrived ? 'COMPLETED' : 'ACTIVE'
  if (!changed && pass.status === nextPassStatus) {
    return pass
  }

  return {
    ...pass,
    bookings: nextBookings,
    status: nextPassStatus,
  }
}

export function cancelDemoPass(pass: OnePassJourneyPass): OnePassJourneyPass {
  const nextBookings = pass.bookings.map(booking =>
    booking.status === 'USED'
      ? booking
      : {
          ...booking,
          status: 'CANCELLED' as const,
          notes: [
            ...(booking.notes ?? []),
            'Simulated cancellation in Raasta demo. Real operators may enforce cancellation fees or disallow refunds.',
          ],
        },
  )
  return {
    ...pass,
    bookings: nextBookings,
    status: 'CANCELLED',
  }
}

function canRetainBooking(booking: BookingRecord, replacementLeg: Leg): boolean {
  if (booking.mode !== replacementLeg.mode) return false
  if (booking.mode === 'METRO') {
    return booking.boardingLocation === replacementLeg.from && booking.dropoffLocation === replacementLeg.to
  }
  return false
}

export function buildRebookingProposal(params: {
  originalPass: OnePassJourneyPass
  replacementJourney: Journey
  minute: number
  awaitingBoarding?: boolean
  selectedAutoProvider?: AutoProviderId
}): RebookingProposal {
  const syncedPass = syncPassWithTripProgress(
    params.originalPass,
    params.originalPass.journey,
    params.minute,
    Boolean(params.awaitingBoarding),
  )
  const autoProvider = params.selectedAutoProvider ?? syncedPass.selectedAutoProvider

  const usedBookings: BookingRecord[] = []
  const unusedBookings: BookingRecord[] = []

  for (const booking of syncedPass.bookings) {
    if (booking.status === 'USED') {
      usedBookings.push(booking)
    } else if (booking.status !== 'CANCELLED') {
      unusedBookings.push(booking)
    }
  }

  const replacementAssessments = params.replacementJourney.legs
    .map((leg, index) => assessJourneyLeg(leg, index, params.replacementJourney.legs, autoProvider))
    .filter(item => item.requiresBooking && item.supported)

  const retainedBookings: BookingRecord[] = []
  const retainedLegIndices = new Set<number>()
  const affectedBookings: BookingRecord[] = []

  for (const booking of unusedBookings) {
    const matchingAssessment = replacementAssessments.find(
      assessment => !retainedLegIndices.has(assessment.legIndex)
        && canRetainBooking(booking, params.replacementJourney.legs[assessment.legIndex]),
    )
    if (matchingAssessment) {
      retainedLegIndices.add(matchingAssessment.legIndex)
      retainedBookings.push({
        ...booking,
        legIndex: matchingAssessment.legIndex,
        legId: matchingAssessment.legId,
        scheduledDepartureMin: matchingAssessment.startMin + matchingAssessment.waitMin,
        scheduledDepartureLabel: formatClock(matchingAssessment.startMin + matchingAssessment.waitMin),
        boardingInstruction: matchingAssessment.boardingInstruction,
        transferInstruction: matchingAssessment.transferInstruction,
        retainedFromPassId: syncedPass.passId,
        notes: [
          ...(booking.notes ?? []),
          'Retained from original OnePass (simulated — assumes operator allows boarding a later train/service; real rules vary).',
        ],
      })
    } else {
      affectedBookings.push({
        ...booking,
        status: 'REBOOKING_REQUIRED',
        notes: [
          ...(booking.notes ?? []),
          'Affected by disruption — simulated cancellation/rebooking required (no refund assumed).',
        ],
      })
    }
  }

  const newBookingsPreview = replacementAssessments.filter(item => !retainedLegIndices.has(item.legIndex))

  const priorRetiredFare = syncedPass.retiredBookings
    .filter(b => b.status === 'USED' || b.status === 'CANCELLED')
    .reduce((sum, b) => sum + b.fare, 0)
  const currentActiveFare = syncedPass.bookings.reduce((sum, b) => sum + b.fare, 0)
  const previouslyIncurredFare = priorRetiredFare + currentActiveFare

  const retainedFare = retainedBookings.reduce((sum, b) => sum + b.fare, 0)
  const newBookingsFare = newBookingsPreview.reduce((sum, b) => sum + b.fare, 0)
  const estimatedAdditionalCost = newBookingsFare
  const combinedTotalFare = previouslyIncurredFare + estimatedAdditionalCost

  const warnings = [
    'Simulated rebooking only: Raasta does not assume real transport operators permit ticket transfers, cancellations, or refunds.',
    ...params.replacementJourney.cautions.map(cautionLabel),
  ]

  return {
    proposalId: generateUniqueId('REBOOK'),
    originalPass: syncedPass,
    replacementJourney: params.replacementJourney,
    affectedBookings,
    retainedBookings,
    usedBookings,
    newBookingsPreview,
    previouslyIncurredFare,
    retainedFare,
    newBookingsFare,
    estimatedAdditionalCost,
    combinedTotalFare,
    selectedAutoProvider: autoProvider,
    warnings,
  }
}

export function confirmRebookingProposal(proposal: RebookingProposal): OnePassJourneyPass {
  const { originalPass, replacementJourney } = proposal
  const passId = generateUniqueId('ONEPASS')
  const passRef = `OP-${shortHash(`${passId}-${originalPass.passId}-R${originalPass.revision + 1}`)}`

  const newBookings: BookingRecord[] = proposal.newBookingsPreview.map(assessment => {
    const adapter = getProviderAdapter(assessment.providerId!)
    const bookingId = generateUniqueId('BK')
    const ticketRef = `DEMO-${adapter.descriptor.shortName.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6)}-${shortHash(`${bookingId}-${assessment.legId}`)}`
    const record = adapter.createDemoBooking({
      bookingId,
      parentJourneyId: originalPass.parentJourneyId,
      assessment,
      passengerName: originalPass.passengerName,
      scheduledDepartureLabel: formatClock(assessment.startMin + assessment.waitMin),
      ticketRef,
    })
    return {
      ...record,
      status: 'DEMO_CONFIRMED',
    }
  })

  const cancelledAffected: BookingRecord[] = proposal.affectedBookings.map(booking => ({
    ...booking,
    status: 'CANCELLED',
    supersededByPassId: passId,
  }))

  const retiredBookings: BookingRecord[] = [
    ...originalPass.retiredBookings,
    ...proposal.usedBookings,
    ...cancelledAffected,
  ]

  const combinedActiveBookings = [...proposal.retainedBookings, ...newBookings]
    .sort((a, b) => a.legIndex - b.legIndex)

  return {
    passId,
    passRef,
    parentJourneyId: originalPass.parentJourneyId,
    idempotencyKey: `PASS-${shortHash(buildJourneySignature(replacementJourney))}-R${originalPass.revision + 1}`,
    originId: originalPass.originId,
    destinationId: originalPass.destinationId,
    originName: originalPass.originName,
    destinationName: originalPass.destinationName,
    passengerName: originalPass.passengerName,
    journey: replacementJourney,
    selectedAutoProvider: proposal.selectedAutoProvider,
    bookings: combinedActiveBookings,
    retiredBookings,
    totalFare: proposal.combinedTotalFare,
    previouslyIncurredFare: proposal.previouslyIncurredFare,
    additionalCost: proposal.estimatedAdditionalCost,
    departMin: replacementJourney.departMin,
    arriveMin: replacementJourney.arriveMin,
    bookedAt: Date.now(),
    status: 'ACTIVE',
    revision: originalPass.revision + 1,
    previousPassId: originalPass.passId,
    isDemo: true,
    integrationStatus: 'SIMULATED_BOOKING',
    warnings: proposal.warnings,
  }
}

export function findBookingForLeg(pass: OnePassJourneyPass | null | undefined, legIndex: number): BookingRecord | undefined {
  if (!pass) return undefined
  return pass.bookings.find(booking => booking.legIndex === legIndex && booking.status !== 'CANCELLED')
}

export function findNextBooking(pass: OnePassJourneyPass | null | undefined, fromLegIndex: number): BookingRecord | undefined {
  if (!pass) return undefined
  return pass.bookings
    .filter(booking => booking.legIndex >= fromLegIndex && booking.status !== 'CANCELLED' && booking.status !== 'USED')
    .sort((a, b) => a.legIndex - b.legIndex)[0]
}

export function formatBookingStatusLabel(status: BookingRecord['status']): string {
  switch (status) {
    case 'PENDING': return 'Pending'
    case 'DEMO_CONFIRMED': return 'Demo Confirmed'
    case 'ACTIVE': return 'Active'
    case 'USED': return 'Used'
    case 'CANCELLED': return 'Cancelled'
    case 'REBOOKING_REQUIRED': return 'Rebooking Required'
  }
}
