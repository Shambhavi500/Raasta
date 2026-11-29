import { Eye, EyeOff, KeyRound, Lock, Plus, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../ui'
import {
  changeAccountPin,
  deleteAccountRecords,
  lockSession,
  updateAccountProfile,
} from './authStore'
import type { TrustedContact, UserAccount } from './authTypes'

const RELATIONSHIPS = ['Mother', 'Father', 'Sibling', 'Spouse / Partner', 'Friend', 'Other'] as const

export interface ProfileSettingsSectionProps {
  account: UserAccount
  onAccountUpdated: (updated: UserAccount) => void
  onAccountDeleted: () => void
  onLockSession?: () => void
}

function createDraftContact(): TrustedContact {
  return {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    relationship: 'Mother',
    countryCode: '+91',
    mobileNumber: '',
  }
}

export function ProfileSettingsSection({
  account,
  onAccountUpdated,
  onAccountDeleted,
  onLockSession,
}: ProfileSettingsSectionProps) {
  const [fullName, setFullName] = useState(account.fullName)
  const [countryCode, setCountryCode] = useState(account.countryCode)
  const [mobileNumber, setMobileNumber] = useState(account.mobileNumber)
  const [contacts, setContacts] = useState<TrustedContact[]>(account.trustedContacts)
  const [profileError, setProfileError] = useState('')
  const [profileStatus, setProfileStatus] = useState('')
  const [contactsError, setContactsError] = useState('')
  const [contactsStatus, setContactsStatus] = useState('')

  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [showPins, setShowPins] = useState(false)
  const [pinError, setPinError] = useState('')
  const [pinStatus, setPinStatus] = useState('')
  const [pinBusy, setPinBusy] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setFullName(account.fullName)
    setCountryCode(account.countryCode)
    setMobileNumber(account.mobileNumber)
    setContacts(account.trustedContacts)
  }, [account.fullName, account.countryCode, account.mobileNumber, account.trustedContacts])

  useEffect(() => {
    setProfileError('')
    setProfileStatus('')
    setContactsError('')
    setContactsStatus('')
    setConfirmDelete(false)
  }, [account.id])

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault()
    setProfileError('')
    setProfileStatus('')
    const result = updateAccountProfile(account.id, {
      fullName,
      countryCode,
      mobileNumber,
    })
    if (!result.ok) {
      setProfileError(result.error)
      return
    }
    onAccountUpdated(result.account)
    setProfileStatus('Profile details saved.')
  }

  function handleToggleLocationSharing(next: boolean) {
    setProfileError('')
    const result = updateAccountProfile(account.id, { locationSharingEnabled: next })
    if (!result.ok) {
      setProfileError(result.error)
      return
    }
    onAccountUpdated(result.account)
  }

  function handleToggleEmergencyConsent(next: boolean) {
    setContactsError('')
    const result = updateAccountProfile(account.id, { emergencyConsent: next })
    if (!result.ok) {
      setContactsError(result.error)
      return
    }
    onAccountUpdated(result.account)
  }

  function handleContactChange(index: number, patch: Partial<TrustedContact>) {
    setContacts(prev => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
    setContactsError('')
    setContactsStatus('')
  }

  function handleAddContact() {
    setContacts(prev => [...prev, createDraftContact()])
    setContactsError('')
    setContactsStatus('')
  }

  function handleRemoveContact(index: number) {
    if (account.emergencyConsent && contacts.length <= 1) {
      setContactsError('Keep at least 1 trusted contact while emergency SOS consent is active.')
      return
    }
    setContacts(prev => prev.filter((_, i) => i !== index))
    setContactsError('')
    setContactsStatus('')
  }

  function handleSaveContacts(event: FormEvent) {
    event.preventDefault()
    setContactsError('')
    setContactsStatus('')
    const result = updateAccountProfile(account.id, { trustedContacts: contacts })
    if (!result.ok) {
      setContactsError(result.error)
      return
    }
    onAccountUpdated(result.account)
    setContactsStatus('Trusted family contacts saved.')
  }

  async function handleChangePin(event: FormEvent) {
    event.preventDefault()
    setPinError('')
    setPinStatus('')
    setPinBusy(true)
    try {
      const result = await changeAccountPin(account.id, currentPin, newPin, confirmPin)
      if (!result.ok) {
        setPinError(result.error)
        return
      }
      onAccountUpdated(result.account)
      setCurrentPin('')
      setNewPin('')
      setConfirmPin('')
      setPinStatus('Security PIN updated.')
    } finally {
      setPinBusy(false)
    }
  }

  function handleLock() {
    lockSession()
    if (onLockSession) {
      onLockSession()
    } else {
      onAccountDeleted()
    }
  }

  function handleDeleteRecords() {
    deleteAccountRecords(account.id)
    setConfirmDelete(false)
    onAccountDeleted()
  }

  return (
    <div className="stage-stack">
      <section className="street-card stage-stack compact" aria-labelledby="account-profile-heading">
        <div className="inline-between">
          <h2 id="account-profile-heading" className="inline-icon-title">
            <UserRound size={18} aria-hidden /> Account & profile
          </h2>
          <span className="tag report-verified">
            {account.isDemoAccount ? 'Local Profile' : 'Registered Device Account'}
          </span>
        </div>

        <form className="stage-stack compact" onSubmit={handleSaveProfile} noValidate>
          <label className="form-field">
            <span>Full name</span>
            <input
              type="text"
              value={fullName}
              onChange={event => {
                setFullName(event.target.value)
                setProfileError('')
                setProfileStatus('')
              }}
              aria-invalid={Boolean(profileError)}
            />
          </label>

          <div className="inline-actions">
            <label className="form-field" style={{ flex: '0 0 104px' }}>
              <span>Country code</span>
              <input
                type="text"
                value={countryCode}
                onChange={event => {
                  setCountryCode(event.target.value)
                  setProfileError('')
                  setProfileStatus('')
                }}
                inputMode="tel"
              />
            </label>
            <label className="form-field" style={{ flex: '1 1 180px' }}>
              <span>Personal mobile number</span>
              <input
                type="tel"
                value={mobileNumber}
                onChange={event => {
                  setMobileNumber(event.target.value)
                  setProfileError('')
                  setProfileStatus('')
                }}
                inputMode="numeric"
                aria-invalid={Boolean(profileError)}
              />
            </label>
          </div>

          {profileError && <p className="error" role="alert">{profileError}</p>}
          {profileStatus && <p className="lime" role="status">{profileStatus}</p>}

          <Button type="submit" variant="outline">Save profile details</Button>
        </form>

        <div className="preference-switches">
          <label className="preference-switch">
            <span>
              <strong>Emergency location sharing</strong>
              <span className="muted">Include current corridor/coordinates in trusted-contact SOS alerts.</span>
            </span>
            <input
              type="checkbox"
              checked={account.locationSharingEnabled}
              onChange={event => handleToggleLocationSharing(event.target.checked)}
            />
          </label>

          <label className="preference-switch">
            <span>
              <strong>Emergency contact SOS consent</strong>
              <span className="muted">Allow Raasta to prepare local SOS alerts for your saved contacts.</span>
            </span>
            <input
              type="checkbox"
              checked={account.emergencyConsent}
              onChange={event => handleToggleEmergencyConsent(event.target.checked)}
            />
          </label>

          <label className="preference-switch">
            <span>
              <strong>Automatic demo booking (10s countdown)</strong>
              <span className="muted">Simulation only — automatically prepare demo OnePass tickets after a 10-second countdown on the second prompt. Never authorizes real payments.</span>
            </span>
            <input
              type="checkbox"
              checked={Boolean(account.autoDemoBookingEnabled)}
              onChange={event => {
                const result = updateAccountProfile(account.id, { autoDemoBookingEnabled: event.target.checked })
                if (result.ok) onAccountUpdated(result.account)
              }}
            />
          </label>
        </div>
      </section>

      <section className="street-card stage-stack compact" aria-labelledby="trusted-contacts-heading">
        <div className="inline-between">
          <h2 id="trusted-contacts-heading" className="inline-icon-title">
            <Users size={18} aria-hidden /> Trusted family contacts
          </h2>
          <Button variant="outline" onClick={handleAddContact}>
            <Plus size={16} aria-hidden />
            <span>Add contact</span>
          </Button>
        </div>

        <form className="stage-stack compact" onSubmit={handleSaveContacts} noValidate>
          {contacts.map((contact, index) => (
            <div key={contact.id} className="preview-box">
              <div className="inline-between">
                <strong>Trusted contact {index + 1}</strong>
                <Button
                  variant="text"
                  className="error"
                  onClick={() => handleRemoveContact(index)}
                  aria-label={`Remove trusted contact ${index + 1}`}
                >
                  <Trash2 size={15} aria-hidden />
                  <span>Remove</span>
                </Button>
              </div>

              <label className="form-field">
                <span>Contact {index + 1} name</span>
                <input
                  type="text"
                  value={contact.name}
                  onChange={event => handleContactChange(index, { name: event.target.value })}
                />
              </label>

              <label className="form-field">
                <span>Contact {index + 1} relationship</span>
                <select
                  value={RELATIONSHIPS.includes(contact.relationship as typeof RELATIONSHIPS[number]) ? contact.relationship : 'Other'}
                  onChange={event => handleContactChange(index, { relationship: event.target.value })}
                >
                  {RELATIONSHIPS.map(rel => (
                    <option key={rel} value={rel}>{rel}</option>
                  ))}
                </select>
              </label>

              <div className="inline-actions">
                <label className="form-field" style={{ flex: '0 0 104px' }}>
                  <span>Contact {index + 1} code</span>
                  <input
                    type="text"
                    value={contact.countryCode}
                    onChange={event => handleContactChange(index, { countryCode: event.target.value })}
                    inputMode="tel"
                  />
                </label>
                <label className="form-field" style={{ flex: '1 1 180px' }}>
                  <span>Contact {index + 1} mobile</span>
                  <input
                    type="tel"
                    value={contact.mobileNumber}
                    onChange={event => handleContactChange(index, { mobileNumber: event.target.value })}
                    inputMode="numeric"
                  />
                </label>
              </div>
            </div>
          ))}

          {contactsError && <p className="error" role="alert">{contactsError}</p>}
          {contactsStatus && <p className="lime" role="status">{contactsStatus}</p>}

          <Button type="submit" variant="outline">Save trusted contacts</Button>
        </form>
      </section>

      <section className="street-card stage-stack compact" aria-labelledby="change-pin-heading">
        <div className="inline-between">
          <h2 id="change-pin-heading" className="inline-icon-title">
            <KeyRound size={18} aria-hidden /> Security PIN
          </h2>
          <Button
            variant="outline"
            onClick={() => setShowPins(prev => !prev)}
            aria-label={showPins ? 'Hide PIN fields' : 'Show PIN fields'}
          >
            {showPins ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            <span>{showPins ? 'Hide PINs' : 'Show PINs'}</span>
          </Button>
        </div>

        <form className="stage-stack compact" onSubmit={event => void handleChangePin(event)} noValidate>
          <label className="form-field">
            <span>Current 6-digit PIN</span>
            <input
              type={showPins ? 'text' : 'password'}
              value={currentPin}
              onChange={event => {
                setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                setPinError('')
                setPinStatus('')
              }}
              inputMode="numeric"
              maxLength={6}
              autoComplete="current-password"
              aria-invalid={Boolean(pinError)}
            />
          </label>

          <label className="form-field">
            <span>New 6-digit PIN</span>
            <input
              type={showPins ? 'text' : 'password'}
              value={newPin}
              onChange={event => {
                setNewPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                setPinError('')
                setPinStatus('')
              }}
              inputMode="numeric"
              maxLength={6}
              autoComplete="new-password"
              aria-invalid={Boolean(pinError)}
            />
          </label>

          <label className="form-field">
            <span>Confirm new 6-digit PIN</span>
            <input
              type={showPins ? 'text' : 'password'}
              value={confirmPin}
              onChange={event => {
                setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6))
                setPinError('')
                setPinStatus('')
              }}
              inputMode="numeric"
              maxLength={6}
              autoComplete="new-password"
              aria-invalid={Boolean(pinError)}
            />
          </label>

          {pinError && <p className="error" role="alert">{pinError}</p>}
          {pinStatus && <p className="lime" role="status">{pinStatus}</p>}

          <Button type="submit" variant="outline" disabled={pinBusy}>
            <ShieldCheck size={16} aria-hidden />
            <span>{pinBusy ? 'Updating PIN…' : 'Change 6-digit PIN'}</span>
          </Button>
        </form>
      </section>

      <section className="street-card stage-stack compact" aria-labelledby="session-actions-heading">
        <h2 id="session-actions-heading">Session & account controls</h2>
        <p className="muted">
          Locking the session returns to the PIN login screen while keeping your registered account on this device.
        </p>

        <Button variant="outline" onClick={handleLock}>
          <Lock size={16} aria-hidden />
          <span>Lock session / Sign out</span>
        </Button>

        {!confirmDelete ? (
          <Button variant="outline" className="error" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={16} aria-hidden />
            <span>Delete personal records</span>
          </Button>
        ) : (
          <div className="preview-box" role="alertdialog" aria-label="Confirm deleting personal records">
            <strong>Delete this account and all trusted contacts from this device?</strong>
            <div className="inline-actions">
              <Button variant="danger" onClick={handleDeleteRecords}>Confirm delete</Button>
              <Button variant="text" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
