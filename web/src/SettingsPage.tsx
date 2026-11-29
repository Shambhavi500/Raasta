import { Building2, Globe, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ProfileSettingsSection } from './auth/ProfileSettingsSection'
import type { UserAccount } from './auth/authTypes'
import { useI18n } from './i18n'
import { languageNames, type Language } from './i18n/translations'
import type { ProviderStatus } from './safety-platform/storageProvider'
import { Button, Header } from './ui'

export function SettingsPage({
  langCounts,
  providerStatus,
  onSync,
  onClearPrivate,
  onResetDemo,
  onOpenInsights,
  account,
  onAccountUpdated,
  onAccountDeleted,
  onSignOut,
}: {
  langCounts: { concerns: number; privateNotes: number; shares: number }
  providerStatus: ProviderStatus
  onSync: () => Promise<void>
  onClearPrivate: () => void
  onResetDemo: () => void
  onOpenInsights: () => void
  account: UserAccount | null
  onAccountUpdated: (updated: UserAccount) => void
  onAccountDeleted: () => void
  onSignOut: () => void
}) {
  const { lang, setLang, t } = useI18n()
  const [syncMsg, setSyncMsg] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  async function handleSync() {
    await onSync()
    setSyncMsg(providerStatus.configured ? 'Sync check complete.' : 'Running in offline-first Local Demo mode (no backend configured).')
  }

  return (
    <main className="stage has-bottom-nav" id="main-content">
      <Header title={t('settings.title')} />
      <div className="stage-content stage-stack">
        {account && (
          <ProfileSettingsSection
            account={account}
            onAccountUpdated={onAccountUpdated}
            onAccountDeleted={onAccountDeleted}
            onLockSession={onSignOut}
          />
        )}

        <section className="street-card stage-stack compact">
          <h2><Globe size={18} aria-hidden /> {t('settings.language')}</h2>
          <div className="choice-buttons" role="group" aria-label={t('settings.language')}>
            {(['en', 'mr', 'hi'] as Language[]).map(code => (
              <button
                key={code}
                type="button"
                className="choice-button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
              >
                {languageNames[code]}
              </button>
            ))}
          </div>
          <p className="muted">{t('settings.languageNote')}</p>
        </section>

        <section className="street-card stage-stack compact">
          <h2><ShieldCheck size={18} aria-hidden /> {t('settings.dataMode')}</h2>
          <p>
            Active mode: <strong>{providerStatus.configured ? 'Connected Supabase Provider' : 'Local Demonstration Mode (Offline-ready)'}</strong>
          </p>
          <p className="muted">
            Pending sync queue: {providerStatus.pendingSyncCount} · Stored locally: {langCounts.concerns} public concerns, {langCounts.privateNotes} private notes, {langCounts.shares} share tokens.
          </p>
          {providerStatus.lastSyncError && <p className="warning">{providerStatus.lastSyncError}</p>}
          <Button variant="outline" onClick={() => void handleSync()}><RefreshCw size={16} aria-hidden /> Check sync queue</Button>
          {syncMsg && <p className="muted" role="status">{syncMsg}</p>}
        </section>

        <section className="street-card stage-stack compact">
          <h2>Data retention & privacy</h2>
          <p className="muted">Delete private incident records and trusted-contact tokens without resetting corridor planning.</p>
          <Button variant="outline" onClick={onClearPrivate}><Trash2 size={16} aria-hidden /> Delete private notes & shares</Button>
          {!confirmReset ? (
            <Button variant="outline" className="error" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={16} aria-hidden /> {t('settings.resetDemo')}
            </Button>
          ) : (
            <div className="inline-actions">
              <Button variant="danger" onClick={() => { setConfirmReset(false); onResetDemo() }}>Confirm reset</Button>
              <Button variant="text" onClick={() => setConfirmReset(false)}>Cancel</Button>
            </div>
          )}
        </section>

        <section className="street-card stage-stack compact">
          <h2><Building2 size={18} aria-hidden /> {t('settings.insights')}</h2>
          <p className="muted">Separate institutional accountability view for campuses, employers, and civic operators.</p>
          <Button onClick={onOpenInsights}>Open Raasta Insights</Button>
        </section>
      </div>
    </main>
  )
}
