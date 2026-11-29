import { AlertTriangle, CheckCircle2, ExternalLink, Navigation, QrCode, ShieldAlert, Ticket, XCircle } from 'lucide-react'
import { useState } from 'react'
import { formatClock } from '../engine/planner'
import { ModeIcon } from '../Routes'
import { Action, Button, Header, distanceLabel } from '../ui'
import { findNextBooking, formatBookingStatusLabel } from './bookingEngine'
import { DEMO_TICKET_BANNER, INTEGRATION_STATUS_LABELS, getProviderAdapter } from './providers'
import type { BookingRecord, OnePassJourneyPass } from './types'

export function SyntheticQrCode({ payload, label }: { payload: string; label: string }) {
  const size = 21
  const cells: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false))

  const placeFinder = (row0: number, col0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4
        cells[row0 + r][col0 + c] = border || inner
      }
    }
  }

  placeFinder(0, 0)
  placeFinder(0, size - 7)
  placeFinder(size - 7, 0)

  let seed = 0x811c9dc5
  for (let i = 0; i < payload.length; i += 1) {
    seed ^= payload.charCodeAt(i)
    seed = Math.imul(seed, 0x01000193) >>> 0
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8
      const inTopRight = r < 8 && c >= size - 8
      const inBottomLeft = r >= size - 8 && c < 8
      if (inTopLeft || inTopRight || inBottomLeft) continue
      if (r === 6 || c === 6) {
        cells[r][c] = (r + c) % 2 === 0
        continue
      }
      seed ^= (r * 31 + c * 17)
      seed = (Math.imul(seed, 0x45d9f3b) ^ (seed >>> 16)) >>> 0
      cells[r][c] = (seed & 1) === 1
    }
  }

  return (
    <div className="onepass-qr-wrap">
      <svg
        width="108"
        height="108"
        viewBox={`0 0 ${size + 2} ${size + 2}`}
        role="img"
        aria-label={label}
        className="onepass-qr-svg"
      >
        <rect x="0" y="0" width={size + 2} height={size + 2} fill="#f4f4f0" rx="2" />
        {cells.map((row, r) =>
          row.map((filled, c) =>
            filled ? <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#151618" /> : null,
          ),
        )}
      </svg>
      <code className="onepass-qr-caption">{payload}</code>
    </div>
  )
}

function statusClass(status: BookingRecord['status']): string {
  switch (status) {
    case 'ACTIVE':
    case 'DEMO_CONFIRMED':
      return 'onepass-status-confirmed'
    case 'USED':
      return 'onepass-status-used'
    case 'CANCELLED':
    case 'REBOOKING_REQUIRED':
      return 'onepass-status-cancelled'
    default:
      return ''
  }
}

export function BookingTicketCard({ booking, isNext = false }: { booking: BookingRecord; isNext?: boolean }) {
  const adapter = getProviderAdapter(booking.provider)
  const handoff = adapter.buildExternalHandoff?.(booking.boardingLocation, booking.dropoffLocation) ?? null
  const cardHeading = booking.mode === 'BUS'
    ? `Bus Ticket · ${booking.routeLabel ?? booking.providerName}`
    : booking.mode === 'METRO'
      ? `Metro Ticket · ${booking.providerName}`
      : `Auto Reservation · ${booking.providerName}`

  return (
    <article
      className={`onepass-ticket-card ${isNext ? 'onepass-ticket-next' : ''} ${booking.status === 'CANCELLED' ? 'onepass-ticket-cancelled' : ''}`}
      aria-label={cardHeading}
    >
      <div className="onepass-ticket-demo-strip">
        <ShieldAlert size={14} aria-hidden />
        <span>{DEMO_TICKET_BANNER}</span>
      </div>

      <div className="inline-between">
        <div className="inline-icon-title">
          <ModeIcon mode={booking.mode} small route={booking.routeLabel?.replace(/^Bus\s+/i, '')} />
          <div>
            <strong>{cardHeading}</strong>
            <p className="muted" style={{ fontSize: '.78rem' }}>
              Ref: {booking.ticketRef} · {booking.bookingId}
            </p>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <strong className="onepass-leg-fare">₹{booking.fare}</strong>
          <div>
            <span className={`tag ${statusClass(booking.status)}`}>
              {formatBookingStatusLabel(booking.status)}
            </span>
          </div>
        </div>
      </div>

      <div className="onepass-ticket-meta">
        <p><strong>Passenger:</strong> {booking.passengerName}</p>
        <p>
          <strong>{booking.mode === 'AUTO' ? 'Pickup:' : 'Boarding:'}</strong> {booking.boardingLocation}
          {' → '}
          <strong>{booking.mode === 'AUTO' ? 'Drop-off:' : 'Alight:'}</strong> {booking.dropoffLocation}
        </p>
        <p>
          <strong>{booking.mode === 'AUTO' ? 'Simulated pickup:' : 'Scheduled depart:'}</strong>{' '}
          {booking.estimatedPickupNote ?? booking.scheduledDepartureLabel}
        </p>
        {booking.retainedFromPassId && (
          <p className="lime" style={{ fontSize: '.8125rem' }}>
            Retained from original OnePass (simulated flexibility; verify operator rules in real travel).
          </p>
        )}
      </div>

      <p className="muted" style={{ fontSize: '.84rem' }}>{booking.boardingInstruction}</p>
      {booking.transferInstruction && (
        <p className="muted" style={{ fontSize: '.84rem' }}>
          <strong>Transfer:</strong> {booking.transferInstruction}
        </p>
      )}

      <div className="onepass-ticket-qr-row">
        <SyntheticQrCode
          payload={booking.qrPayload}
          label={`Synthetic demonstration QR for ${cardHeading}: ${booking.ticketRef}. ${DEMO_TICKET_BANNER}`}
        />
        <div className="onepass-qr-info">
          <span className="inline-icon-title" style={{ fontSize: '.8125rem' }}>
            <QrCode size={15} aria-hidden /> Synthetic Demo Reference
          </span>
          <p className="muted" style={{ fontSize: '.78rem' }}>
            {INTEGRATION_STATUS_LABELS[booking.integrationStatus]}. Not an official transit pass or gate credential.
          </p>
          {handoff && booking.status !== 'CANCELLED' && (
            <div className="onepass-handoff-box">
              <a
                href={handoff.url}
                target="_blank"
                rel="noopener noreferrer"
                className="onepass-handoff-link"
              >
                <ExternalLink size={13} aria-hidden /> {handoff.label}
              </a>
              <p className="muted" style={{ fontSize: '.74rem' }}>
                {handoff.warning}
              </p>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export interface JourneyPassProps {
  pass: OnePassJourneyPass
  activeLegIndex?: number
  isJourneyActive?: boolean
  onStartJourney?: () => void
  onCancelPass: () => void
  onBack: () => void
}

export function JourneyPass({
  pass,
  activeLegIndex = 0,
  isJourneyActive = false,
  onStartJourney,
  onCancelPass,
  onBack,
}: JourneyPassProps) {
  const [confirmCancel, setConfirmCancel] = useState(false)
  const nextBooking = findNextBooking(pass, activeLegIndex)
  const bookedTime = new Date(pass.bookedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const isCancelled = pass.status === 'CANCELLED'
  const isCompleted = pass.status === 'COMPLETED'

  return (
    <main className="stage" id="main-content">
      <Header title="Raasta OnePass" back={onBack} />
      <div className="stage-content stage-stack">
        <div className="onepass-demo-banner" role="note">
          <AlertTriangle size={18} aria-hidden />
          <div>
            <strong>{DEMO_TICKET_BANNER}</strong>
            <p className="muted">
              Consolidated local demonstration pass. Stored on this browser so it stays available after refresh.
            </p>
          </div>
        </div>

        <section className="street-card stage-stack compact" aria-label="OnePass summary">
          <div className="inline-between">
            <span className="tag">
              <Ticket size={13} aria-hidden /> {pass.passRef}
              {pass.revision > 1 ? ` · Rev ${pass.revision}` : ''}
            </span>
            <span className={`tag ${isCancelled ? 'onepass-status-cancelled' : 'onepass-status-confirmed'}`}>
              {pass.status === 'DEMO_CONFIRMED'
                ? 'Demo Confirmed'
                : pass.status === 'ACTIVE'
                  ? 'Active Journey'
                  : pass.status === 'COMPLETED'
                    ? 'Completed'
                    : 'Cancelled'}
            </span>
          </div>

          <h2 style={{ marginTop: 2 }}>{pass.originName} → {pass.destinationName}</h2>
          <p className="muted" style={{ fontSize: '.875rem' }}>
            Journey ID: <strong>{pass.parentJourneyId}</strong> · Booked: {bookedTime}
          </p>
          <p style={{ fontSize: '.9375rem' }}>
            Passenger: <strong>{pass.passengerName}</strong>
          </p>

          <dl className="metric-row">
            <div>
              <dt>Combined fare</dt>
              <dd>₹{pass.totalFare}</dd>
            </div>
            <div>
              <dt>Depart / Arrive</dt>
              <dd style={{ fontSize: '.95rem' }}>{formatClock(pass.departMin)}–{formatClock(pass.arriveMin)}</dd>
            </div>
            <div>
              <dt>Bookings</dt>
              <dd>{pass.bookings.length}</dd>
            </div>
          </dl>

          {pass.revision > 1 && (
            <p className="lime" style={{ fontSize: '.84rem' }}>
              Disruption-revised pass · Prior incurred fare: ₹{pass.previouslyIncurredFare} · Additional cost: +₹{pass.additionalCost}
            </p>
          )}
        </section>

        {nextBooking && !isCancelled && (
          <section className="boarding-card stage-stack compact" aria-label="Next transport leg">
            <div className="inline-between">
              <strong className="inline-icon-title">
                <Navigation size={16} className="lime" aria-hidden />
                Next transport leg: {nextBooking.routeLabel ?? nextBooking.providerName}
              </strong>
              <span className="tag">{nextBooking.ticketRef}</span>
            </div>
            <p className="muted" style={{ fontSize: '.875rem' }}>{nextBooking.boardingInstruction}</p>
            {nextBooking.transferInstruction && (
              <p className="muted" style={{ fontSize: '.84rem' }}>
                <strong>Upcoming transfer:</strong> {nextBooking.transferInstruction}
              </p>
            )}
          </section>
        )}

        <section className="stage-stack" aria-label="Demonstration tickets and reservations">
          <h2>Tickets & reservations ({pass.bookings.length})</h2>
          {pass.bookings.map(booking => (
            <BookingTicketCard
              key={booking.bookingId}
              booking={booking}
              isNext={nextBooking?.bookingId === booking.bookingId}
            />
          ))}
        </section>

        <section className="street-card stage-stack compact" aria-label="Boarding sequence">
          <h2>Boarding sequence</h2>
          <ol className="onepass-sequence-list">
            {pass.journey.legs.map((leg, index) => {
              const matching = pass.bookings.find(b => b.legIndex === index)
              return (
                <li key={`${leg.mode}-${index}`} className="onepass-sequence-item">
                  <ModeIcon mode={leg.mode} small route={leg.route} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>
                      {leg.mode === 'WALK'
                        ? `Walk to ${leg.to}`
                        : `${matching?.providerName ?? leg.mode}${leg.route ? ` (${leg.route})` : ''} · ${leg.from} → ${leg.to}`}
                    </strong>
                    <p className="muted" style={{ fontSize: '.8125rem' }}>
                      {formatClock(leg.startMin)} · {leg.moveMin} min
                      {leg.distanceM ? ` · ${distanceLabel(leg.distanceM)}` : ''}
                      {matching ? ` · ${matching.ticketRef} (${formatBookingStatusLabel(matching.status)})` : ' · No ticket required'}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        {pass.retiredBookings.length > 0 && (
          <details className="why-route">
            <summary>Prior / superseded bookings ({pass.retiredBookings.length})</summary>
            <div className="why-route-body">
              {pass.retiredBookings.map(booking => (
                <div key={booking.bookingId} className="onepass-retired-row">
                  <span>
                    <strong>{booking.providerName}</strong> ({booking.boardingLocation} → {booking.dropoffLocation})
                  </span>
                  <span>
                    ₹{booking.fare} · {formatBookingStatusLabel(booking.status)}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}

        {!isCancelled && !isCompleted && (
          <div className="stage-stack compact">
            {!confirmCancel ? (
              <Button variant="outline" className="error" onClick={() => setConfirmCancel(true)}>
                <XCircle size={17} aria-hidden /> Cancel Demo Booking
              </Button>
            ) : (
              <div className="street-card stage-stack compact">
                <p className="muted" style={{ fontSize: '.875rem' }}>
                  Cancel this local demonstration OnePass? In real travel, operator cancellation & refund rules vary by provider.
                </p>
                <div className="inline-actions">
                  <Button variant="danger" onClick={() => { setConfirmCancel(false); onCancelPass() }}>
                    Confirm Cancellation
                  </Button>
                  <Button variant="text" onClick={() => setConfirmCancel(false)}>
                    Keep Pass
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Action>
        {onStartJourney && !isCancelled && !isCompleted ? (
          <Button onClick={onStartJourney}>
            <CheckCircle2 size={18} aria-hidden /> {isJourneyActive ? 'Resume Journey' : 'Start Journey'}
          </Button>
        ) : (
          <Button variant="outline" onClick={onBack}>
            Back to planner
          </Button>
        )}
      </Action>
    </main>
  )
}
