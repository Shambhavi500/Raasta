import { AlertTriangle, CheckCircle2, Clock, Info, ShieldCheck, Ticket, UserCheck, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatClock } from '../engine/planner'
import { ModeIcon } from '../Routes'
import { Action, Button, Header, distanceLabel } from '../ui'
import { AUTO_PROVIDER_OPTIONS, INTEGRATION_STATUS_LABELS } from './providers'
import type { AutoProviderId, BookingDraft } from './types'

export interface BookingSummaryProps {
  draft: BookingDraft
  busy?: boolean
  autoDemoBookingEnabled?: boolean
  onToggleAutoDemoBooking?: (enabled: boolean) => void
  onSelectAutoProvider: (provider: AutoProviderId) => void
  onConfirm: () => void
  onBack: () => void
  onInspectCustomRoute?: () => void
}

export function BookingSummary({
  draft,
  busy = false,
  autoDemoBookingEnabled = false,
  onToggleAutoDemoBooking,
  onSelectAutoProvider,
  onConfirm,
  onBack,
  onInspectCustomRoute,
}: BookingSummaryProps) {
  const [confirmClicked, setConfirmClicked] = useState(false)
  const [countdownSec, setCountdownSec] = useState<number | null>(() => (
    autoDemoBookingEnabled && draft.bookableCount > 0 && Boolean(draft.journey) ? 10 : null
  ))
  const cancelledRef = useRef(false)
  const hasAutoLeg = draft.legAssessments.some(leg => leg.mode === 'AUTO' && leg.requiresBooking)
  const selectedProviderMeta = AUTO_PROVIDER_OPTIONS.find(opt => opt.id === draft.selectedAutoProvider)

  useEffect(() => {
    if (!autoDemoBookingEnabled || countdownSec === null || busy || confirmClicked || cancelledRef.current || !draft.journey || draft.bookableCount === 0) {
      return
    }
    if (countdownSec <= 0) {
      setConfirmClicked(true)
      onConfirm()
      return
    }
    const timer = window.setTimeout(() => {
      if (!cancelledRef.current) {
        setCountdownSec(prev => (prev !== null ? prev - 1 : null))
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [autoDemoBookingEnabled, busy, confirmClicked, countdownSec, draft.bookableCount, draft.journey, onConfirm])

  function handleConfirmClick() {
    if (busy || confirmClicked || draft.bookableCount === 0 || !draft.journey) return
    setCountdownSec(null)
    setConfirmClicked(true)
    onConfirm()
  }

  function handleCancelBooking() {
    cancelledRef.current = true
    setCountdownSec(null)
    onBack()
  }

  return (
    <main className="stage" id="main-content">
      <Header title="Raasta OnePass · Booking Summary" back={onBack} />
      <div className="stage-content stage-stack">
        <div className="onepass-demo-banner" role="note">
          <AlertTriangle size={18} aria-hidden />
          <div>
            <strong>DEMO — NOT VALID FOR TRAVEL</strong>
            <p className="muted">
              Simulated unified booking experience. No real payment is processed, no official tickets are issued, and your personal profile stays on this device.
            </p>
          </div>
        </div>

        <section className="street-card stage-stack compact" aria-label="Passenger and journey details">
          <div className="inline-between">
            <span className="tag">OnePass Unified Checkout (Demo)</span>
            <span className="muted" style={{ fontSize: '.8125rem' }}>{draft.parentJourneyId}</span>
          </div>

          <div className="onepass-passenger-row">
            <UserCheck size={17} className="lime" aria-hidden />
            <div>
              <small className="muted">Registered passenger</small>
              <strong>{draft.passengerName}</strong>
            </div>
          </div>

          <p className="trip-label">
            <strong>{draft.originName}</strong> → <strong>{draft.destinationName}</strong>
          </p>

          {draft.departMin !== null && draft.arriveMin !== null ? (
            <p className="muted">
              Depart <strong>{formatClock(draft.departMin)}</strong> · Est. arrival <strong>{formatClock(draft.arriveMin)}</strong>
            </p>
          ) : (
            <p className="muted">Custom drawn path · Departure & schedule unverified</p>
          )}

          <dl className="metric-row">
            <div>
              <dt>Tickets / rides</dt>
              <dd>{draft.bookableCount}</dd>
            </div>
            <div>
              <dt>Est. total fare</dt>
              <dd>{draft.isCustomWithoutSupportedLegs ? 'Not estimated' : `₹${draft.totalEstimatedFare}`}</dd>
            </div>
            <div>
              <dt>Real charge</dt>
              <dd>₹0 (Demo)</dd>
            </div>
          </dl>
        </section>

        {hasAutoLeg && (
          <section className="street-card stage-stack compact" aria-label="Auto provider selection">
            <h2>Select auto-rickshaw provider (Demo)</h2>
            <p className="muted">
              Choose how you want this auto leg represented in your simulated OnePass. Raasta uses its Pune RTA meter estimate (no fabricated live drivers or surge pricing).
            </p>
            <div className="choice-buttons" role="radiogroup" aria-label="Auto provider">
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
            {selectedProviderMeta && (
              <p className="muted" style={{ fontSize: '.8125rem' }}>
                Selected: <strong>{selectedProviderMeta.name}</strong> · {selectedProviderMeta.disclaimer}
              </p>
            )}
          </section>
        )}

        <section className="stage-stack compact" aria-label="Transport legs and booking breakdown">
          <h2>Prepared transport bookings ({draft.bookableCount})</h2>

          {draft.isCustomWithoutSupportedLegs && (
            <div className="street-card stage-stack compact" role="status">
              <div className="inline-icon-title warning">
                <Info size={18} aria-hidden />
                <strong>Custom Route Assessment Only</strong>
              </div>
              <p className="muted">
                This manually drawn path does not specify identifiable PMPML Bus, Pune Metro, or Auto legs. Raasta never invents transit tickets or fares for unknown services.
              </p>
              {draft.customRoute && (
                <p className="muted">
                  Distance: {distanceLabel(draft.customRoute.totalDistanceM)} · Confidence: {draft.customRoute.safetySummary.confidenceLabel}
                </p>
              )}
              {onInspectCustomRoute && (
                <Button variant="outline" onClick={onInspectCustomRoute}>
                  Inspect or edit custom route
                </Button>
              )}
            </div>
          )}

          <ol className="onepass-leg-list">
            {draft.legAssessments.map(leg => (
              <li key={leg.legId} className="onepass-leg-card">
                <div className="inline-between">
                  <div className="inline-icon-title">
                    <ModeIcon mode={leg.mode} small route={leg.route} />
                    <strong>
                      {leg.mode === 'WALK'
                        ? 'Walking segment'
                        : leg.providerName ?? leg.mode}
                    </strong>
                  </div>
                  <span className="onepass-leg-fare">
                    {leg.requiresBooking ? `₹${leg.fare}` : 'No booking'}
                  </span>
                </div>

                <div className="onepass-badges">
                  {leg.requiresBooking && leg.supported ? (
                    <>
                      <span className="tag">
                        {leg.bookingKind === 'RIDE_RESERVATION' ? 'Simulated Ride Reservation' : 'Demo Ticket'}
                      </span>
                      <span className="tag onepass-tag-neutral">
                        {INTEGRATION_STATUS_LABELS.SIMULATED_BOOKING}
                      </span>
                    </>
                  ) : (
                    <span className="tag onepass-tag-neutral">
                      {leg.supported ? 'No ticket required' : 'Not bookable'}
                    </span>
                  )}
                </div>

                <p className="muted" style={{ fontSize: '.875rem' }}>
                  {leg.from} → {leg.to}
                  {leg.distanceM !== undefined && ` · ${distanceLabel(leg.distanceM)}`}
                  {leg.moveMin > 0 && ` · ~${leg.moveMin} min`}
                </p>

                {leg.estimatedPickupNote && (
                  <p className="lime" style={{ fontSize: '.84rem' }}>{leg.estimatedPickupNote}</p>
                )}

                <p style={{ fontSize: '.875rem' }}>{leg.boardingInstruction}</p>

                {leg.transferInstruction && (
                  <p className="muted" style={{ fontSize: '.84rem' }}>
                    <strong>Transfer:</strong> {leg.transferInstruction}
                  </p>
                )}

                {leg.reason && (
                  <p className="muted" style={{ fontSize: '.8125rem' }}>{leg.reason}</p>
                )}
              </li>
            ))}
          </ol>
        </section>

        {draft.warnings.length > 0 && (
          <section className="street-card stage-stack compact" aria-label="Service availability warnings">
            <h2 className="inline-icon-title warning">
              <AlertTriangle size={17} aria-hidden /> Service & availability warnings
            </h2>
            <ul className="cautions">
              {draft.warnings.map((warning, idx) => (
                <li key={idx}>
                  <AlertTriangle size={15} aria-hidden />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="street-card stage-stack compact" aria-label="Simulated transaction and integration status">
          <div className="inline-icon-title">
            <ShieldCheck size={17} className="lime" aria-hidden />
            <strong>Simulated transaction & privacy guarantee</strong>
          </div>
          <p className="muted" style={{ fontSize: '.84rem' }}>
            Confirming generates local demonstration tickets stored only in this browser. No payment credentials are collected, no money is charged, and personal details are never sent to PMPML, Pune Metro, Uber, or Ola.
          </p>
          <p className="muted" style={{ fontSize: '.8125rem' }}>
            Integration mode: <strong>Simulated booking</strong> (Authorized operator API integration required for real confirmed tickets. Future real integrations never treat silence as payment authorization).
          </p>
          {draft.bookableCount > 0 && draft.journey && onToggleAutoDemoBooking && (
            <label className="consent-row" style={{ fontSize: '.8125rem' }}>
              <input
                type="checkbox"
                checked={autoDemoBookingEnabled}
                onChange={event => {
                  const enabled = event.target.checked
                  onToggleAutoDemoBooking(enabled)
                  if (enabled) {
                    cancelledRef.current = false
                    setCountdownSec(10)
                  } else {
                    setCountdownSec(null)
                  }
                }}
              />
              <span>Enable 10-second automatic demo booking countdown (simulation only)</span>
            </label>
          )}
          {autoDemoBookingEnabled && countdownSec !== null && (
            <div className="onepass-countdown-pill" role="status">
              <Clock size={15} aria-hidden />
              <span>Your demo journey booking will be prepared automatically in {countdownSec} seconds.</span>
            </div>
          )}
        </section>
      </div>

      <Action>
        {draft.bookableCount > 0 && draft.journey ? (
          <div className="inline-actions">
            <Button onClick={handleConfirmClick} disabled={busy || confirmClicked}>
              <Ticket size={18} aria-hidden />
              {busy || confirmClicked ? 'Preparing OnePass…' : 'Confirm Demo Booking'}
            </Button>
            <Button variant="outline" className="error" onClick={handleCancelBooking}>
              <XCircle size={17} aria-hidden /> Cancel Booking
            </Button>
          </div>
        ) : (
          <Button variant="outline" onClick={onBack}>
            <CheckCircle2 size={18} aria-hidden /> Back to Route Comparison
          </Button>
        )}
      </Action>
    </main>
  )
}
