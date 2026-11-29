import { Copy, Download, Lock, PhoneCall, Share2, Shield, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { ActiveTrip } from './ActiveJourney'
import { corridor, formatClock } from './engine'
import { useI18n } from './i18n'
import { concernCategories, corridorAreas, getCategoryMeta } from './safety-platform/categories'
import type { ConcernCategory, PrivateIncidentNote, TrustedShareRecord } from './safety-platform/types'
import { Button, Header, itemKey } from './ui'

function randomShareToken(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function AssistPage({
  trip,
  originId,
  destinationId,
  shares,
  privateNotes,
  onSaveShares,
  onSavePrivateNotes,
}: {
  trip: ActiveTrip | null
  originId: string
  destinationId?: string
  shares: TrustedShareRecord[]
  privateNotes: PrivateIncidentNote[]
  onSaveShares: (next: TrustedShareRecord[]) => void
  onSavePrivateNotes: (next: PrivateIncidentNote[]) => void
}) {
  const { t } = useI18n()
  const [incOrigin, setIncOrigin] = useState(true)
  const [incDest, setIncDest] = useState(true)
  const [incEta, setIncEta] = useState(true)
  const [incSimPos, setIncSimPos] = useState(false)
  const [shareStatus, setShareStatus] = useState('')

  const [noteCategory, setNoteCategory] = useState<ConcernCategory>('HARASSMENT_CONCERN')
  const [noteArea, setNoteArea] = useState(corridorAreas[0].label)
  const [noteWhen, setNoteWhen] = useState(() => new Date().toISOString().slice(0, 16))
  const [noteDesc, setNoteDesc] = useState('')
  const [notePrivate, setNotePrivate] = useState('')
  const [noteConsent, setNoteConsent] = useState(false)
  const [noteStatus, setNoteStatus] = useState('')
  const [exportJson, setExportJson] = useState('')
  const [contact, setContact] = useState<'112' | '1091'>()

  const originName = corridor.origins.find(o => o.id === originId)?.name ?? originId
  const destName = corridor.destinations.find(d => d.id === destinationId)?.name ?? trip?.journey.legs.at(-1)?.to ?? 'Selected destination'

  function buildShareMessage() {
    const parts = ['Raasta trip update (demonstration):']
    if (incOrigin) parts.push(`From ${originName}.`)
    if (incDest) parts.push(`To ${destName}.`)
    if (incEta && trip) parts.push(`Estimated simulated arrival ${formatClock(trip.journey.arriveMin)}.`)
    if (incSimPos && trip) {
      const firstLeg = trip.journey.legs[0]
      parts.push(`Simulated journey currently near ${firstLeg?.from ?? originName} (no live GPS).`)
    }
    return parts.join(' ')
  }

  async function createAndShare() {
    const message = buildShareMessage()
    const token = randomShareToken()
    const record: TrustedShareRecord = {
      id: itemKey(),
      token,
      label: `${incOrigin ? originName : 'Trip'} → ${incDest ? destName : 'Destination'}`,
      includeOrigin: incOrigin,
      includeDestination: incDest,
      includeEta: incEta,
      includeSimulatedPosition: incSimPos,
      message,
      createdAt: Date.now(),
      expiresAt: Date.now() + 2 * 3_600_000,
      revoked: false,
    }
    onSaveShares([record, ...shares])
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Raasta trusted update', text: message })
        setShareStatus('Shared via device share sheet.')
        return
      } catch {
        // Fallback to copy below
      }
    }
    try {
      await navigator.clipboard?.writeText(message)
      setShareStatus('Copied message and saved expiring demo share token.')
    } catch {
      setShareStatus('Saved expiring demo share record below.')
    }
  }

  function savePrivateNote(event: React.FormEvent) {
    event.preventDefault()
    if (!noteConsent) {
      setNoteStatus('Please confirm local storage consent first.')
      return
    }
    const created: PrivateIncidentNote = {
      id: itemKey(),
      category: noteCategory,
      occurredAt: noteWhen,
      areaLabel: noteArea,
      description: noteDesc.trim(),
      privateNotes: notePrivate.trim(),
      createdAt: Date.now(),
      consentConfirmed: true,
    }
    onSavePrivateNotes([created, ...privateNotes])
    setNoteDesc('')
    setNotePrivate('')
    setNoteConsent(false)
    setNoteStatus('Saved privately to this browser only.')
  }

  return (
    <main className="stage has-bottom-nav" id="main-content">
      <Header title={t('assist.title')} />
      <div className="stage-content stage-stack">
        <section className="street-card stage-stack compact">
          <h2><Share2 size={18} aria-hidden /> {t('assist.trustedTitle')}</h2>
          <p className="muted">{t('assist.trustedDesc')}</p>
          <label className="consent-row"><input type="checkbox" checked={incOrigin} onChange={e => setIncOrigin(e.target.checked)} /><span>Include origin ({originName})</span></label>
          <label className="consent-row"><input type="checkbox" checked={incDest} onChange={e => setIncDest(e.target.checked)} /><span>Include destination ({destName})</span></label>
          <label className="consent-row"><input type="checkbox" checked={incEta} onChange={e => setIncEta(e.target.checked)} /><span>Include estimated arrival</span></label>
          {trip && <label className="consent-row"><input type="checkbox" checked={incSimPos} onChange={e => setIncSimPos(e.target.checked)} /><span>Include simulated trip point (not live GPS)</span></label>}
          <p className="muted preview-box">{buildShareMessage()}</p>
          <Button onClick={() => void createAndShare()}><Copy size={16} aria-hidden /> Share selected details</Button>
          {shareStatus && <p className="lime" role="status">{shareStatus}</p>}
          {shares.length > 0 && (
            <div className="stage-stack compact">
              <h3>Saved share records ({shares.length})</h3>
              {shares.map(item => (
                <div key={item.id} className="report-card">
                  <div className="inline-between">
                    <strong>{item.label}</strong>
                    <span className="tag">{item.revoked ? 'Revoked' : 'Active (2h)'}</span>
                  </div>
                  <p className="muted">Token prefix: {item.token.slice(0, 8)}…</p>
                  <div className="inline-actions">
                    {!item.revoked && (
                      <Button variant="outline" onClick={() => onSaveShares(shares.map(s => s.id === item.id ? { ...s, revoked: true } : s))}>
                        Revoke link
                      </Button>
                    )}
                    <Button variant="text" className="error" onClick={() => onSaveShares(shares.filter(s => s.id !== item.id))}>
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="street-card stage-stack compact">
          <h2><Lock size={18} aria-hidden /> {t('assist.privateTitle')}</h2>
          <p className="muted">{t('assist.privateDesc')}</p>
          <p className="warning">{t('assist.privateWarning')}</p>
          <form className="stage-stack compact" onSubmit={savePrivateNote}>
            <label className="form-field">
              <span>Category</span>
              <select value={noteCategory} onChange={e => setNoteCategory(e.target.value as ConcernCategory)}>
                {concernCategories.map(c => <option key={c.id} value={c.id}>{c.defaultLabel}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>General area</span>
              <select value={noteArea} onChange={e => setNoteArea(e.target.value)}>
                {corridorAreas.map(a => <option key={a.id} value={a.label}>{a.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Date & time</span>
              <input type="datetime-local" value={noteWhen} onChange={e => setNoteWhen(e.target.value)} />
            </label>
            <label className="form-field">
              <span>What happened (optional)</span>
              <textarea value={noteDesc} onChange={e => setNoteDesc(e.target.value)} placeholder="Personal record for your own reference..." />
            </label>
            <label className="form-field">
              <span>Private notes</span>
              <textarea value={notePrivate} onChange={e => setNotePrivate(e.target.value)} />
            </label>
            <label className="consent-row">
              <input type="checkbox" checked={noteConsent} onChange={e => setNoteConsent(e.target.checked)} />
              <span>Save only to this browser; never send to public reports or Raasta Insights.</span>
            </label>
            <Button type="submit">Save private record</Button>
          </form>
          {noteStatus && <p className="lime" role="status">{noteStatus}</p>}
          {privateNotes.length > 0 && (
            <div className="stage-stack compact">
              <div className="inline-between">
                <h3>Your private records ({privateNotes.length})</h3>
                <Button variant="text" className="error" onClick={() => { onSavePrivateNotes([]); setExportJson('') }}>
                  <Trash2 size={14} aria-hidden /> Delete all
                </Button>
              </div>
              {privateNotes.map(note => (
                <div key={note.id} className="report-card">
                  <div className="inline-between">
                    <strong>{getCategoryMeta(note.category).defaultLabel}</strong>
                    <span className="muted">{note.occurredAt.replace('T', ' ')}</span>
                  </div>
                  <p className="muted">{note.areaLabel}</p>
                  {note.description && <p>{note.description}</p>}
                  <Button variant="text" className="error" onClick={() => onSavePrivateNotes(privateNotes.filter(n => n.id !== note.id))}>
                    Delete record
                  </Button>
                </div>
              ))}
              <Button variant="outline" onClick={() => setExportJson(JSON.stringify(privateNotes, null, 2))}>
                <Download size={16} aria-hidden /> Export private records (JSON)
              </Button>
              {exportJson && (
                <label className="form-field">
                  <span>Exported JSON (handle securely)</span>
                  <textarea readOnly value={exportJson} onFocus={e => e.target.select()} />
                </label>
              )}
            </div>
          )}
        </section>

        <section className="street-card stage-stack compact">
          <h2><PhoneCall size={18} aria-hidden /> {t('assist.emergencyTitle')}</h2>
          <p className="muted">Raasta never dials emergency services automatically. Confirm before opening your phone dialer.</p>
          {contact ? (
            <div className="stage-stack compact">
              <a href={`tel:${contact}`} className="button button-danger">Continue to call {contact}</a>
              <Button variant="text" onClick={() => setContact(undefined)}>Cancel</Button>
            </div>
          ) : (
            <div className="inline-actions">
              <Button variant="danger" onClick={() => setContact('112')}><Shield size={16} aria-hidden /> Call 112</Button>
              <Button variant="outline" onClick={() => setContact('1091')}>Call 1091 (women’s helpline)</Button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
