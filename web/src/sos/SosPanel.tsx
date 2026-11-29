import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  LocateFixed,
  MessageSquare,
  Navigation,
  PhoneCall,
  RefreshCw,
  Share2,
  Shield,
  ShieldAlert,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { UserAccount } from '../auth/authTypes'
import { loadSafetyBundle, type EmergencyFacility } from '../safety-intelligence/service'
import { Button, distanceLabel, itemKey } from '../ui'
import {
  buildDistressMessage,
  buildEmergencyContacts,
  buildSmsHref,
  buildWhatsAppHref,
  evaluateEmergencyReadiness,
  formatPhoneDisplay,
  formatTimestamp,
  requestRealLocation,
} from './sosService'
import type {
  EmergencyContactCardData,
  LocationPermissionStatus,
  SosSessionState,
} from './sosTypes'

export interface SosPanelProps {
  account: UserAccount | null
  compact?: boolean
  online?: boolean
  defaultSimulationMode?: boolean
  onOpenProfileSettings?: () => void
}

interface TimelineEntry {
  id: string
  at: number
  label: string
  detail?: string
  simulated: boolean
}

type PendingLiveAction =
  | { kind: 'CALL'; label: string; href: string; targetLabel: string }
  | { kind: 'SMS'; label: string; href: string; targetLabel: string }
  | { kind: 'WHATSAPP'; label: string; href: string; targetLabel: string }

function locationStatusLabel(status: LocationPermissionStatus): string {
  switch (status) {
    case 'GRANTED':
      return 'Live GPS granted'
    case 'DENIED':
      return 'Permission denied'
    case 'UNAVAILABLE':
      return 'GPS unavailable'
    default:
      return 'Not yet requested'
  }
}

export function SosPanel({
  account,
  compact = false,
  online: onlineProp,
  defaultSimulationMode = true,
  onOpenProfileSettings,
}: SosPanelProps) {
  const [facilities, setFacilities] = useState<EmergencyFacility[]>([])
  const [bundleLoaded, setBundleLoaded] = useState(false)
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )
  const online = onlineProp ?? browserOnline

  const [session, setSession] = useState<SosSessionState>(() => ({
    status: 'IDLE',
    startedAt: null,
    lastLocation: null,
    locationStatus: 'UNKNOWN',
    simulationMode: defaultSimulationMode,
    updateCount: 0,
    nearestPolice: null,
    nearestHospital: null,
  }))

  const [locating, setLocating] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState('')
  const [pendingAction, setPendingAction] = useState<PendingLiveAction | null>(null)
  const [timeline, setTimeline] = useState<TimelineEntry[]>([])

  useEffect(() => {
    let cancelled = false
    loadSafetyBundle()
      .then(bundle => {
        if (!cancelled) {
          setFacilities(bundle.facilities)
          setBundleLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFacilities([])
          setBundleLoaded(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (onlineProp !== undefined || typeof window === 'undefined') return
    const handleOnline = () => setBrowserOnline(true)
    const handleOffline = () => setBrowserOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [onlineProp])

  const { cards, nearestPolice, nearestHospital } = useMemo(() => {
    const coords = session.lastLocation
      ? { lat: session.lastLocation.lat, lon: session.lastLocation.lon }
      : null
    return buildEmergencyContacts(account, facilities, coords)
  }, [account, facilities, session.lastLocation])

  const readiness = useMemo(
    () => evaluateEmergencyReadiness(account, session.locationStatus, online, facilities),
    [account, session.locationStatus, online, facilities],
  )

  const distressMessage = useMemo(
    () => buildDistressMessage(account, session.lastLocation, session.locationStatus),
    [account, session.lastLocation, session.locationStatus],
  )

  const primaryTrusted = useMemo(() => {
    if (!account || account.emergencyConsent === false) return null
    return account.trustedContacts.find(c => c.mobileNumber.trim().length > 0) ?? null
  }, [account])

  const primaryTrustedDial = primaryTrusted
    ? formatPhoneDisplay(primaryTrusted.countryCode, primaryTrusted.mobileNumber)
    : ''

  function appendTimeline(label: string, detail?: string, simulated = session.simulationMode) {
    const now = Date.now()
    setTimeline(prev => [{ id: itemKey(), at: now, label, detail, simulated }, ...prev].slice(0, 12))
    setSession(prev => ({ ...prev, lastConfirmedAction: label, lastActionAt: now }))
  }

  async function captureGpsForSession(
    nextStatus?: 'ACTIVE' | 'SILENT_ACTIVE',
    actionName?: string,
  ) {
    setLocating(true)
    setCopyFeedback('')
    setPendingAction(null)
    const result = await requestRealLocation()
    const now = Date.now()

    setSession(prev => {
      const nextLoc = result.ok ? result.location : prev.lastLocation
      const nextPerm: LocationPermissionStatus = result.ok ? 'GRANTED' : result.permission
      const coords = nextLoc ? { lat: nextLoc.lat, lon: nextLoc.lon } : null
      const resolved = buildEmergencyContacts(account, facilities, coords)
      return {
        ...prev,
        status: nextStatus ?? prev.status,
        startedAt: nextStatus && prev.startedAt === null ? now : prev.startedAt,
        lastLocation: result.ok ? result.location : null,
        locationStatus: nextPerm,
        locationError: result.ok ? undefined : result.error,
        nearestPolice: resolved.nearestPolice,
        nearestHospital: resolved.nearestHospital,
        updateCount:
          nextStatus === undefined && (prev.status === 'ACTIVE' || prev.status === 'SILENT_ACTIVE')
            ? prev.updateCount + 1
            : prev.updateCount,
      }
    })

    if (actionName) {
      const gpsDetail = result.ok
        ? `Real GPS captured (±${result.location.accuracyM ?? '?'} m)`
        : `${result.error}`
      appendTimeline(actionName, gpsDetail, session.simulationMode)
    }
    setLocating(false)
  }

  async function handleCheckGpsOnly() {
    await captureGpsForSession(undefined, 'Readiness GPS check')
  }

  async function handleActivateSos() {
    await captureGpsForSession('ACTIVE', 'Activated SOS emergency workflow')
  }

  async function handleActivateSilentSos() {
    await captureGpsForSession('SILENT_ACTIVE', 'Activated Silent SOS (no-speech mode)')
  }

  async function handleSendUpdatedLocation() {
    await captureGpsForSession(undefined, 'Updated real GPS location in active SOS')
  }

  function handleCancelSos() {
    setPendingAction(null)
    setSession(prev => ({ ...prev, status: 'CANCELLED' }))
    appendTimeline('Cancelled SOS session', 'Emergency escalation dismissed by user', session.simulationMode)
  }

  function handleMarkSafe() {
    setPendingAction(null)
    setSession(prev => ({ ...prev, status: 'MARKED_SAFE' }))
    appendTimeline('Marked myself safe', 'Session closed with safe status', session.simulationMode)
  }

  function handleResetToIdle() {
    setPendingAction(null)
    setCopyFeedback('')
    setSession(prev => ({
      ...prev,
      status: 'IDLE',
      startedAt: null,
      updateCount: 0,
      lastConfirmedAction: undefined,
      lastActionAt: undefined,
    }))
  }

  function handleTriggerCommunication(
    kind: PendingLiveAction['kind'],
    targetLabel: string,
    phoneNumber: string,
    body?: string,
  ) {
    const cleanPhone = phoneNumber.replace(/[^\d+]/g, '')
    if (kind === 'CALL') {
      const href = `tel:${cleanPhone}`
      if (session.simulationMode) {
        appendTimeline(
          `[Simulated] Dial ${targetLabel}`,
          `Simulation Mode — no real call placed (${href})`,
          true,
        )
        return
      }
      setPendingAction({
        kind: 'CALL',
        label: `Continue to call ${phoneNumber} (Opens your phone dialer)`,
        href,
        targetLabel,
      })
      return
    }

    if (kind === 'SMS') {
      const href = buildSmsHref(phoneNumber, body ?? distressMessage)
      if (session.simulationMode) {
        appendTimeline(
          `[Simulated] Prefill SMS to ${targetLabel}`,
          'Simulation Mode — SMS app not opened; distress message ready in preview below',
          true,
        )
        return
      }
      setPendingAction({
        kind: 'SMS',
        label: `Continue to SMS ${targetLabel} (Opens SMS app — send manually)`,
        href,
        targetLabel,
      })
      return
    }

    const href = buildWhatsAppHref(phoneNumber, body ?? distressMessage)
    if (session.simulationMode) {
      appendTimeline(
        `[Simulated] Prefill WhatsApp to ${targetLabel}`,
        'Simulation Mode — WhatsApp not opened; distress message ready in preview below',
        true,
      )
      return
    }
    setPendingAction({
      kind: 'WHATSAPP',
      label: `Continue to WhatsApp ${targetLabel} (Opens WhatsApp — send manually)`,
      href,
      targetLabel,
    })
  }

  async function handleNativeShare() {
    if (session.simulationMode) {
      appendTimeline(
        '[Simulated] Native device share sheet',
        'Simulation Mode — distress message previewed locally without external share',
        true,
      )
      setCopyFeedback('Simulation Mode: distress message logged in timeline.')
      return
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Raasta SOS Distress Alert',
          text: distressMessage,
        })
        appendTimeline('Opened native share sheet', 'User completed or closed share dialog', false)
        setCopyFeedback('Shared via device share sheet.')
        return
      } catch {
        // Fall through to copy fallback
      }
    }
    await handleCopyDistress()
  }

  async function handleCopyDistress() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(distressMessage)
        setCopyFeedback('Distress message copied to clipboard.')
        appendTimeline('Copied distress message', 'Ready to paste into any app', session.simulationMode)
      } else {
        setCopyFeedback('Clipboard unavailable; select and copy the distress message box below.')
      }
    } catch {
      setCopyFeedback('Could not access clipboard; select and copy the distress message box below.')
    }
  }

  const isSessionActive = session.status === 'ACTIVE' || session.status === 'SILENT_ACTIVE'

  const readinessContent = (
    <div className="stage-stack compact">
      <div className="inline-between">
        <strong>Emergency Readiness</strong>
        <span className={`tag ${readiness.overallReady ? 'report-verified' : 'report-unverified'}`}>
          {readiness.overallReady ? 'Ready' : 'Needs attention'}
        </span>
      </div>

      <div className="report-card">
        <div className="inline-between">
          <span className="muted">Registered user</span>
          <strong>{account?.fullName?.trim() || 'Unregistered Raasta user'}</strong>
        </div>
        <div className="inline-between">
          <span className="muted">Registered contact</span>
          <span>{account ? formatPhoneDisplay(account.countryCode, account.mobileNumber) || 'Not registered' : 'Not registered'}</span>
        </div>
        <div className="inline-between">
          <span className="muted">Trusted family contact</span>
          <span>
            {primaryTrusted
              ? `${primaryTrusted.name} (${primaryTrusted.relationship}) · ${primaryTrustedDial}`
              : 'None registered'}
          </span>
        </div>
        <div className="inline-between">
          <span className="muted">Real GPS status</span>
          <span className={session.locationStatus === 'GRANTED' ? 'lime' : 'warning'}>
            {locationStatusLabel(session.locationStatus)}
          </span>
        </div>
        <div className="inline-between">
          <span className="muted">Network</span>
          <span className="inline-icon-title">
            {online ? <Wifi size={14} aria-hidden /> : <WifiOff size={14} aria-hidden />}
            {online ? 'Online' : 'Offline (112/1091/108 & SMS still work)'}
          </span>
        </div>
        <div className="inline-between">
          <span className="muted">Nearest police (OSM)</span>
          <span>
            {nearestPolice
              ? `${nearestPolice.name} (${distanceLabel(nearestPolice.distanceM)})`
              : bundleLoaded ? 'None in snapshot' : 'Loading…'}
          </span>
        </div>
        <div className="inline-between">
          <span className="muted">Nearest hospital (OSM)</span>
          <span>
            {nearestHospital
              ? `${nearestHospital.name} (${distanceLabel(nearestHospital.distanceM)})`
              : bundleLoaded ? 'None in snapshot' : 'Loading…'}
          </span>
        </div>
        {!session.lastLocation && (nearestPolice || nearestHospital) && (
          <p className="muted" style={{ fontSize: '.78rem' }}>
            Distance from Pune corridor center (live GPS unavailable).
          </p>
        )}
      </div>

      <div className="inline-actions">
        <Button variant="outline" onClick={() => void handleCheckGpsOnly()} disabled={locating}>
          <LocateFixed size={16} aria-hidden />
          {locating ? 'Checking GPS…' : 'Check real GPS'}
        </Button>
        {onOpenProfileSettings && !primaryTrusted && (
          <Button variant="outline" onClick={onOpenProfileSettings}>
            Add trusted contact
          </Button>
        )}
      </div>

      {readiness.warnings.length > 0 && (
        <div
          className="report-card"
          style={{ borderColor: 'var(--amber)' }}
          role="status"
        >
          <strong className="warning inline-icon-title">
            <AlertTriangle size={16} aria-hidden /> Readiness notices
          </strong>
          <ul className="history-list">
            {readiness.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )

  return (
    <div className="stage-stack compact">
      {/* Simulation Mode Switch & Clear Safety Banner */}
      <section className="street-card stage-stack compact" aria-label="SOS operating mode">
        <label className="preference-switch" style={{ minHeight: 48, paddingBlock: 2 }}>
          <span>
            <strong>
              {session.simulationMode
                ? 'Demo Simulation Mode (no real calls/SMS sent)'
                : 'Live Device Actions'}
            </strong>
            <span className="muted">
              {session.simulationMode
                ? 'Safe for demos & testing: logs actions locally without opening phone dialer, SMS, or WhatsApp.'
                : 'Explicit confirmation required before opening your phone dialer, SMS app, or WhatsApp.'}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Toggle Demo Simulation Mode"
            checked={session.simulationMode}
            onChange={e => {
              const nextSim = e.target.checked
              setPendingAction(null)
              setSession(prev => ({ ...prev, simulationMode: nextSim }))
              appendTimeline(
                nextSim ? 'Switched to Demo Simulation Mode' : 'Switched to Live Device Actions',
                nextSim ? 'No real calls or messages will be triggered' : 'Device dialer/SMS confirmations enabled',
                nextSim,
              )
            }}
          />
        </label>

        {session.simulationMode ? (
          <div className="demo-banner" style={{ marginBlock: 0 }} role="note">
            <AlertTriangle size={20} aria-hidden />
            <div>
              <strong>Simulation Mode — no real call or message sent.</strong>{' '}
              Activating SOS or Silent SOS safely captures real GPS (with permission) and logs simulated actions to the timeline and preview.
            </div>
          </div>
        ) : (
          <div className="si-disclaimer" style={{ marginInline: 0 }} role="note">
            <Shield size={18} aria-hidden />
            <div>
              <strong>Live Device Actions enabled.</strong> Raasta never calls 112 or sends SMS automatically; every dialer, SMS, or WhatsApp handoff requires your confirmation and manual send.
            </div>
          </div>
        )}
      </section>

      {/* Personalized Emergency Dashboard & Readiness Check */}
      {compact ? (
        <details className="street-card">
          <summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 40, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>Emergency Readiness & Profile</span>
            <span className={`tag ${readiness.overallReady ? 'report-verified' : 'report-unverified'}`}>
              {readiness.overallReady ? 'Ready' : `${readiness.warnings.length} notice${readiness.warnings.length === 1 ? '' : 's'}`}
            </span>
          </summary>
          <div style={{ marginTop: 10 }}>{readinessContent}</div>
        </details>
      ) : (
        <section className="street-card stage-stack compact" aria-label="Personalized emergency dashboard">
          {readinessContent}
        </section>
      )}

      {/* Active SOS Session Bar */}
      {isSessionActive && (
        <section
          className="street-card stage-stack compact"
          style={{
            borderColor: session.status === 'ACTIVE' ? 'var(--danger)' : 'var(--amber)',
            background: 'var(--high)',
          }}
          aria-live="polite"
        >
          <div className="inline-between">
            <strong className="inline-icon-title" style={{ color: session.status === 'ACTIVE' ? 'var(--error)' : 'var(--amber)' }}>
              {session.status === 'ACTIVE' ? <ShieldAlert size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
              {session.status === 'ACTIVE'
                ? 'Active SOS Session'
                : 'Silent SOS Active — No speech needed'}
            </strong>
            <span className="tag" style={{ color: session.simulationMode ? 'var(--amber)' : 'var(--error)' }}>
              {session.simulationMode ? 'Simulation' : 'Live'}
            </span>
          </div>

          <div className="report-card" style={{ background: 'var(--background)' }}>
            {session.lastLocation ? (
              <>
                <div className="inline-between">
                  <span className="muted">Captured real GPS</span>
                  <a href={session.lastLocation.mapsUrl} target="_blank" rel="noopener noreferrer">
                    {session.lastLocation.lat.toFixed(5)}, {session.lastLocation.lon.toFixed(5)} <ExternalLink size={12} aria-hidden />
                  </a>
                </div>
                <div className="inline-between">
                  <span className="muted">Accuracy</span>
                  <span>
                    {session.lastLocation.accuracyM !== null ? `±${session.lastLocation.accuracyM} m` : 'Unavailable'}
                  </span>
                </div>
                <div className="inline-between">
                  <span className="muted">Captured at</span>
                  <span>{formatTimestamp(session.lastLocation.capturedAt)}</span>
                </div>
              </>
            ) : (
              <p className="warning">
                <strong>GPS unavailable:</strong> {session.locationError || 'Location permission denied or unavailable. No coordinates fabricated.'}
              </p>
            )}
            <div className="inline-between">
              <span className="muted">Trusted contact</span>
              <span>{primaryTrusted ? `${primaryTrusted.name} (${primaryTrustedDial})` : 'Not registered'}</span>
            </div>
            {session.lastConfirmedAction && (
              <div className="inline-between">
                <span className="muted">Last action</span>
                <span>{session.lastConfirmedAction}</span>
              </div>
            )}
          </div>

          <div className="inline-actions">
            <Button
              variant="primary"
              style={{ minHeight: 48 }}
              onClick={() => void handleSendUpdatedLocation()}
              disabled={locating}
            >
              <RefreshCw size={16} aria-hidden />
              {locating ? 'Updating GPS…' : `Send Updated Location${session.updateCount > 0 ? ` (${session.updateCount})` : ''}`}
            </Button>
          </div>
          <div className="inline-actions">
            <Button
              variant="outline"
              style={{ minHeight: 48, borderColor: 'var(--success)', color: 'var(--success)' }}
              onClick={handleMarkSafe}
            >
              <CheckCircle2 size={16} aria-hidden /> Mark Myself Safe
            </Button>
            <Button variant="text" className="error" style={{ minHeight: 48 }} onClick={handleCancelSos}>
              Cancel SOS
            </Button>
          </div>
        </section>
      )}

      {/* Calm Closure Banner when Cancelled or Marked Safe */}
      {(session.status === 'CANCELLED' || session.status === 'MARKED_SAFE') && (
        <section
          className="street-card stage-stack compact"
          style={{ borderColor: session.status === 'MARKED_SAFE' ? 'var(--success)' : 'var(--outline)' }}
          role="status"
        >
          <div className="inline-between">
            <strong className={session.status === 'MARKED_SAFE' ? 'inline-icon-title' : ''} style={session.status === 'MARKED_SAFE' ? { color: 'var(--success)' } : undefined}>
              <CheckCircle2 size={18} aria-hidden />
              {session.status === 'MARKED_SAFE' ? 'You marked yourself safe' : 'SOS session cancelled'}
            </strong>
            <Button variant="text" onClick={handleResetToIdle}>Dismiss</Button>
          </div>
          <p className="muted">
            {session.status === 'MARKED_SAFE'
              ? 'If you already sent an SMS or WhatsApp alert, consider letting your trusted contact know you are safe.'
              : 'No further emergency prompts are active.'}
          </p>
        </section>
      )}

      {/* Primary SOS Controls */}
      <section className="street-card stage-stack compact" aria-label="Primary SOS controls">
        <h2><ShieldAlert size={18} aria-hidden /> Emergency SOS Controls</h2>
        <p className="muted">
          Captures your real device GPS (never your simulated trip position) and prepares verified helpline and trusted-contact actions.
        </p>

        <div className="stage-stack compact">
          <Button
            variant="danger"
            style={{ minHeight: 54, fontSize: '1.05rem', width: '100%' }}
            onClick={() => void handleActivateSos()}
            disabled={locating}
          >
            <ShieldAlert size={20} aria-hidden />
            {locating ? 'Capturing GPS…' : 'Activate SOS'}
          </Button>

          <Button
            variant="outline"
            style={{
              minHeight: 54,
              width: '100%',
              borderColor: 'var(--amber)',
              color: 'var(--amber)',
              background: 'var(--high)',
              fontSize: '1rem',
            }}
            onClick={() => void handleActivateSilentSos()}
            disabled={locating}
          >
            <VolumeX size={20} aria-hidden />
            Silent SOS — I cannot speak
          </Button>
        </div>

        <p className="muted" style={{ fontSize: '.8125rem' }}>
          Silent SOS requires <strong>no microphone, voice input, or speaking</strong>. It prepares a written distress alert with your real GPS (when permitted) for SMS, WhatsApp, or copying.
        </p>
      </section>

      {/* Pending Live Action Confirmation Gate */}
      {pendingAction && !session.simulationMode && (
        <section
          className="street-card stage-stack compact"
          style={{ borderColor: 'var(--danger)', background: 'var(--high)' }}
          role="alertdialog"
          aria-label="Confirm live emergency action"
        >
          <strong>Confirm before leaving Raasta</strong>
          <p className="muted">
            Target: <strong>{pendingAction.targetLabel}</strong>. Raasta never dials or sends messages silently in the background.
          </p>
          <div className="inline-actions">
            <a
              href={pendingAction.href}
              target={pendingAction.kind === 'WHATSAPP' ? '_blank' : undefined}
              rel={pendingAction.kind === 'WHATSAPP' ? 'noopener noreferrer' : undefined}
              className="button button-danger"
              style={{ minHeight: 48 }}
              onClick={() => {
                appendTimeline(`Confirmed: ${pendingAction.label}`, undefined, false)
                setPendingAction(null)
              }}
            >
              {pendingAction.label}
            </a>
            <Button variant="text" style={{ minHeight: 48 }} onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {/* Silent SOS / Distress Message & Communication Channels */}
      {(isSessionActive || !compact) && (
        <section className="street-card stage-stack compact" aria-label="Distress message and silent channels">
          <div className="inline-between">
            <h3>Silent Distress Message</h3>
            <span className="tag" style={{ color: session.lastLocation ? 'var(--lime)' : 'var(--amber)' }}>
              {session.lastLocation ? 'Includes real GPS' : 'No GPS coordinates'}
            </span>
          </div>

          {session.locationStatus === 'DENIED' || session.locationStatus === 'UNAVAILABLE' ? (
            <p className="warning" role="status">
              Location unavailable ({session.locationStatus.toLowerCase()}). The message below omits coordinates honestly and never invents a position.
            </p>
          ) : null}

          <pre
            className="preview-box"
            style={{
              margin: 0,
              whiteSpace: 'pre-wrap',
              fontFamily: 'inherit',
              fontSize: '.84rem',
              lineHeight: 1.45,
            }}
          >
            {distressMessage}
          </pre>

          <div className="inline-actions">
            <Button
              variant="primary"
              style={{ minHeight: 48 }}
              disabled={!primaryTrustedDial}
              onClick={() =>
                handleTriggerCommunication(
                  'SMS',
                  primaryTrusted ? `${primaryTrusted.name} (${primaryTrustedDial})` : 'Trusted contact',
                  primaryTrustedDial,
                  distressMessage,
                )
              }
            >
              <MessageSquare size={16} aria-hidden />
              {session.simulationMode
                ? 'Simulate SMS to Trusted Contact'
                : 'SMS Trusted Contact (Opens SMS app — send manually)'}
            </Button>

            <Button
              variant="outline"
              style={{ minHeight: 48 }}
              disabled={!primaryTrustedDial}
              onClick={() =>
                handleTriggerCommunication(
                  'WHATSAPP',
                  primaryTrusted ? `${primaryTrusted.name} (${primaryTrustedDial})` : 'Trusted contact',
                  primaryTrustedDial,
                  distressMessage,
                )
              }
            >
              <Share2 size={16} aria-hidden />
              {session.simulationMode
                ? 'Simulate WhatsApp Alert'
                : 'WhatsApp Trusted Contact (Opens WhatsApp — send manually)'}
            </Button>
          </div>

          {!primaryTrustedDial && (
            <p className="muted" style={{ fontSize: '.8125rem' }}>
              Register a trusted contact with emergency consent to enable prefilled SMS and WhatsApp recipient links. You can still share or copy the message below.
            </p>
          )}

          <div className="inline-actions">
            <Button variant="outline" style={{ minHeight: 48 }} onClick={() => void handleNativeShare()}>
              <Share2 size={16} aria-hidden /> Share via Device Sheet
            </Button>
            <Button variant="outline" style={{ minHeight: 48 }} onClick={() => void handleCopyDistress()}>
              <Copy size={16} aria-hidden /> Copy Distress Message
            </Button>
            <Button
              variant="danger"
              style={{ minHeight: 48 }}
              onClick={() => handleTriggerCommunication('CALL', 'National Emergency 112', '112')}
            >
              <PhoneCall size={16} aria-hidden />
              {session.simulationMode ? 'Simulate Call 112' : 'Call 112 (Opens dialer)'}
            </Button>
            <Button
              variant="outline"
              style={{ minHeight: 48 }}
              onClick={() => handleTriggerCommunication('CALL', "Women's Helpline 1091", '1091')}
            >
              <PhoneCall size={16} aria-hidden />
              {session.simulationMode ? 'Simulate Call 1091' : 'Call 1091 (Opens dialer)'}
            </Button>
          </div>

          {copyFeedback && <p className="lime" role="status">{copyFeedback}</p>}
        </section>
      )}

      {/* Emergency Contact Cards */}
      <section className="street-card stage-stack compact" aria-label="Emergency contact cards">
        <div className="inline-between">
          <h3>Emergency Contacts & Nearby Support</h3>
          <span className="muted" style={{ fontSize: '.78rem' }}>{cards.length} available</span>
        </div>
        <div className="stage-stack compact">
          {cards.map((card: EmergencyContactCardData) => {
            const isFacility = card.category === 'POLICE_STATION' || card.category === 'HOSPITAL'
            return (
              <article key={card.id} className="report-card">
                <div className="inline-between">
                  <strong>{card.name}</strong>
                  <span
                    className={`tag ${card.phoneVerified ? 'report-verified' : 'report-unverified'}`}
                  >
                    {card.categoryLabel}
                  </span>
                </div>

                {card.relationship && (
                  <p className="muted" style={{ fontSize: '.84rem' }}>
                    Relationship: {card.relationship}
                  </p>
                )}

                <div className="inline-between" style={{ fontSize: '.875rem' }}>
                  <span>
                    {card.phoneNumber ? (
                      <strong>{card.phoneNumber}</strong>
                    ) : (
                      <span className="warning">Phone unavailable in OSM snapshot</span>
                    )}
                  </span>
                  {card.distanceM !== undefined && (
                    <span className="muted">{distanceLabel(card.distanceM)}</span>
                  )}
                </div>

                <p className="muted" style={{ fontSize: '.78rem' }}>
                  {card.phoneStatusNote}
                </p>

                {isFacility && !session.lastLocation && (
                  <p className="muted" style={{ fontSize: '.75rem' }}>
                    Distance from Pune corridor center (live GPS unavailable)
                  </p>
                )}

                <div className="inline-actions">
                  {card.phoneNumber && (
                    <Button
                      variant={card.category === 'NATIONAL_EMERGENCY' ? 'danger' : 'outline'}
                      style={{ minHeight: 48 }}
                      onClick={() => handleTriggerCommunication('CALL', card.name, card.phoneNumber!)}
                    >
                      <PhoneCall size={16} aria-hidden />
                      {session.simulationMode
                        ? `Simulate Call (${card.phoneNumber})`
                        : `Call ${card.phoneNumber} — Opens your phone dialer`}
                    </Button>
                  )}

                  {card.category === 'TRUSTED_FAMILY' && card.phoneNumber && (
                    <Button
                      variant="outline"
                      style={{ minHeight: 48 }}
                      onClick={() =>
                        handleTriggerCommunication('SMS', card.name, card.phoneNumber!, distressMessage)
                      }
                    >
                      <MessageSquare size={16} aria-hidden />
                      {session.simulationMode ? 'Simulate SMS' : 'Opens SMS app (send manually)'}
                    </Button>
                  )}

                  {card.directionsUrl && (
                    <a
                      href={card.directionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="button button-outline"
                      style={{ minHeight: 48 }}
                      onClick={() =>
                        appendTimeline(
                          `Opened directions to ${card.name}`,
                          `${card.lat?.toFixed(4)}, ${card.lon?.toFixed(4)}`,
                          false,
                        )
                      }
                    >
                      <Navigation size={16} aria-hidden /> Directions (Google Maps)
                    </a>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {/* Session Timeline */}
      {timeline.length > 0 && (
        <section className="street-card stage-stack compact" aria-label="SOS session timeline">
          <div className="inline-between">
            <h3>SOS Session Timeline</h3>
            <span className="muted" style={{ fontSize: '.78rem' }}>Local session only</span>
          </div>
          <ul className="history-list">
            {timeline.map(entry => (
              <li key={entry.id}>
                <strong>{entry.label}</strong> ({formatTimestamp(entry.at)})
                {entry.detail ? ` — ${entry.detail}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
