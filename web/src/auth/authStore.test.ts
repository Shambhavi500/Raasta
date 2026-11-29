import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AUTH_STATE_STORAGE_KEY,
  changeAccountPin,
  createOrEnterDemoAccount,
  deleteAccountRecords,
  getActiveAccount,
  getRememberedAccount,
  loadAuthState,
  lockSession,
  loginWithPin,
  PIN_LOCK_DURATION_MS,
  PIN_LOCK_MAX_ATTEMPTS,
  recoverAccountPin,
  registerAccount,
  SESSION_UNLOCKED_STORAGE_KEY,
  switchAccount,
  updateAccountProfile,
  validateMobileNumber,
  validatePin,
} from './authStore'
import type { RegistrationInput } from './authTypes'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

function validRegistration(overrides: Partial<RegistrationInput> = {}): RegistrationInput {
  return {
    fullName: 'Priya Deshmukh',
    countryCode: '+91',
    mobileNumber: '9876543210',
    trustedName: 'Sunita Deshmukh',
    trustedRelationship: 'Mother',
    trustedCountryCode: '+91',
    trustedMobileNumber: '9822001122',
    pin: '482910',
    confirmPin: '482910',
    emergencyConsent: true,
    ...overrides,
  }
}

describe('Raasta authStore', () => {
  let local: Storage
  let session: Storage

  beforeEach(() => {
    local = createMemoryStorage()
    session = createMemoryStorage()
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('registers an account with a salted PIN hash and never stores raw PIN in localStorage', async () => {
    const result = await registerAccount(validRegistration())
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.account.fullName).toBe('Priya Deshmukh')
    expect(result.account.isDemoAccount).toBe(false)
    expect(result.account.trustedContacts).toHaveLength(1)
    expect(result.account.pinSalt.length).toBeGreaterThanOrEqual(16)
    expect(result.account.pinHash).not.toContain('482910')

    const serialized = local.getItem(AUTH_STATE_STORAGE_KEY) ?? ''
    expect(serialized).not.toContain('482910')
    expect(session.getItem(SESSION_UNLOCKED_STORAGE_KEY)).toBe(result.account.id)
    expect(getActiveAccount()?.id).toBe(result.account.id)
    expect(getRememberedAccount()?.id).toBe(result.account.id)
  })

  it('rejects invalid mobile numbers and mismatched PINs during registration', async () => {
    expect(validateMobileNumber('+91', '1234567890').valid).toBe(false)
    expect(validateMobileNumber('+91', '98765 43210').valid).toBe(true)
    expect(validateMobileNumber('+44', '7700900123').valid).toBe(true)
    expect(validatePin('12345').valid).toBe(false)
    expect(validatePin('123456').valid).toBe(true)

    const badMobile = await registerAccount(validRegistration({ mobileNumber: '12345' }))
    expect(badMobile.ok).toBe(false)

    const pinMismatch = await registerAccount(validRegistration({ confirmPin: '999999' }))
    expect(pinMismatch.ok).toBe(false)

    const noConsent = await registerAccount(validRegistration({ emergencyConsent: false }))
    expect(noConsent.ok).toBe(false)
  })

  it('locks the session on logout and supports returning-user PIN login', async () => {
    const reg = await registerAccount(validRegistration())
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    lockSession()
    expect(getActiveAccount()).toBeNull()
    expect(session.getItem(SESSION_UNLOCKED_STORAGE_KEY)).toBeNull()
    expect(getRememberedAccount()?.id).toBe(reg.account.id)

    const wrong = await loginWithPin(reg.account.id, '000000')
    expect(wrong.ok).toBe(false)

    const right = await loginWithPin(reg.account.id, '482910')
    expect(right.ok).toBe(true)
    expect(getActiveAccount()?.id).toBe(reg.account.id)
  })

  it('throttles and locks for 30s after 5 failed PIN attempts, then unlocks after cooldown', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-29T10:00:00Z'))

    const reg = await registerAccount(validRegistration())
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    lockSession()

    for (let attempt = 1; attempt < PIN_LOCK_MAX_ATTEMPTS; attempt += 1) {
      const res = await loginWithPin(reg.account.id, '111111')
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.lockedRemainingSec).toBeUndefined()
      }
    }

    const lockedAttempt = await loginWithPin(reg.account.id, '111111')
    expect(lockedAttempt.ok).toBe(false)
    if (!lockedAttempt.ok) {
      expect(lockedAttempt.lockedRemainingSec).toBe(30)
      expect(lockedAttempt.error).toContain('30s')
    }

    // Even the correct PIN is rejected during active lock
    const blockedCorrect = await loginWithPin(reg.account.id, '482910')
    expect(blockedCorrect.ok).toBe(false)
    if (!blockedCorrect.ok) {
      expect(blockedCorrect.lockedRemainingSec).toBe(30)
    }

    // Advance past 30s cooldown
    vi.advanceTimersByTime(PIN_LOCK_DURATION_MS + 500)
    const unlocked = await loginWithPin(reg.account.id, '482910')
    expect(unlocked.ok).toBe(true)
    if (unlocked.ok) {
      expect(unlocked.account.failedAttempts).toBe(0)
    }
  })

  it('updates profile, trusted contacts, location-sharing preference, and PIN', async () => {
    const reg = await registerAccount(validRegistration())
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    const updated = updateAccountProfile(reg.account.id, {
      fullName: 'Priya A. Deshmukh',
      locationSharingEnabled: false,
      trustedContacts: [
        ...reg.account.trustedContacts,
        {
          id: 'contact-2',
          name: 'Rohan Deshmukh',
          relationship: 'Sibling',
          countryCode: '+91',
          mobileNumber: '9822003344',
        },
      ],
    })

    expect(updated.ok).toBe(true)
    if (!updated.ok) return
    expect(updated.account.fullName).toBe('Priya A. Deshmukh')
    expect(updated.account.locationSharingEnabled).toBe(false)
    expect(updated.account.trustedContacts).toHaveLength(2)

    const badPinChange = await changeAccountPin(reg.account.id, '999999', '654321', '654321')
    expect(badPinChange.ok).toBe(false)

    const goodPinChange = await changeAccountPin(reg.account.id, '482910', '654321', '654321')
    expect(goodPinChange.ok).toBe(true)

    lockSession()
    expect((await loginWithPin(reg.account.id, '482910')).ok).toBe(false)
    expect((await loginWithPin(reg.account.id, '654321')).ok).toBe(true)
  })

  it('recovers PIN device-locally when personal and primary trusted mobiles match', async () => {
    const reg = await registerAccount(validRegistration())
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    lockSession()

    const wrongRecovery = await recoverAccountPin(reg.account.id, '9876543210', '9000000000', '246810', '246810')
    expect(wrongRecovery.ok).toBe(false)

    const validRecovery = await recoverAccountPin(
      reg.account.id,
      '+91 9876543210',
      '9822001122',
      '246810',
      '246810',
    )
    expect(validRecovery.ok).toBe(true)
    expect(getActiveAccount()?.id).toBe(reg.account.id)

    lockSession()
    expect((await loginWithPin(reg.account.id, '246810')).ok).toBe(true)
  })

  it('creates Judge Demo Mode account with fictional details and supports switching & deleting records', async () => {
    const badDemo = await createOrEnterDemoAccount('000000')
    expect(badDemo.ok).toBe(false)

    const demo = await createOrEnterDemoAccount('123456')
    expect(demo.ok).toBe(true)
    if (!demo.ok) return

    expect(demo.account.isDemoAccount).toBe(true)
    expect(demo.account.fullName).toBe('Ananya Kulkarni (Judge Demo)')
    expect(demo.account.trustedContacts[0].name).toBe('Meera Kulkarni')
    expect(demo.account.trustedContacts[0].relationship).toBe('Mother')
    expect(demo.account.trustedContacts[0].mobileNumber).toBe('9800000222')

    switchAccount(null)
    expect(getActiveAccount()).toBeNull()
    expect(getRememberedAccount()).toBeNull()

    deleteAccountRecords(demo.account.id)
    expect(loadAuthState().accounts).toHaveLength(0)
  })
})
