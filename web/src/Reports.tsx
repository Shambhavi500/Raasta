import { CheckCircle2, Flag } from 'lucide-react'
import { useState } from 'react'
import { formatClock, type Condition, type Evidence, type Journey } from './engine'
import { useI18n } from './i18n'
import { Action, Button, Header, itemKey } from './ui'

type ReportStatus = 'UNVERIFIED' | 'VERIFIED' | 'REJECTED'
type Rating = 'Good' | 'Okay' | 'Poor'
export type Report = Evidence & { id: string; journey: string; status: ReportStatus; createdAt: number }
export type JourneyFeedback = { id: string; journey: string; rating?: Rating; confidenceScore?: 1 | 2 | 3 | 4 | 5; reportIds: string[]; createdAt: number }
export type FeedbackLog = { reports: Report[]; feedback: JourneyFeedback[] }
export const emptyFeedback: FeedbackLog = { reports: [], feedback: [] }

const conditions: Record<Condition, string> = {
  BUS_LATE_OR_MISSING: 'Bus late or didn’t come',
  MISSED_CONNECTION: 'Missed connection',
  CROWDED: 'Very crowded',
  POOR_LIGHTING: 'Poor lighting',
  FOOTPATH_PROBLEM: 'Footpath problem',
  FELT_UNSAFE: 'Felt unsafe',
}
const reportStatus: Record<ReportStatus, string> = {
  UNVERIFIED: 'Waiting for review',
  VERIFIED: 'Verified',
  REJECTED: 'Rejected',
}
const ratings: Rating[] = ['Good', 'Okay', 'Poor']

export function validFeedback(value: unknown) {
  if (!value || typeof value !== 'object') return false
  const data = value as FeedbackLog
  return Array.isArray(data.reports) && Array.isArray(data.feedback)
    && data.reports.every(report => report && typeof report.id === 'string'
      && typeof report.place === 'string' && typeof report.journey === 'string'
      && Object.hasOwn(conditions, report.condition) && Object.hasOwn(reportStatus, report.status))
    && data.feedback.every(item => item && typeof item.id === 'string' && typeof item.journey === 'string'
      && (item.rating === undefined || ratings.includes(item.rating)))
}

export function Feedback({
  journey, original, fare, changes, saved, save, another, reports,
}: {
  journey: Journey; original: Journey; fare: number; changes: number; saved: boolean
  save: (entry: JourneyFeedback, reports: Report[]) => boolean; another: () => void; reports: () => void
}) {
  const { t } = useI18n()
  const [rating, setRating] = useState<Rating>()
  const [confidenceScore, setConfidenceScore] = useState<1 | 2 | 3 | 4 | 5>()
  const [selected, setSelected] = useState<Condition[]>([])
  const [placeIndex, setPlaceIndex] = useState(0)
  const [error, setError] = useState('')
  const destination = journey.legs.at(-1)?.to ?? ''
  const places = [...new Set([...original.legs, ...journey.legs].flatMap(leg => [leg.from, leg.to]))]

  function submit() {
    const label = `${original.legs[0].from} → ${destination}`
    const place = places[placeIndex] ?? destination
    const createdAt = Date.now()
    const route = [...journey.legs, ...original.legs].find(leg => leg.mode === 'BUS' && (leg.from === place || leg.to === place))?.route
    const entries = selected.map((condition): Report => ({
      id: itemKey(), journey: label, status: 'UNVERIFIED', createdAt, condition, place, route,
    }))
    if (!save({ id: itemKey(), journey: label, rating, confidenceScore, reportIds: entries.map(report => report.id), createdAt }, entries)) {
      setError('Raasta could not save feedback. Browser storage may be unavailable.')
    }
  }

  return <main className="stage" id="main-content">
    <div className="stage-content stage-stack feedback-content">
      <div className="arrival-heading">
        <CheckCircle2 size={40} aria-hidden />
        <div><h1>You’ve arrived</h1><p className="muted">{destination} · {formatClock(journey.arriveMin)}</p></div>
      </div>
      <dl className="metric-row"><div><dt>Travel time</dt><dd>{journey.arriveMin - original.departMin} min</dd></div><div><dt>Total fare</dt><dd>₹{fare}</dd></div><div><dt>Changes</dt><dd>{changes}</dd></div></dl>
      {saved ? <div className="stage-stack">
        <h2>Thanks for the feedback</h2>
        <p className="muted" role="status">Saved on this browser.</p>
      </div> : <>
        <section className="stage-stack compact" aria-labelledby="rating-title">
          <h2 id="rating-title">How did the journey go? <span className="muted">(optional)</span></h2>
          <div className="choice-buttons">
            {ratings.map(value => <button className="choice-button" type="button" key={value} aria-pressed={value === rating}
              onClick={() => setRating(rating === value ? undefined : value)}>{value}</button>)}
          </div>
        </section>
        <section className="stage-stack compact" aria-labelledby="conditions-title">
          <h2 id="conditions-title">Report route conditions <span className="muted">(optional)</span></h2>
          <p className="muted">Demo reports stay on this browser. You can review them locally.</p>
          <label className="form-field"><span>Where</span>
            <select value={placeIndex} onChange={event => setPlaceIndex(Number(event.target.value))}>{places.map((place, index) => <option key={place} value={index}>{place}</option>)}</select>
          </label>
          <div className="choice-buttons">
            {(Object.entries(conditions) as [Condition, string][]).map(([condition, label]) => {
              const checked = selected.includes(condition)
              return <button key={condition} className="choice-button" type="button" aria-pressed={checked}
                onClick={() => setSelected(checked ? selected.filter(value => value !== condition) : [...selected, condition])}>{label}</button>
            })}
          </div>
        </section>
        <section className="stage-stack compact" aria-labelledby="confidence-title">
          <h2 id="confidence-title">{t('feedback.confidenceQuestion')} <span className="muted">(optional)</span></h2>
          <p className="muted">{t('feedback.confidenceNote')}</p>
          <div className="choice-buttons">
            {([1, 2, 3, 4, 5] as const).map(score => (
              <button key={score} className="choice-button" type="button" aria-pressed={confidenceScore === score}
                onClick={() => setConfidenceScore(confidenceScore === score ? undefined : score)}>
                {score} / 5
              </button>
            ))}
          </div>
        </section>
        {error && <p className="error" role="alert">{error}</p>}
        <Button onClick={submit} disabled={!rating && !selected.length && !confidenceScore}>Send feedback</Button>
      </>}
      <Button variant="outline" onClick={reports}><Flag size={18} aria-hidden /> Your reports</Button>
    </div>
    <Action><Button variant={saved ? 'primary' : 'outline'} onClick={another}>Plan another journey</Button></Action>
  </main>
}

export function Reports({ log, back, review }: {
  log: FeedbackLog; back: () => void; review: (id: string, status: ReportStatus) => boolean
}) {
  const [error, setError] = useState('')
  return <main className="stage" id="main-content">
    <Header title="Your reports" back={back} />
    <div className="stage-content stage-stack">
      <p className="muted">These demo reports are stored on this browser. Only reports you mark Verified here affect local route ranking.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!log.reports.length && <p>No reports yet. You can report route conditions at the end of a journey.</p>}
      {log.reports.slice().reverse().map(report => <article key={report.id} className="report-card">
        <div className="inline-between"><h2>{conditions[report.condition]}</h2><span className={`tag report-${report.status.toLowerCase()}`}>{reportStatus[report.status]}</span></div>
        <p>{report.place}{report.route && ` · Bus ${report.route}`}</p>
        <p className="muted">{report.journey}</p>
        {report.status === 'UNVERIFIED' && <div className="choice-buttons">
          <Button variant="outline" onClick={() => setError(review(report.id, 'VERIFIED') ? '' : 'The updated report could not be saved.')}>Verify</Button>
          <Button variant="outline" onClick={() => setError(review(report.id, 'REJECTED') ? '' : 'The updated report could not be saved.')}>Reject</Button>
        </div>}
      </article>)}
      {log.feedback.some(item => item.rating) && <section className="stage-stack compact">
        <h2>Journey ratings</h2>
        <ul className="rating-log">{log.feedback.slice().reverse().filter(item => item.rating).map(item =>
          <li key={item.id}><strong>{item.rating}</strong><span className="muted">{item.journey}</span></li>)}</ul>
      </section>}
    </div>
  </main>
}
