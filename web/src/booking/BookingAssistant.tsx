import { AlertTriangle, CheckCircle2, Clock, Ticket, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ModeIcon } from '../Routes'
import { Button } from '../ui'
import { AUTO_PROVIDER_OPTIONS } from './providers'
import type { AutoProviderId, BookingDraft, OnePassJourneyPass } from './types'

export interface BookingAssistantProps {
  draft: BookingDraft
  existingPass?: OnePassJourneyPass | null
  autoDemoBookingEnabled: boolean
  onToggleAutoDemoBooking: (enabled: boolean) => void
  onSelectAutoProvider: (provider: AutoProviderId) => void
  onConfirmBooking: (draft: BookingDraft) => void
  onViewPass: () => void
  onOpenFullSummary: () => void
}

type AssistantStage = 'initial' | 'reminder' | 'confirm' | 'dismissed'

export function BookingAssistant({
  draft,
  existingPass,
  autoDemoBookingEnabled,
  onToggleAutoDemoBooking,
  onSelectAutoProvider,
  onConfirmBooking,
  onViewPass,
  onOpenFullSummary,
}: BookingAssistantProps) {
  const [stage, setStage] = useState<AssistantStage>('initial')
  const [countdownSec, setCountdownSec] = useState<number | null>(null)
  const cancelledRef = useRef(false)
  const confirmedRef = useRef(false)

  const bookableLegs = draft.legAssessments.filter(leg => leg.requiresBooking && leg.supported)
  const hasAutoLeg = bookableLegs.some(leg => leg.mode === 'AUTO')
  const alreadyBooked = Boolean(existingPass && existingPass.status !== 'CANCELLED' && existingPass.idempotencyKey === draft.idempotencyKey)

  // 5-second non-response reminder on initial prompt
  useEffect(() => {
    if (stage !== 'initial' || alreadyBooked || draft.isCustomWithoutSupportedLegs || draft.bookableCount === 0 || cancelledRef.current) {
      return
    }
    const timer = window.setTimeout(() => {
      if (cancelledRef.current) return
      setStage('reminder')
      if (autoDemoBookingEnabled) {
        setCountdownSec(10)
      }
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [alreadyBooked, autoDemoBookingEnabled, draft.bookableCount, draft.isCustomWithoutSupportedLegs, stage])

  // 10-second opt-in automatic demo booking countdown on second prompt
  useEffect(() => {
    if (
      (stage !== 'reminder' && stage !== 'confirm')
      || !autoDemoBookingEnabled
      || countdownSec === null
      || alreadyBooked
      || cancelledRef.current
      || confirmedRef.current
    ) {
      return
    }
    if (countdownSec <= 0) {
      confirmedRef.current = true
      onConfirmBooking(draft)
      return
    }
    const tick = window.setTimeout(() => {
      if (!cancelledRef.current) {
        setCountdownSec(prev => (prev !== null ? prev - 1 : null))
      }
    }, 1000)
    return () => window.clearTimeout(tick)
  }, [alreadyBooked, autoDemoBookingEnabled, countdownSec, draft, onConfirmBooking, stage])

  if (draft.isCustomWithoutSupportedLegs || draft.bookableCount === 0) {
    return null
  }

  if (alreadyBooked && existingPass) {
    return (
      <section className="onepass-assistant-card" aria-label="Raasta OnePass booking status">
        <div className="inline-between">
          <div className="inline-icon-title">
            <CheckCircle2 size={18} className="lime" aria-hidden />
            <strong>OnePass Ready · {existingPass.passRef}</strong>
          </div>
          <span className="tag onepass-status-confirmed">Demo Confirmed</span>
        </div>
        <p className="muted" style={{ fontSize: '.875rem' }}>
          All {existingPass.bookings.length} required transport bookings are prepared for {existingPass.passengerName} (₹{existingPass.totalFare} estimated).
        </p>
        <Button onClick={onViewPass}>
          <Ticket size={17} aria-hidden /> View Journey Pass
        </Button>
      </section>
    )
  }

  if (stage === 'dismissed') {
    return (
      <section className="street-card inline-between" aria-label="OnePass booking assistant dismissed">
        <span className="muted" style={{ fontSize: '.84rem' }}>
          Booking skipped. You can still book anytime from any route card.
        </span>
        <Button
          variant="text"
          onClick={() => {
            cancelledRef.current = false
            setCountdownSec(null)
            setStage('initial')
          }}
        >
          Book tickets
        </Button>
      </section>
    )
  }

  function handleBookNow() {
    cancelledRef.current = false
    setStage('confirm')
    if (autoDemoBookingEnabled) {
      setCountdownSec(10)
    } else {
      setCountdownSec(null)
    }
  }

  function handleCancelOrNotNow() {
    cancelledRef.current = true
    setCountdownSec(null)
    setStage('dismissed')
  }

  function handleConfirmNow() {
    if (confirmedRef.current) return
    confirmedRef.current = true
    setCountdownSec(null)
    onConfirmBooking(draft)
  }

  function handleToggleAutoBooking(checked: boolean) {
    onToggleAutoDemoBooking(checked)
    if (checked && (stage === 'reminder' || stage === 'confirm')) {
      cancelledRef.current = false
      setCountdownSec(10)
    } else if (!checked) {
      setCountdownSec(null)
    }
  }

  return (
    <section className="onepass-assistant-card" aria-label="Raasta OnePass booking assistant" aria-live="polite">
      <div className="inline-between">
        <span className="tag">Raasta OnePass Assistant (Demo)</span>
        <strong className="lime">₹{draft.totalEstimatedFare}</strong>
      </div>

      {stage === 'initial' ? (
        <>
          <h2>Would you like Raasta to book all the required tickets for this journey?</h2>
          <ul className="onepass-leg-list">
            {bookableLegs.map(leg => (
              <li key={leg.legId} className="onepass-retired-row">
                <span className="inline-icon-title">
                  <ModeIcon mode={leg.mode} small route={leg.route} />
                  <span>{leg.providerName}{leg.route ? ` (${leg.route})` : ''} · {leg.from} → {leg.to}</span>
                </span>
                <strong>₹{leg.fare}</strong>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ fontSize: '.8125rem' }}>
            Combined estimated fare: <strong>₹{draft.totalEstimatedFare}</strong> · Walking legs require no ticket.
          </p>

          <label className="consent-row" style={{ fontSize: '.8125rem' }}>
            <input
              type="checkbox"
              checked={autoDemoBookingEnabled}
              onChange={event => handleToggleAutoBooking(event.target.checked)}
            />
            <span>Enable 10-second automatic demo booking (simulation only — never authorizes real payments)</span>
          </label>

          <div className="inline-actions">
            <Button onClick={handleBookNow}>
              <Ticket size={17} aria-hidden /> Book Now
            </Button>
            <Button variant="outline" onClick={handleCancelOrNotNow}>
              Not Now
            </Button>
          </div>
        </>
      ) : (
        <>
          <h2>
            {stage === 'reminder'
              ? 'Booking reminder — confirm your OnePass tickets?'
              : 'Confirm complete fare breakdown & providers'}
          </h2>

          <p className="muted" style={{ fontSize: '.84rem' }}>
            Passenger: <strong>{draft.passengerName}</strong> · {draft.originName} → {draft.destinationName}
          </p>

          {hasAutoLeg && (
            <div className="choice-buttons" role="radiogroup" aria-label="Auto provider in assistant">
              {AUTO_PROVIDER_OPTIONS.map(option => {
                const selected = draft.selectedAutoProvider === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-pressed={selected}
                    className="choice-button"
                    onClick={() => onSelectAutoProvider(option.id as AutoProviderId)}
                  >
                    {option.name}
                  </button>
                )
              })}
            </div>
          )}

          <ul className="onepass-leg-list">
            {bookableLegs.map(leg => (
              <li key={leg.legId} className="onepass-retired-row">
                <span className="inline-icon-title">
                  <ModeIcon mode={leg.mode} small route={leg.route} />
                  <span>
                    <strong>{leg.providerName}</strong> ({leg.bookingKind === 'RIDE_RESERVATION' ? 'Simulated Reservation' : 'Demo Ticket'})
                    {' · '}{leg.from} → {leg.to}
                  </span>
                </span>
                <strong>₹{leg.fare}</strong>
              </li>
            ))}
          </ul>

          <div className="inline-between" style={{ borderTop: '1px solid #ffffff1a', paddingTop: 6 }}>
            <strong>Combined estimated fare ({bookableLegs.length} {bookableLegs.length === 1 ? 'booking' : 'bookings'})</strong>
            <strong className="lime">₹{draft.totalEstimatedFare} (₹0 real charge)</strong>
          </div>

          <label className="consent-row" style={{ fontSize: '.8125rem' }}>
            <input
              type="checkbox"
              checked={autoDemoBookingEnabled}
              onChange={event => handleToggleAutoBooking(event.target.checked)}
            />
            <span>Auto-prepare demo booking with 10s countdown (simulation only)</span>
          </label>

          {autoDemoBookingEnabled && countdownSec !== null && (
            <div className="onepass-countdown-pill" role="status">
              <Clock size={15} aria-hidden />
              <span>Your demo journey booking will be prepared automatically in {countdownSec} seconds.</span>
            </div>
          )}

          <p className="muted" style={{ fontSize: '.78rem' }}>
            <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden />
            DEMO — NOT VALID FOR TRAVEL. Real future ticketing never treats silence as payment authorization.
          </p>

          <div className="inline-actions">
            <Button onClick={handleConfirmNow}>
              <Ticket size={17} aria-hidden /> Confirm Now
            </Button>
            <Button variant="outline" className="error" onClick={handleCancelOrNotNow}>
              <XCircle size={17} aria-hidden /> Cancel Booking
            </Button>
          </div>
          <Button variant="text" onClick={onOpenFullSummary}>
            Open full Booking Summary
          </Button>
        </>
      )}
    </section>
  )
}
