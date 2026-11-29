import { Eye, EyeOff, Info, KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n'
import { isSupabaseConfigured } from '../safety-platform/storageProvider'
import { Button } from '../ui'
import {
  createOrEnterDemoAccount,
  getRememberedAccount,
  loadAuthState,
  loginWithPin,
  maskMobileNumber,
  recoverAccountPin,
  registerAccount,
  switchAccount,
  validateRegistration,
} from './authStore'
import type { UserAccount } from './authTypes'

type AuthView = 'login' | 'register' | 'demo' | 'recover'

const RELATIONSHIPS = ['Mother', 'Father', 'Sibling', 'Spouse / Partner', 'Friend', 'Other'] as const

const logo = '/brand/raasta-logo.png'

export function WelcomeAuth({ onAuthenticated }: { onAuthenticated: (account: UserAccount) => void }) {
  const { t } = useI18n()
  const supabaseConfigured = isSupabaseConfigured()

  const initialState = useMemo(() => loadAuthState(), [])
  const nonDemoAccounts = initialState.accounts.filter(acc => !acc.isDemoAccount)
  const initialRemembered = getRememberedAccount()
  const defaultTarget = (initialRemembered && !initialRemembered.isDemoAccount)
    ? initialRemembered
    : nonDemoAccounts[0] ?? null

  const [accounts, setAccounts] = useState<UserAccount[]>(() => initialState.accounts)
  const [selectedAccountId, setSelectedAccountId] = useState<string>(defaultTarget?.id ?? '')
  const [view, setView] = useState<AuthView>(() => (nonDemoAccounts.length > 0 ? 'login' : 'demo'))

  // Login state
  const [loginPin, setLoginPin] = useState('')
  const [showLoginPin, setShowLoginPin] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)

  // Recovery state
  const [recoverPersonalMobile, setRecoverPersonalMobile] = useState('')
  const [recoverTrustedMobile, setRecoverTrustedMobile] = useState('')
  const [recoverPin, setRecoverPin] = useState('')
  const [recoverConfirmPin, setRecoverConfirmPin] = useState('')
  const [showRecoverPin, setShowRecoverPin] = useState(false)
  const [recoverError, setRecoverError] = useState('')
  const [recoverBusy, setRecoverBusy] = useState(false)

  // Demo state
  const [demoCode, setDemoCode] = useState('')
  const [demoError, setDemoError] = useState('')
  const [demoBusy, setDemoBusy] = useState(false)

  // Register state
  const [fullName, setFullName] = useState('')
  const [countryCode, setCountryCode] = useState('+91')
  const [mobileNumber, setMobileNumber] = useState('')
  const [trustedName, setTrustedName] = useState('')
  const [trustedRelationship, setTrustedRelationship] = useState<string>('Mother')
  const [trustedCountryCode, setTrustedCountryCode] = useState('+91')
  const [trustedMobileNumber, setTrustedMobileNumber] = useState('')
  const [showSecondary, setShowSecondary] = useState(false)
  const [secondaryName, setSecondaryName] = useState('')
  const [secondaryRelationship, setSecondaryRelationship] = useState<string>('Sibling')
  const [secondaryCountryCode, setSecondaryCountryCode] = useState('+91')
  const [secondaryMobileNumber, setSecondaryMobileNumber] = useState('')
  const [regPin, setRegPin] = useState('')
  const [regConfirmPin, setRegConfirmPin] = useState('')
  const [showRegPin, setShowRegPin] = useState(false)
  const [emergencyConsent, setEmergencyConsent] = useState(false)
  const [regErrors, setRegErrors] = useState<Record<string, string>>({})
  const [regSubmitError, setRegSubmitError] = useState('')
  const [regBusy, setRegBusy] = useState(false)

  const registeredAccounts = accounts.filter(acc => !acc.isDemoAccount)
  const activeLoginAccount = registeredAccounts.find(acc => acc.id === selectedAccountId) ?? registeredAccounts[0] ?? null

  function refreshAccounts() {
    setAccounts(loadAuthState().accounts)
  }

  function handleSelectView(next: AuthView) {
    setLoginError('')
    setRecoverError('')
    setDemoError('')
    setRegSubmitError('')
    setView(next)
  }

  async function handlePinLogin(event: FormEvent) {
    event.preventDefault()
    if (!activeLoginAccount) return
    setLoginBusy(true)
    setLoginError('')
    try {
      const result = await loginWithPin(activeLoginAccount.id, loginPin)
      refreshAccounts()
      if (!result.ok) {
        setLoginError(result.error)
        return
      }
      onAuthenticated(result.account)
    } finally {
      setLoginBusy(false)
    }
  }

  async function handleRecoverSubmit(event: FormEvent) {
    event.preventDefault()
    if (!activeLoginAccount) return
    setRecoverBusy(true)
    setRecoverError('')
    try {
      const result = await recoverAccountPin(
        activeLoginAccount.id,
        recoverPersonalMobile,
        recoverTrustedMobile,
        recoverPin,
        recoverConfirmPin,
      )
      refreshAccounts()
      if (!result.ok) {
        setRecoverError(result.error)
        return
      }
      onAuthenticated(result.account)
    } finally {
      setRecoverBusy(false)
    }
  }

  async function handleDemoSubmit(event: FormEvent) {
    event.preventDefault()
    setDemoBusy(true)
    setDemoError('')
    try {
      const result = await createOrEnterDemoAccount(demoCode)
      refreshAccounts()
      if (!result.ok) {
        setDemoError(result.error)
        return
      }
      onAuthenticated(result.account)
    } finally {
      setDemoBusy(false)
    }
  }

  async function handleQuickJudgeDemo() {
    setDemoBusy(true)
    setDemoError('')
    try {
      const result = await createOrEnterDemoAccount('123456')
      refreshAccounts()
      if (!result.ok) {
        setDemoError(result.error)
        return
      }
      onAuthenticated(result.account)
    } finally {
      setDemoBusy(false)
    }
  }

  async function handleRegisterSubmit(event: FormEvent) {
    event.preventDefault()
    setRegSubmitError('')
    const payload = {
      fullName,
      countryCode,
      mobileNumber,
      trustedName,
      trustedRelationship,
      trustedCountryCode,
      trustedMobileNumber,
      ...(showSecondary
        ? {
            secondaryTrustedName: secondaryName,
            secondaryTrustedRelationship: secondaryRelationship,
            secondaryTrustedCountryCode: secondaryCountryCode,
            secondaryTrustedMobileNumber: secondaryMobileNumber,
          }
        : {}),
      pin: regPin,
      confirmPin: regConfirmPin,
      emergencyConsent,
      locationSharingEnabled: true,
    }

    const validation = validateRegistration(payload)
    if (!validation.valid) {
      setRegErrors(validation.fieldErrors)
      setRegSubmitError(validation.error ?? 'Please fix the highlighted fields.')
      return
    }

    setRegErrors({})
    setRegBusy(true)
    try {
      const result = await registerAccount(payload)
      refreshAccounts()
      if (!result.ok) {
        setRegSubmitError(result.error)
        return
      }
      onAuthenticated(result.account)
    } finally {
      setRegBusy(false)
    }
  }

  function handleSwitchToRegister() {
    switchAccount(null)
    handleSelectView('register')
  }

  return (
    <main className="welcome" id="main-content">
      <div className="welcome-brand">
        <img src={logo} width="56" height="56" alt="" />
        <h1>Raasta</h1>
      </div>
      <p className="welcome-tagline muted">{t('welcome.tagline')}</p>

      <div className="demo-banner" role="note" aria-label="Authentication storage notice">
        <Info size={22} aria-hidden />
        <p>
          {supabaseConfigured
            ? 'Device-local PIN protection locks this browser session. Community concern sync is connected.'
            : 'Device-local PIN protection for demonstration — not production backend authentication.'}
        </p>
      </div>

      <div className="choice-buttons" role="tablist" aria-label="Sign-in options" style={{ marginBottom: 16 }}>
        {registeredAccounts.length > 0 && (
          <button
            type="button"
            role="tab"
            className="choice-button"
            aria-selected={view === 'login' || view === 'recover'}
            onClick={() => handleSelectView('login')}
          >
            PIN Login
          </button>
        )}
        <button
          type="button"
          role="tab"
          className="choice-button"
          aria-selected={view === 'register'}
          onClick={() => handleSelectView('register')}
        >
          Create account
        </button>
        <button
          type="button"
          role="tab"
          className="choice-button"
          aria-selected={view === 'demo'}
          onClick={() => handleSelectView('demo')}
        >
          Judge Demo Mode
        </button>
      </div>

      {view === 'login' && activeLoginAccount && (
        <section className="street-card stage-stack" aria-labelledby="login-heading">
          <div className="stage-stack compact">
            <span className="tag" style={{ justifySelf: 'start' }}>Returning User</span>
            <h2 id="login-heading">Welcome back, {activeLoginAccount.fullName}</h2>
            <p className="muted">
              Mobile: {maskMobileNumber(activeLoginAccount.countryCode, activeLoginAccount.mobileNumber)}
            </p>
          </div>

          {registeredAccounts.length > 1 && (
            <label className="form-field">
              <span>Switch account on this device</span>
              <select
                value={activeLoginAccount.id}
                onChange={event => {
                  const nextId = event.target.value
                  setSelectedAccountId(nextId)
                  switchAccount(nextId)
                  setLoginPin('')
                  setLoginError('')
                }}
              >
                {registeredAccounts.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.fullName} ({maskMobileNumber(acc.countryCode, acc.mobileNumber)})
                  </option>
                ))}
              </select>
            </label>
          )}

          <form className="stage-stack compact" onSubmit={event => void handlePinLogin(event)}>
            <div className="form-field">
              <label htmlFor="login-pin-input">6-digit security PIN</label>
              <div className="inline-between">
                <input
                  id="login-pin-input"
                  type={showLoginPin ? 'text' : 'password'}
                  value={loginPin}
                  onChange={event => {
                    setLoginPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                    setLoginError('')
                  }}
                  autoComplete="current-password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit PIN"
                  aria-invalid={Boolean(loginError)}
                  aria-describedby={loginError ? 'login-pin-error' : undefined}
                />
                <Button
                  variant="outline"
                  style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                  onClick={() => setShowLoginPin(prev => !prev)}
                  aria-label={showLoginPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showLoginPin ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                  <span>{showLoginPin ? 'Hide' : 'Show'}</span>
                </Button>
              </div>
            </div>

            {loginError && (
              <p className="error" id="login-pin-error" role="alert">
                {loginError}
              </p>
            )}

            <Button type="submit" disabled={loginBusy}>
              <KeyRound size={18} aria-hidden />
              <span>{loginBusy ? 'Verifying…' : 'Log in'}</span>
            </Button>
          </form>

          <div className="stage-stack compact" style={{ borderTop: '1px solid var(--outline)', paddingTop: 10 }}>
            <button
              type="button"
              className="text-link"
              onClick={() => handleSelectView('recover')}
            >
              Forgot PIN? Recover on device
            </button>
            <div className="inline-actions">
              <Button variant="outline" onClick={handleSwitchToRegister}>
                <UserPlus size={16} aria-hidden />
                <span>Create new account</span>
              </Button>
              <Button variant="outline" onClick={() => handleSelectView('demo')}>
                <span>Judge Demo Mode</span>
              </Button>
            </div>
          </div>
        </section>
      )}

      {view === 'recover' && activeLoginAccount && (
        <section className="street-card stage-stack" aria-labelledby="recover-heading">
          <div className="stage-stack compact">
            <span className="tag" style={{ justifySelf: 'start' }}>Device-Local Recovery</span>
            <h2 id="recover-heading">Reset PIN for {activeLoginAccount.fullName}</h2>
            <p className="muted">
              Verifies your personal mobile and primary trusted contact number saved on this device (no SMS/OTP backend).
            </p>
          </div>

          <form className="stage-stack compact" onSubmit={event => void handleRecoverSubmit(event)}>
            <label className="form-field">
              <span>Personal mobile number</span>
              <input
                type="tel"
                value={recoverPersonalMobile}
                onChange={event => { setRecoverPersonalMobile(event.target.value); setRecoverError('') }}
                placeholder="e.g. 9876543210 or +91 9876543210"
                autoComplete="tel"
                aria-invalid={Boolean(recoverError)}
              />
            </label>

            <label className="form-field">
              <span>Primary trusted contact mobile number</span>
              <input
                type="tel"
                value={recoverTrustedMobile}
                onChange={event => { setRecoverTrustedMobile(event.target.value); setRecoverError('') }}
                placeholder="Trusted contact mobile saved at registration"
                autoComplete="off"
                aria-invalid={Boolean(recoverError)}
              />
            </label>

            <div className="form-field">
              <label htmlFor="recover-new-pin">New 6-digit PIN</label>
              <div className="inline-between">
                <input
                  id="recover-new-pin"
                  type={showRecoverPin ? 'text' : 'password'}
                  value={recoverPin}
                  onChange={event => {
                    setRecoverPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                    setRecoverError('')
                  }}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="new-password"
                />
                <Button
                  variant="outline"
                  style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                  onClick={() => setShowRecoverPin(prev => !prev)}
                  aria-label={showRecoverPin ? 'Hide new PIN' : 'Show new PIN'}
                >
                  {showRecoverPin ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                  <span>{showRecoverPin ? 'Hide' : 'Show'}</span>
                </Button>
              </div>
            </div>

            <label className="form-field">
              <span>Confirm new 6-digit PIN</span>
              <input
                type={showRecoverPin ? 'text' : 'password'}
                value={recoverConfirmPin}
                onChange={event => {
                  setRecoverConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setRecoverError('')
                }}
                inputMode="numeric"
                maxLength={6}
                autoComplete="new-password"
              />
            </label>

            {recoverError && (
              <p className="error" role="alert">
                {recoverError}
              </p>
            )}

            <div className="inline-actions">
              <Button type="submit" disabled={recoverBusy}>
                {recoverBusy ? 'Updating PIN…' : 'Reset PIN & log in'}
              </Button>
              <Button variant="outline" onClick={() => handleSelectView('login')}>
                Back to PIN login
              </Button>
            </div>
          </form>
        </section>
      )}

      {view === 'register' && (
        <section className="street-card stage-stack" aria-labelledby="register-heading">
          <div className="stage-stack compact">
            <h2 id="register-heading">Create your safety account</h2>
            <p className="muted">
              Save your profile, trusted family contact for SOS, and a 6-digit device PIN.
            </p>
          </div>

          <form className="stage-stack compact" onSubmit={event => void handleRegisterSubmit(event)} noValidate>
            <label className="form-field">
              <span>Full name</span>
              <input
                type="text"
                value={fullName}
                onChange={event => {
                  setFullName(event.target.value)
                  setRegErrors(prev => ({ ...prev, fullName: '' }))
                }}
                autoComplete="name"
                placeholder="e.g. Priya Deshmukh"
                aria-invalid={Boolean(regErrors.fullName)}
                aria-describedby={regErrors.fullName ? 'err-fullName' : undefined}
              />
              {regErrors.fullName && <span className="error" id="err-fullName" role="alert">{regErrors.fullName}</span>}
            </label>

            <div className="inline-actions">
              <label className="form-field" style={{ flex: '0 0 104px' }}>
                <span>Country code</span>
                <input
                  type="text"
                  value={countryCode}
                  onChange={event => {
                    setCountryCode(event.target.value)
                    setRegErrors(prev => ({ ...prev, mobileNumber: '' }))
                  }}
                  inputMode="tel"
                  placeholder="+91"
                />
              </label>
              <label className="form-field" style={{ flex: '1 1 180px' }}>
                <span>Personal mobile number</span>
                <input
                  type="tel"
                  value={mobileNumber}
                  onChange={event => {
                    setMobileNumber(event.target.value)
                    setRegErrors(prev => ({ ...prev, mobileNumber: '' }))
                  }}
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="10-digit mobile number"
                  aria-invalid={Boolean(regErrors.mobileNumber)}
                  aria-describedby={regErrors.mobileNumber ? 'err-mobileNumber' : undefined}
                />
              </label>
            </div>
            {regErrors.mobileNumber && <p className="error" id="err-mobileNumber" role="alert">{regErrors.mobileNumber}</p>}

            <div className="stage-stack compact" style={{ borderTop: '1px solid var(--outline)', paddingTop: 12 }}>
              <h3 className="inline-icon-title"><Users size={17} aria-hidden /> Primary trusted family contact</h3>

              <label className="form-field">
                <span>Trusted contact name</span>
                <input
                  type="text"
                  value={trustedName}
                  onChange={event => {
                    setTrustedName(event.target.value)
                    setRegErrors(prev => ({ ...prev, trustedName: '' }))
                  }}
                  placeholder="e.g. Sunita Deshmukh"
                  aria-invalid={Boolean(regErrors.trustedName)}
                  aria-describedby={regErrors.trustedName ? 'err-trustedName' : undefined}
                />
                {regErrors.trustedName && <span className="error" id="err-trustedName" role="alert">{regErrors.trustedName}</span>}
              </label>

              <label className="form-field">
                <span>Relationship</span>
                <select
                  value={trustedRelationship}
                  onChange={event => {
                    setTrustedRelationship(event.target.value)
                    setRegErrors(prev => ({ ...prev, trustedRelationship: '' }))
                  }}
                  aria-invalid={Boolean(regErrors.trustedRelationship)}
                >
                  {RELATIONSHIPS.map(rel => (
                    <option key={rel} value={rel}>{rel}</option>
                  ))}
                </select>
                {regErrors.trustedRelationship && (
                  <span className="error" role="alert">{regErrors.trustedRelationship}</span>
                )}
              </label>

              <div className="inline-actions">
                <label className="form-field" style={{ flex: '0 0 104px' }}>
                  <span>Code</span>
                  <input
                    type="text"
                    value={trustedCountryCode}
                    onChange={event => {
                      setTrustedCountryCode(event.target.value)
                      setRegErrors(prev => ({ ...prev, trustedMobileNumber: '' }))
                    }}
                    inputMode="tel"
                    placeholder="+91"
                  />
                </label>
                <label className="form-field" style={{ flex: '1 1 180px' }}>
                  <span>Trusted contact mobile</span>
                  <input
                    type="tel"
                    value={trustedMobileNumber}
                    onChange={event => {
                      setTrustedMobileNumber(event.target.value)
                      setRegErrors(prev => ({ ...prev, trustedMobileNumber: '' }))
                    }}
                    inputMode="numeric"
                    placeholder="10-digit mobile number"
                    aria-invalid={Boolean(regErrors.trustedMobileNumber)}
                    aria-describedby={regErrors.trustedMobileNumber ? 'err-trustedMobile' : undefined}
                  />
                </label>
              </div>
              {regErrors.trustedMobileNumber && (
                <p className="error" id="err-trustedMobile" role="alert">{regErrors.trustedMobileNumber}</p>
              )}

              <Button
                variant="outline"
                onClick={() => setShowSecondary(prev => !prev)}
                aria-expanded={showSecondary}
              >
                {showSecondary ? 'Remove 2nd trusted contact' : 'Add 2nd trusted contact (optional)'}
              </Button>

              {showSecondary && (
                <div className="preview-box">
                  <strong>2nd trusted contact (optional)</strong>
                  <label className="form-field">
                    <span>2nd trusted contact name</span>
                    <input
                      type="text"
                      value={secondaryName}
                      onChange={event => {
                        setSecondaryName(event.target.value)
                        setRegErrors(prev => ({ ...prev, secondaryTrustedName: '' }))
                      }}
                      aria-invalid={Boolean(regErrors.secondaryTrustedName)}
                    />
                    {regErrors.secondaryTrustedName && (
                      <span className="error" role="alert">{regErrors.secondaryTrustedName}</span>
                    )}
                  </label>

                  <label className="form-field">
                    <span>2nd contact relationship</span>
                    <select
                      value={secondaryRelationship}
                      onChange={event => setSecondaryRelationship(event.target.value)}
                    >
                      {RELATIONSHIPS.map(rel => (
                        <option key={rel} value={rel}>{rel}</option>
                      ))}
                    </select>
                  </label>

                  <div className="inline-actions">
                    <label className="form-field" style={{ flex: '0 0 104px' }}>
                      <span>2nd contact code</span>
                      <input
                        type="text"
                        value={secondaryCountryCode}
                        onChange={event => setSecondaryCountryCode(event.target.value)}
                        inputMode="tel"
                      />
                    </label>
                    <label className="form-field" style={{ flex: '1 1 180px' }}>
                      <span>2nd trusted contact mobile</span>
                      <input
                        type="tel"
                        value={secondaryMobileNumber}
                        onChange={event => {
                          setSecondaryMobileNumber(event.target.value)
                          setRegErrors(prev => ({ ...prev, secondaryTrustedMobileNumber: '' }))
                        }}
                        inputMode="numeric"
                        aria-invalid={Boolean(regErrors.secondaryTrustedMobileNumber)}
                      />
                    </label>
                  </div>
                  {regErrors.secondaryTrustedMobileNumber && (
                    <p className="error" role="alert">{regErrors.secondaryTrustedMobileNumber}</p>
                  )}
                </div>
              )}
            </div>

            <div className="stage-stack compact" style={{ borderTop: '1px solid var(--outline)', paddingTop: 12 }}>
              <div className="form-field">
                <label htmlFor="register-pin">6-digit security PIN</label>
                <div className="inline-between">
                  <input
                    id="register-pin"
                    type={showRegPin ? 'text' : 'password'}
                    value={regPin}
                    onChange={event => {
                      setRegPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                      setRegErrors(prev => ({ ...prev, pin: '' }))
                    }}
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="new-password"
                    placeholder="6 digits"
                    aria-invalid={Boolean(regErrors.pin)}
                    aria-describedby={regErrors.pin ? 'err-regPin' : undefined}
                  />
                  <Button
                    variant="outline"
                    style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                    onClick={() => setShowRegPin(prev => !prev)}
                    aria-label={showRegPin ? 'Hide security PIN' : 'Show security PIN'}
                  >
                    {showRegPin ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                    <span>{showRegPin ? 'Hide' : 'Show'}</span>
                  </Button>
                </div>
                {regErrors.pin && <span className="error" id="err-regPin" role="alert">{regErrors.pin}</span>}
              </div>

              <label className="form-field">
                <span>Confirm security PIN</span>
                <input
                  type={showRegPin ? 'text' : 'password'}
                  value={regConfirmPin}
                  onChange={event => {
                    setRegConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                    setRegErrors(prev => ({ ...prev, confirmPin: '' }))
                  }}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="new-password"
                  placeholder="Re-enter 6 digits"
                  aria-invalid={Boolean(regErrors.confirmPin)}
                  aria-describedby={regErrors.confirmPin ? 'err-regConfirmPin' : undefined}
                />
                {regErrors.confirmPin && (
                  <span className="error" id="err-regConfirmPin" role="alert">{regErrors.confirmPin}</span>
                )}
              </label>

              <label className="consent-row">
                <input
                  type="checkbox"
                  checked={emergencyConsent}
                  onChange={event => {
                    setEmergencyConsent(event.target.checked)
                    setRegErrors(prev => ({ ...prev, emergencyConsent: '' }))
                  }}
                  aria-invalid={Boolean(regErrors.emergencyConsent)}
                />
                <span>I consent to save and use my emergency contact details locally during an SOS event</span>
              </label>
              {regErrors.emergencyConsent && (
                <p className="error" role="alert">{regErrors.emergencyConsent}</p>
              )}
            </div>

            {regSubmitError && (
              <p className="error" role="alert">
                {regSubmitError}
              </p>
            )}

            <Button type="submit" disabled={regBusy}>
              <ShieldCheck size={18} aria-hidden />
              <span>{regBusy ? 'Creating account…' : 'Create account & continue'}</span>
            </Button>
          </form>
        </section>
      )}

      {view === 'demo' && (
        <section className="street-card stage-stack" aria-labelledby="demo-heading">
          <div className="stage-stack compact">
            <span className="tag" style={{ justifySelf: 'start' }}>Judge Demo Mode</span>
            <h2 id="demo-heading">Instant Judge Demo Access</h2>
            <p className="muted">{t('welcome.demoBanner')}</p>
          </div>

          <div className="preview-box">
            <strong>Fictional demo profile</strong>
            <span>Account: Ananya Kulkarni (Judge Demo) · +91 9800000111</span>
            <span className="muted">Trusted contact: Meera Kulkarni (Mother) · +91 9800000222</span>
          </div>

          <form className="stage-stack compact" onSubmit={event => void handleDemoSubmit(event)}>
            <label className="form-field">
              <span>{t('welcome.codeLabel')}</span>
              <input
                value={demoCode}
                onChange={event => {
                  setDemoCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                  setDemoError('')
                }}
                autoComplete="off"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                aria-invalid={Boolean(demoError)}
                aria-describedby={demoError ? 'demo-error' : undefined}
              />
            </label>
            {demoError && <p className="error" id="demo-error" role="alert">{demoError}</p>}
            <Button type="submit" disabled={demoBusy}>
              {demoBusy ? 'Entering demo…' : t('welcome.submit')}
            </Button>
          </form>

          <Button variant="outline" onClick={() => void handleQuickJudgeDemo()} disabled={demoBusy}>
            Enter Judge Demo (123456)
          </Button>
        </section>
      )}
    </main>
  )
}
