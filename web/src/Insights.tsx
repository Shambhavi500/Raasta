import { ArrowLeft, Building2, CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import MapPanel from './MapPanel'
import { corridorAreas, getCategoryMeta, institutionalAssignees } from './safety-platform/categories'
import { computeImpactMetrics, transitionConcernStatus } from './safety-platform/lifecycle'
import type { ConfidenceFeedbackEntry, PublicConcernReport, ReportLifecycleStatus } from './safety-platform/types'
import { Button } from './ui'

const logo = '/brand/raasta-logo.png'

const statusLabels: Record<ReportLifecycleStatus, string> = {
  SUBMITTED: 'Submitted',
  AWAITING_REVIEW: 'Awaiting review',
  CORROBORATION_REQUESTED: 'Corroboration requested',
  MODERATED: 'Moderated',
  REJECTED: 'Rejected',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  EXPIRED: 'Expired',
}

export function InsightsDashboard({
  concerns,
  confidenceFeedback,
  configuredBackend,
  onUpdateConcerns,
  onBackToApp,
}: {
  concerns: PublicConcernReport[]
  confidenceFeedback: ConfidenceFeedbackEntry[]
  configuredBackend: boolean
  onUpdateConcerns: (next: PublicConcernReport[]) => void
  onBackToApp: () => void
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_review' | 'active' | 'resolved'>('all')
  const [assignee, setAssignee] = useState(institutionalAssignees[0])
  const [noteById, setNoteById] = useState<Record<string, string>>({})
  const [authorizedDemoRole, setAuthorizedDemoRole] = useState(true)

  const metrics = useMemo(() => computeImpactMetrics(concerns, confidenceFeedback), [concerns, confidenceFeedback])

  const filtered = concerns.filter(item => {
    if (statusFilter === 'needs_review') return item.status === 'AWAITING_REVIEW' || item.status === 'CORROBORATION_REQUESTED'
    if (statusFilter === 'active') return item.status === 'MODERATED' || item.status === 'ASSIGNED' || item.status === 'IN_PROGRESS'
    if (statusFilter === 'resolved') return item.status === 'RESOLVED'
    return true
  })

  const areaPins = useMemo(() => {
    return corridorAreas.map(area => {
      const areaActive = concerns.filter(c => c.areaId === area.id && ['MODERATED', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_REVIEW'].includes(c.status)).length
      const areaResolved = concerns.filter(c => c.areaId === area.id && c.status === 'RESOLVED').length
      return {
        point: { lat: area.lat, lon: area.lon },
        label: `${area.label}: ${areaActive} active, ${areaResolved} resolved`,
        kind: 'stop' as const,
        color: areaActive > 0 ? '#f59e0b' : '#10b981',
      }
    })
  }, [concerns])

  function act(id: string, next: ReportLifecycleStatus, role: 'moderator' | 'institution') {
    const customNote = noteById[id]?.trim()
    onUpdateConcerns(
      transitionConcernStatus(concerns, id, next, role, {
        assignedOrg: next === 'ASSIGNED' ? assignee : undefined,
        note: customNote || undefined,
        resolutionNote: next === 'RESOLVED' ? (customNote || 'Issue verified resolved in institutional workflow.') : undefined,
      }),
    )
  }

  return (
    <main className="insights-page" id="main-content">
      <header className="insights-header">
        <div className="insights-brand">
          <Button variant="outline" onClick={onBackToApp}><ArrowLeft size={16} aria-hidden /> Passenger app</Button>
          <div className="map-brand"><img src={logo} alt="" width="24" height="24" /> Raasta Insights</div>
        </div>
        <div className="insights-role">
          <span className="tag">{configuredBackend ? 'Connected Org Auth' : 'Simulated Institutional Demo'}</span>
          <label className="consent-row">
            <input type="checkbox" checked={authorizedDemoRole} onChange={e => setAuthorizedDemoRole(e.target.checked)} />
            <span>Demo Moderator & Operator Access</span>
          </label>
        </div>
      </header>

      <section className="insights-grid">
        <div className="insights-banner">
          <Building2 size={20} aria-hidden />
          <div>
            <strong>Institutional Accountability & Impact Overview</strong>
            <p className="muted">
              {metrics.isDemoMetrics
                ? 'Demonstration metrics calculated live from stored records (includes seeded fictional examples). Private incident notes are never exposed here.'
                : 'Metrics calculated live from stored public infrastructure records.'}
            </p>
          </div>
        </div>

        <section className="insights-metrics" aria-label="Impact metrics">
          <div className="metric-card"><span>Active concerns</span><strong>{metrics.activeConcerns}</strong></div>
          <div className="metric-card"><span>Reviewed concerns</span><strong>{metrics.reviewedConcerns}</strong></div>
          <div className="metric-card"><span>Verified reports resolved</span><strong>{metrics.verifiedResolved}</strong></div>
          <div className="metric-card"><span>Resolution rate</span><strong>{metrics.resolutionRatePct !== null ? `${metrics.resolutionRatePct}%` : '—'}</strong></div>
          <div className="metric-card"><span>Median time to action</span><strong>{metrics.medianTimeToActionHours !== null ? `${metrics.medianTimeToActionHours} h` : '—'}</strong></div>
          <div className="metric-card"><span>Median time to resolution</span><strong>{metrics.medianTimeToResolutionHours !== null ? `${metrics.medianTimeToResolutionHours} h` : '—'}</strong></div>
          <div className="metric-card">
            <span>Decision confidence</span>
            <strong>{metrics.avgConfidenceScore !== null ? `${metrics.avgConfidenceScore}/5 (${metrics.confidenceResponses})` : '—'}</strong>
          </div>
        </section>

        <section className="insights-columns">
          <div className="insights-map-card">
            <h2>Coarse Corridor Concern Map</h2>
            <p className="muted">Shows aggregated corridor areas only—no passenger movement or exact private locations.</p>
            <div className="insights-map-box">
              <MapPanel pins={areaPins} focusPoints={corridorAreas.map(a => ({ lat: a.lat, lon: a.lon }))} />
            </div>

            <h3>Recurring Hazard Locations</h3>
            {!metrics.recurringHazardLocations.length ? (
              <p className="muted">No recurring clusters yet.</p>
            ) : (
              <ul className="recurring-list">
                {metrics.recurringHazardLocations.map((row, idx) => (
                  <li key={idx} className="inline-between">
                    <span><strong>{row.areaLabel}</strong> · {getCategoryMeta(row.category).defaultLabel}</span>
                    <span className="muted">{row.count} reports ({row.addressedCount} addressed)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="insights-queue">
            <div className="inline-between">
              <h2><ClipboardCheck size={18} aria-hidden /> Action Management ({filtered.length})</h2>
            </div>
            <div className="choice-buttons">
              {([
                ['all', 'All'],
                ['needs_review', 'Needs review'],
                ['active', 'Active'],
                ['resolved', 'Resolved'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" className="choice-button" aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>
                  {label}
                </button>
              ))}
            </div>

            <label className="form-field">
              <span>Default assignee for assignment actions</span>
              <select value={assignee} onChange={e => setAssignee(e.target.value)}>
                {institutionalAssignees.map(org => <option key={org} value={org}>{org}</option>)}
              </select>
            </label>

            {!authorizedDemoRole && (
              <p className="warning"><ShieldAlert size={16} aria-hidden /> Enable Demo Moderator Access above (or sign in via Supabase) to manage report states.</p>
            )}

            <div className="stage-stack">
              {filtered.map(report => (
                <article key={report.id} className="report-card">
                  <div className="inline-between">
                    <strong>{getCategoryMeta(report.category).defaultLabel}</strong>
                    <span className={`tag status-tag status-${report.status.toLowerCase()}`}>{statusLabels[report.status]}</span>
                  </div>
                  <p className="muted">{report.areaLabel} · {report.corroborations} confirmations{report.assignedOrg ? ` · Assigned: ${report.assignedOrg}` : ''}</p>
                  {report.description && <p>{report.description}</p>}
                  {report.resolutionNote && <p className="lime"><CheckCircle2 size={14} aria-hidden /> {report.resolutionNote}</p>}
                  {authorizedDemoRole && report.status !== 'RESOLVED' && report.status !== 'REJECTED' && report.status !== 'EXPIRED' && (
                    <div className="stage-stack compact">
                      <input
                        type="text"
                        placeholder="Action or resolution note (optional)"
                        value={noteById[report.id] ?? ''}
                        onChange={e => setNoteById(prev => ({ ...prev, [report.id]: e.target.value }))}
                      />
                      <div className="inline-actions">
                        {(report.status === 'AWAITING_REVIEW' || report.status === 'CORROBORATION_REQUESTED') && (
                          <Button variant="outline" onClick={() => act(report.id, 'MODERATED', 'moderator')}>Approve (Moderate)</Button>
                        )}
                        {(report.status === 'MODERATED' || report.status === 'AWAITING_REVIEW') && (
                          <Button variant="outline" onClick={() => act(report.id, 'ASSIGNED', 'institution')}>Assign</Button>
                        )}
                        {(report.status === 'MODERATED' || report.status === 'ASSIGNED') && (
                          <Button variant="outline" onClick={() => act(report.id, 'IN_PROGRESS', 'institution')}>Mark in progress</Button>
                        )}
                        <Button onClick={() => act(report.id, 'RESOLVED', 'institution')}>Mark resolved</Button>
                        <Button variant="text" className="error" onClick={() => act(report.id, 'REJECTED', 'moderator')}>Reject</Button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>
      </section>
    </main>
  )
}
