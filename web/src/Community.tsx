import { AlertTriangle, CheckCircle2, Clock, Flag, Lightbulb, MapPin, PlusCircle, ShieldAlert, ThumbsUp, Users } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from './i18n'
import { concernCategories, corridorAreas, getCategoryMeta } from './safety-platform/categories'
import { corroborateConcern, submitConcernReport } from './safety-platform/lifecycle'
import type { ConcernCategory, PublicConcernReport, ReportLifecycleStatus } from './safety-platform/types'
import { Action, Button, Header, itemKey } from './ui'

const statusLabels: Record<ReportLifecycleStatus, string> = {
  SUBMITTED: 'Submitted',
  AWAITING_REVIEW: 'Awaiting review',
  CORROBORATION_REQUESTED: 'Corroboration requested',
  MODERATED: 'Moderated (active)',
  REJECTED: 'Rejected',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  EXPIRED: 'Expired',
}

function categoryIcon(category: ConcernCategory) {
  switch (category) {
    case 'POOR_LIGHTING':
    case 'BROKEN_STREETLIGHT':
      return <Lightbulb size={18} aria-hidden />
    case 'HARASSMENT_CONCERN':
    case 'ISOLATED_WAIT_AREA':
      return <ShieldAlert size={18} aria-hidden />
    default:
      return <AlertTriangle size={18} aria-hidden />
  }
}

function formatDate(ts: number) {
  return new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric' }).format(new Date(ts))
}

export function Community({
  concerns,
  onUpdate,
  onReport,
  onOpenInsights,
}: {
  concerns: PublicConcernReport[]
  onUpdate: (next: PublicConcernReport[]) => void
  onReport: () => void
  onOpenInsights: () => void
}) {
  const { t } = useI18n()
  const [filter, setFilter] = useState<'all' | 'active' | 'pending' | 'resolved'>('all')
  const [areaFilter, setAreaFilter] = useState<string>('all')

  const visible = concerns.filter(item => {
    if (areaFilter !== 'all' && item.areaId !== areaFilter) return false
    if (filter === 'active') return item.status === 'MODERATED' || item.status === 'ASSIGNED' || item.status === 'IN_PROGRESS'
    if (filter === 'pending') return item.status === 'AWAITING_REVIEW' || item.status === 'CORROBORATION_REQUESTED'
    if (filter === 'resolved') return item.status === 'RESOLVED'
    return true
  })

  return (
    <main className="stage has-bottom-nav" id="main-content">
      <Header title={t('community.title')} />
      <div className="stage-content stage-stack">
        <p className="muted">{t('community.subtitle')}</p>
        <Button onClick={onReport}><PlusCircle size={18} aria-hidden /> {t('community.reportCta')}</Button>

        <div className="choice-buttons" role="group" aria-label="Filter concerns">
          {([
            ['all', 'All'],
            ['active', 'Active'],
            ['pending', 'Awaiting review'],
            ['resolved', 'Resolved'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="choice-button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="form-field">
          <span>Corridor area</span>
          <select value={areaFilter} onChange={event => setAreaFilter(event.target.value)}>
            <option value="all">All supported areas</option>
            {corridorAreas.map(area => (
              <option key={area.id} value={area.id}>{area.label}</option>
            ))}
          </select>
        </label>

        {!visible.length && <p className="muted">{t('community.noReports')}</p>}

        <div className="stage-stack">
          {visible.map(report => {
            const meta = getCategoryMeta(report.category)
            const canCorroborate = !report.corroboratedBySession && report.status !== 'REJECTED' && report.status !== 'EXPIRED'
            return (
              <article key={report.id} className="report-card">
                <div className="inline-between">
                  <strong className="inline-icon-title">
                    {categoryIcon(report.category)}
                    {t(meta.labelKey as Parameters<typeof t>[0])}
                  </strong>
                  <span className={`tag status-tag status-${report.status.toLowerCase()}`}>
                    {statusLabels[report.status]}
                  </span>
                </div>
                <p className="muted">
                  <MapPin size={14} aria-hidden /> {meta.sensitive ? `${report.areaLabel} (coarse area)` : report.placeName}
                  {report.busRoute && ` · Bus ${report.busRoute}`}
                </p>
                {report.description && <p>{report.description}</p>}
                {report.resolutionNote && (
                  <p className="lime"><CheckCircle2 size={14} aria-hidden /> {report.resolutionNote}</p>
                )}
                <div className="inline-between muted report-meta-row">
                  <span><Users size={14} aria-hidden /> {report.corroborations} confirmations</span>
                  <span><Clock size={14} aria-hidden /> Expires {formatDate(report.expiresAt)}</span>
                </div>
                {report.isSeedDemo && <p className="muted demo-note-tiny">Fictional demonstration record</p>}
                <div className="inline-actions">
                  <Button
                    variant="outline"
                    disabled={!canCorroborate}
                    onClick={() => onUpdate(corroborateConcern(concerns, report.id))}
                  >
                    <ThumbsUp size={15} aria-hidden />
                    {report.corroboratedBySession ? t('community.corroborated') : t('community.corroborate')}
                  </Button>
                </div>
                <details className="why-route">
                  <summary>Status history ({report.history.length})</summary>
                  <ul className="history-list">
                    {report.history.map((entry, idx) => (
                      <li key={idx} className="muted">
                        <strong>{statusLabels[entry.status]}</strong> · {entry.actorRole} · {formatDate(entry.at)}
                        {entry.note && ` — ${entry.note}`}
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            )
          })}
        </div>

        <Button variant="outline" onClick={onOpenInsights}>
          <Flag size={17} aria-hidden /> {t('community.insightsLink')}
        </Button>
      </div>
    </main>
  )
}

export function ReportConcernPage({
  concerns,
  onlineMode,
  onSubmitted,
  back,
}: {
  concerns: PublicConcernReport[]
  onlineMode: boolean
  onSubmitted: (next: PublicConcernReport[], created: PublicConcernReport) => void
  back: () => void
}) {
  const { t } = useI18n()
  const [category, setCategory] = useState<ConcernCategory>('POOR_LIGHTING')
  const [areaId, setAreaId] = useState<string>(corridorAreas[1].id)
  const [busRoute, setBusRoute] = useState('')
  const [description, setDescription] = useState('')
  const [consent, setConsent] = useState(false)
  const [submitted, setSubmitted] = useState<PublicConcernReport>()
  const [error, setError] = useState('')

  const selectedMeta = getCategoryMeta(category)
  const selectedArea = corridorAreas.find(item => item.id === areaId) ?? corridorAreas[0]

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!consent) {
      setError('Please confirm the privacy & consent notice before submitting.')
      return
    }
    const { reports, created } = submitConcernReport(
      concerns,
      {
        category,
        areaId,
        placeName: selectedMeta.sensitive ? selectedArea.label : selectedArea.placeNames[0],
        busRoute: busRoute || undefined,
        description,
        syncState: onlineMode ? 'pending_sync' : 'local',
      },
      itemKey,
    )
    setSubmitted(created)
    onSubmitted(reports, created)
  }

  if (submitted) {
    return (
      <main className="stage has-bottom-nav" id="main-content">
        <Header title={t('report.title')} back={back} />
        <div className="stage-content stage-stack">
          <div className="arrival-heading">
            <CheckCircle2 size={36} aria-hidden />
            <div>
              <h2>Concern submitted</h2>
              <p className="muted">Status: {statusLabels[submitted.status]} · Expires {formatDate(submitted.expiresAt)}</p>
            </div>
          </div>
          {submitted.duplicateOfId && (
            <p className="warning">
              Matched an existing active concern in {submitted.areaLabel} and added your confirmation.
            </p>
          )}
          <p className="muted">
            Reports affect route ranking only after moderation review and automatically expire after {selectedMeta.expiryDays} days unless resolved earlier.
          </p>
          <Button onClick={back}>View in Community</Button>
        </div>
      </main>
    )
  }

  return (
    <main className="stage has-bottom-nav" id="main-content">
      <Header title={t('report.title')} back={back} />
      <form className="stage-content stage-stack" onSubmit={handleSubmit}>
        <section className="stage-stack compact">
          <h2>{t('report.step1')}</h2>
          <div className="choice-buttons">
            {concernCategories.map(item => (
              <button
                key={item.id}
                type="button"
                className="choice-button"
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                {categoryIcon(item.id)} {t(item.labelKey as Parameters<typeof t>[0])}
              </button>
            ))}
          </div>
        </section>

        <section className="stage-stack compact">
          <h2>{t('report.step2')}</h2>
          <label className="form-field">
            <span>Corridor area (coarse location)</span>
            <select value={areaId} onChange={event => setAreaId(event.target.value)}>
              {corridorAreas.map(area => (
                <option key={area.id} value={area.id}>{area.label}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Bus route if relevant (optional)</span>
            <select value={busRoute} onChange={event => setBusRoute(event.target.value)}>
              <option value="">Not specific to a bus</option>
              <option value="234">Bus 234</option>
              <option value="235">Bus 235</option>
              <option value="METRO SHUTTLE 20">Metro Shuttle 20</option>
            </select>
          </label>
        </section>

        <section className="stage-stack compact">
          <h2>{t('report.step3')}</h2>
          <label className="form-field">
            <span>Short note (avoid personal names or phone numbers)</span>
            <textarea
              maxLength={400}
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="Example: Streetlight out near bus shelter..."
            />
          </label>
        </section>

        <section className="street-card stage-stack compact">
          <h2>{t('report.step4')}</h2>
          <p className="muted">{t('report.privacyNotice')}</p>
          {selectedMeta.sensitive && (
            <p className="warning">
              Sensitive concerns always display coarse area only ({selectedArea.label}) and never reveal exact coordinates.
            </p>
          )}
          <label className="consent-row">
            <input type="checkbox" checked={consent} onChange={event => { setConsent(event.target.checked); setError('') }} />
            <span>{t('report.consentLabel')}</span>
          </label>
        </section>

        {error && <p className="error" role="alert">{error}</p>}
        <Action><Button type="submit">{t('report.submit')}</Button></Action>
      </form>
    </main>
  )
}
