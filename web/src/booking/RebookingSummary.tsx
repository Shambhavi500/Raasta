import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react'
import { formatClock } from '../engine/planner'
import { routeLabel } from '../engine/model'
import { ModeIcon } from '../Routes'
import { Button } from '../ui'
import { AUTO_PROVIDER_OPTIONS } from './providers'
import type { AutoProviderId, RebookingProposal } from './types'

export interface RebookingSummaryProps {
  proposal: RebookingProposal
  onChangeAutoProvider: (provider: AutoProviderId) => void
  onConfirmRebooking: () => void
  onBackToOptions: () => void
}

export function RebookingSummary({
  proposal,
  onChangeAutoProvider,
  onConfirmRebooking,
  onBackToOptions,
}: RebookingSummaryProps) {
  const hasNewAuto = proposal.newBookingsPreview.some(item => item.mode === 'AUTO')

  return (
    <div className="stage-stack" aria-label="OnePass disruption rebooking proposal">
      <div className="onepass-demo-banner">
        <AlertTriangle size={18} aria-hidden />
        <div>
          <strong>Confirm OnePass Rebooking (Simulated)</strong>
          <p className="muted">
            Review affected and retained bookings before updating your demonstration Journey Pass. Real operators may not allow refunds or ticket transfers.
          </p>
        </div>
      </div>

      <section className="street-card stage-stack compact">
        <div className="inline-between">
          <strong>Alternative: {routeLabel(proposal.replacementJourney)}</strong>
          <span className="muted">Arrive {formatClock(proposal.replacementJourney.arriveMin)}</span>
        </div>

        <dl className="metric-row">
          <div>
            <dt>Prior incurred</dt>
            <dd>₹{proposal.previouslyIncurredFare}</dd>
          </div>
          <div>
            <dt>Additional cost</dt>
            <dd>+₹{proposal.estimatedAdditionalCost}</dd>
          </div>
          <div>
            <dt>Combined total</dt>
            <dd>₹{proposal.combinedTotalFare}</dd>
          </div>
        </dl>
      </section>

      {proposal.usedBookings.length > 0 && (
        <section className="street-card stage-stack compact">
          <h3 className="inline-icon-title">
            <CheckCircle2 size={16} className="lime" aria-hidden /> Completed bookings preserved ({proposal.usedBookings.length})
          </h3>
          {proposal.usedBookings.map(b => (
            <div key={b.bookingId} className="onepass-retired-row">
              <span>{b.providerName} ({b.boardingLocation} → {b.dropoffLocation})</span>
              <span>₹{b.fare} · Used</span>
            </div>
          ))}
        </section>
      )}

      {proposal.retainedBookings.length > 0 && (
        <section className="street-card stage-stack compact">
          <h3 className="inline-icon-title">
            <RefreshCw size={16} className="lime" aria-hidden /> Unaffected bookings retained ({proposal.retainedBookings.length})
          </h3>
          {proposal.retainedBookings.map(b => (
            <div key={b.bookingId} className="onepass-retired-row">
              <span>{b.providerName} ({b.boardingLocation} → {b.dropoffLocation})</span>
              <span>₹{b.fare} · Retained (₹0 extra)</span>
            </div>
          ))}
        </section>
      )}

      {proposal.affectedBookings.length > 0 && (
        <section className="street-card stage-stack compact">
          <h3 className="inline-icon-title warning">
            <AlertTriangle size={16} aria-hidden /> Affected bookings marked for cancellation ({proposal.affectedBookings.length})
          </h3>
          {proposal.affectedBookings.map(b => (
            <div key={b.bookingId} className="onepass-retired-row">
              <span>{b.providerName} ({b.boardingLocation} → {b.dropoffLocation})</span>
              <span className="warning">₹{b.fare} · Rebooking required</span>
            </div>
          ))}
        </section>
      )}

      <section className="street-card stage-stack compact">
        <h3>New bookings required ({proposal.newBookingsPreview.length})</h3>
        {hasNewAuto && (
          <div className="choice-buttons" role="radiogroup" aria-label="Recovery auto provider">
            {AUTO_PROVIDER_OPTIONS.map(option => {
              const selected = proposal.selectedAutoProvider === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-pressed={selected}
                  className="choice-button"
                  onClick={() => onChangeAutoProvider(option.id as AutoProviderId)}
                >
                  {option.name}
                </button>
              )
            })}
          </div>
        )}
        {proposal.newBookingsPreview.length === 0 ? (
          <p className="muted">No new tickets required — retained bookings cover the remaining legs.</p>
        ) : (
          proposal.newBookingsPreview.map(item => (
            <div key={item.legId} className="onepass-retired-row">
              <span className="inline-icon-title">
                <ModeIcon mode={item.mode} small route={item.route} />
                {item.providerName} ({item.from} → {item.to})
              </span>
              <strong>+₹{item.fare}</strong>
            </div>
          ))
        )}
      </section>

      <div className="inline-actions">
        <Button onClick={onConfirmRebooking}>
          <ArrowRight size={17} aria-hidden /> Confirm Rebooking & Update Pass
        </Button>
        <Button variant="outline" onClick={onBackToOptions}>
          Back to alternatives
        </Button>
      </div>
    </div>
  )
}
