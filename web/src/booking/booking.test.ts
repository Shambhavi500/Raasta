import { beforeEach, describe, expect, it } from 'vitest'
import { assessCustomRouteSync } from '../custom-route/customRouteAssess'
import { corridor, plan, recover } from '../engine'
import { loadSafetyBundle } from '../safety-intelligence/service'
import {
  buildRebookingProposal,
  cancelDemoPass,
  confirmDemoBooking,
  confirmRebookingProposal,
  prepareBookingDraft,
  syncPassWithTripProgress,
  updateDraftAutoProvider,
} from './bookingEngine'
import { clearOnePassStorage, getActiveOnePass, loadOnePassStore, upsertOnePass } from './storage'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  clear() { this.map.clear() }
  getItem(key: string) { return this.map.get(key) ?? null }
  key(index: number) { return [...this.map.keys()][index] ?? null }
  removeItem(key: string) { this.map.delete(key) }
  setItem(key: string, value: string) { this.map.set(key, value) }
}

describe('Raasta OnePass booking orchestration', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    })
    clearOnePassStorage()
  })

  it('prepares two demonstration tickets for Bus + Metro and excludes walking legs', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const busMetro = result.ranked.find(item => item.journey.kind === 'BUS_METRO' && item.journey.busRoute === '235')!
    expect(busMetro).toBeDefined()

    const draft = prepareBookingDraft({
      journey: busMetro.journey,
      originId: 'wtc',
      destinationId: 'deccan',
      originName: 'World Trade Center, Kharadi',
      destinationName: 'Deccan Gymkhana',
      passengerName: 'Priya Deshmukh',
    })

    expect(draft.passengerName).toBe('Priya Deshmukh')
    expect(draft.bookableCount).toBe(2)
    expect(draft.totalEstimatedFare).toBe(busMetro.journey.fare)
    expect(draft.legAssessments.some(leg => leg.mode === 'WALK' && !leg.requiresBooking)).toBe(true)

    const { pass, created } = confirmDemoBooking(draft, loadOnePassStore().passes)
    expect(created).toBe(true)
    expect(pass.bookings).toHaveLength(2)
    expect(pass.bookings[0].mode).toBe('BUS')
    expect(pass.bookings[0].provider).toBe('pmpml')
    expect(pass.bookings[0].bookingKind).toBe('TICKET')
    expect(pass.bookings[1].mode).toBe('METRO')
    expect(pass.bookings[1].provider).toBe('pune_metro')
    expect(pass.bookings[1].bookingKind).toBe('TICKET')
    expect(pass.bookings.every(b => b.isDemo === true && b.integrationStatus === 'SIMULATED_BOOKING')).toBe(true)
    expect(pass.bookings.every(b => b.qrPayload.includes('NOT-VALID-FOR-TRAVEL'))).toBe(true)
    expect(pass.totalFare).toBe(busMetro.journey.fare)
  })

  it('prepares one simulated ride reservation and one metro ticket for Auto + Metro', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const autoMetro = result.ranked.find(item => item.journey.kind === 'AUTO_METRO')!
    expect(autoMetro).toBeDefined()

    const draft = prepareBookingDraft({
      journey: autoMetro.journey,
      originId: 'wtc',
      destinationId: 'deccan',
      originName: 'World Trade Center, Kharadi',
      destinationName: 'Deccan Gymkhana',
      passengerName: 'Ananya Kulkarni',
      selectedAutoProvider: 'ola_auto',
    })

    expect(draft.bookableCount).toBe(2)
    expect(draft.totalEstimatedFare).toBe(autoMetro.journey.fare)

    const { pass } = confirmDemoBooking(draft, [])
    expect(pass.bookings).toHaveLength(2)
    expect(pass.bookings[0].mode).toBe('AUTO')
    expect(pass.bookings[0].provider).toBe('ola_auto')
    expect(pass.bookings[0].bookingKind).toBe('RIDE_RESERVATION')
    expect(pass.bookings[0].estimatedPickupNote).toContain('simulated')
    expect(pass.bookings[1].mode).toBe('METRO')
    expect(pass.bookings[1].bookingKind).toBe('TICKET')
  })

  it('prepares one simulated ride reservation for Direct Auto and switches providers without fabricating fares', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const directAuto = result.ranked.find(item => item.journey.kind === 'AUTO_DIRECT')!
    expect(directAuto).toBeDefined()

    let draft = prepareBookingDraft({
      journey: directAuto.journey,
      originId: 'wtc',
      destinationId: 'deccan',
      originName: 'World Trade Center, Kharadi',
      destinationName: 'Deccan Gymkhana',
      passengerName: 'Ananya Kulkarni',
      selectedAutoProvider: 'uber_auto',
    })
    expect(draft.bookableCount).toBe(1)
    expect(draft.totalEstimatedFare).toBe(directAuto.journey.fare)

    draft = updateDraftAutoProvider(draft, 'local_auto')
    expect(draft.totalEstimatedFare).toBe(directAuto.journey.fare)
    expect(draft.legAssessments[0].providerName).toBe('Local auto-rickshaw')

    const { pass } = confirmDemoBooking(draft, [])
    expect(pass.bookings).toHaveLength(1)
    expect(pass.bookings[0].provider).toBe('local_auto')
    expect(pass.bookings[0].fare).toBe(directAuto.journey.fare)
  })

  it('prevents duplicate bookings on repeated confirmation and persists across refresh', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const busMetro = result.ranked.find(item => item.journey.kind === 'BUS_METRO')!
    const draft = prepareBookingDraft({
      journey: busMetro.journey,
      originName: 'WTC',
      destinationName: 'Deccan',
      passengerName: 'Priya Deshmukh',
    })

    const first = confirmDemoBooking(draft, loadOnePassStore().passes)
    expect(first.created).toBe(true)
    upsertOnePass(first.pass, true)

    const second = confirmDemoBooking(draft, loadOnePassStore().passes)
    expect(second.created).toBe(false)
    expect(second.pass.passId).toBe(first.pass.passId)
    expect(loadOnePassStore().passes).toHaveLength(1)

    const restored = getActiveOnePass()
    expect(restored).not.toBeNull()
    expect(restored?.passRef).toBe(first.pass.passRef)
    expect(restored?.bookings).toHaveLength(2)
  })

  it('tracks booking lifecycle states and cancellation cleanly', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const busMetro = result.ranked.find(item => item.journey.kind === 'BUS_METRO' && item.journey.busRoute === '235')!
    const draft = prepareBookingDraft({
      journey: busMetro.journey,
      originName: 'WTC',
      destinationName: 'Deccan',
      passengerName: 'Priya Deshmukh',
    })
    const { pass } = confirmDemoBooking(draft, [])
    expect(pass.bookings.every(b => b.status === 'DEMO_CONFIRMED')).toBe(true)

    const busLeg = busMetro.journey.legs.find(l => l.mode === 'BUS')!
    const duringBus = syncPassWithTripProgress(pass, busMetro.journey, busLeg.startMin + busLeg.waitMin + 1, false)
    expect(duringBus.bookings[0].status).toBe('ACTIVE')
    expect(duringBus.bookings[1].status).toBe('DEMO_CONFIRMED')

    const arrived = syncPassWithTripProgress(duringBus, busMetro.journey, busMetro.journey.arriveMin, false)
    expect(arrived.status).toBe('COMPLETED')
    expect(arrived.bookings.every(b => b.status === 'USED')).toBe(true)

    const cancelled = cancelDemoPass(pass)
    expect(cancelled.status).toBe('CANCELLED')
    expect(cancelled.bookings.every(b => b.status === 'CANCELLED')).toBe(true)
  })

  it('generates intelligent disruption rebooking proposal retaining unaffected metro booking and preserving prior fares', () => {
    const result = plan('wtc', 'deccan', 16 * 60)
    const busMetro = result.ranked.find(item => item.journey.kind === 'BUS_METRO' && item.journey.busRoute === '235')!
    const draft = prepareBookingDraft({
      journey: busMetro.journey,
      originId: 'wtc',
      destinationId: 'deccan',
      originName: 'World Trade Center, Kharadi',
      destinationName: 'Deccan Gymkhana',
      passengerName: 'Priya Deshmukh',
    })
    const { pass } = confirmDemoBooking(draft, [])
    const busLegIndex = busMetro.journey.legs.findIndex(l => l.mode === 'BUS')
    const busLeg = busMetro.journey.legs[busLegIndex]
    const boardAt = busLeg.startMin + busLeg.waitMin

    const recovery = recover(busMetro.journey, 'deccan', boardAt, true, 'BUS_DID_NOT_COME')
    expect(recovery.type).toBe('options')
    if (recovery.type !== 'options') return

    const autoMetroChoice = recovery.recovery.result.ranked.find(r => r.journey.kind === 'AUTO_METRO')!
    expect(autoMetroChoice).toBeDefined()

    const proposal = buildRebookingProposal({
      originalPass: pass,
      replacementJourney: autoMetroChoice.journey,
      minute: boardAt,
      awaitingBoarding: true,
      selectedAutoProvider: 'uber_auto',
    })

    expect(proposal.affectedBookings).toHaveLength(1)
    expect(proposal.affectedBookings[0].mode).toBe('BUS')
    expect(proposal.affectedBookings[0].status).toBe('REBOOKING_REQUIRED')

    expect(proposal.retainedBookings).toHaveLength(1)
    expect(proposal.retainedBookings[0].mode).toBe('METRO')

    expect(proposal.newBookingsPreview).toHaveLength(1)
    expect(proposal.newBookingsPreview[0].mode).toBe('AUTO')

    expect(proposal.previouslyIncurredFare).toBe(busMetro.journey.fare)
    expect(proposal.estimatedAdditionalCost).toBe(proposal.newBookingsPreview[0].fare)
    expect(proposal.combinedTotalFare).toBe(proposal.previouslyIncurredFare + proposal.estimatedAdditionalCost)

    const revisedPass = confirmRebookingProposal(proposal)
    expect(revisedPass.revision).toBe(2)
    expect(revisedPass.previousPassId).toBe(pass.passId)
    expect(revisedPass.bookings).toHaveLength(2)
    expect(revisedPass.retiredBookings.some(b => b.mode === 'BUS' && b.status === 'CANCELLED')).toBe(true)
    expect(revisedPass.previouslyIncurredFare).toBe(busMetro.journey.fare)
    expect(revisedPass.totalFare).toBe(proposal.combinedTotalFare)
  })

  it('never invents tickets or fares for custom routes with unknown transport services', async () => {
    const bundle = await loadSafetyBundle()
    const origin = corridor.origins[0]
    const destination = corridor.destinations[0]
    const customAssessment = assessCustomRouteSync({
      originId: origin.id,
      destinationId: destination.id,
      originName: origin.name,
      destinationName: destination.name,
      originPoint: { lat: origin.lat, lon: origin.lon },
      destinationPoint: { lat: destination.lat, lon: destination.lon },
      waypoints: [{ lat: 18.55, lon: 73.92 }],
      departMin: 16 * 60,
      concerns: [],
      snappedResult: null,
      bundle,
    })

    const draft = prepareBookingDraft({
      customRoute: customAssessment,
      originName: origin.name,
      destinationName: destination.name,
      passengerName: 'Priya Deshmukh',
    })

    expect(draft.isCustomWithoutSupportedLegs).toBe(true)
    expect(draft.bookableCount).toBe(0)
    expect(draft.totalEstimatedFare).toBe(0)
    expect(() => confirmDemoBooking(draft, [])).toThrow()
  })
})
