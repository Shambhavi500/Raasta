import type { AuthStateSnapshot, RegistrationInput, TrustedContact, UserAccount } from './authTypes'

export const AUTH_STATE_STORAGE_KEY = 'raasta:v4:auth-state'
export const SESSION_UNLOCKED_STORAGE_KEY = 'raasta:v4:session-unlocked'
export const PIN_LOCK_MAX_ATTEMPTS = 5
export const PIN_LOCK_DURATION_MS = 30_000
export const DEMO_ACCESS_CODE = '123456'

export interface ValidationResult {
  valid: boolean
  error?: string
}

export interface MobileValidationResult extends ValidationResult {
  countryCode?: string
  mobileNumber?: string
}

export interface RegistrationValidationResult extends ValidationResult {
  fieldErrors: Record<string, string>
}

export type AuthAccountResult =
  | { ok: true; account: UserAccount }
  | { ok: false; error: string }

export type LoginResult =
  | { ok: true; account: UserAccount }
  | { ok: false; error: string; lockedRemainingSec?: number }

interface StoredAuthState {
  accounts: UserAccount[]
  activeAccountId: string | null
}

function getStorage(kind: 'local' | 'session'): Storage | null {
  try {
    const storage = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage
    return storage ?? null
  } catch {
    return null
  }
}

function generateId(prefix: string): string {
  if (globalThis.crypto?.randomUUID) {
    return `${prefix}-${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0
  }
  return bytes
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
    return bytesToHex(bytes)
  }
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytesToHex(bytes)
}

function deterministicSaltedFallbackHash(pin: string, saltHex: string): string {
  // Deterministic 256-bit (8x32-bit) iterated FNV-1a/avalanche fallback when Web Crypto Subtle is unavailable.
  const input = new TextEncoder().encode(`${saltHex}:${pin}:raasta-v4-pin`)
  const lanes = new Uint32Array([
    0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35,
    0x27d4eb2f, 0x165667b1, 0xd3a2646c, 0xfd7046c5,
  ])
  for (let round = 0; round < 1024; round += 1) {
    for (let i = 0; i < input.length; i += 1) {
      const byte = input[i]
      for (let lane = 0; lane < lanes.length; lane += 1) {
        let h = lanes[lane] ^ (byte + round + lane * 17)
        h = Math.imul(h, 0x01000193)
        h ^= h >>> 15
        lanes[lane] = h >>> 0
      }
    }
    // Cross-lane diffusion
    for (let lane = 0; lane < lanes.length; lane += 1) {
      const next = lanes[(lane + 1) % lanes.length]
      lanes[lane] = (Math.imul(lanes[lane] ^ next, 0x85ebca6b) ^ (lanes[lane] >>> 13)) >>> 0
    }
  }
  return `fallback:${Array.from(lanes, v => v.toString(16).padStart(8, '0')).join('')}`
}

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    try {
      const keyMaterial = await subtle.importKey(
        'raw',
        new TextEncoder().encode(pin),
        { name: 'PBKDF2' },
        false,
        ['deriveBits'],
      )
      const saltBuffer = hexToBytes(saltHex).buffer as ArrayBuffer
      const derivedBits = await subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBuffer,
          iterations: 100_000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256,
      )
      return `pbkdf2:${bytesToHex(new Uint8Array(derivedBits))}`
    } catch {
      // Fall back if Web Crypto fails in a restricted runtime
    }
  }
  return deterministicSaltedFallbackHash(pin, saltHex)
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

async function verifyPinHash(pin: string, saltHex: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return false
  if (expectedHash.startsWith('fallback:')) {
    return constantTimeEqual(deterministicSaltedFallbackHash(pin, saltHex), expectedHash)
  }
  const computed = await hashPin(pin, saltHex)
  return constantTimeEqual(computed, expectedHash)
}

function isValidTrustedContactRecord(value: unknown): value is TrustedContact {
  const item = value as TrustedContact | null
  return Boolean(
    item
    && typeof item.id === 'string'
    && typeof item.name === 'string'
    && typeof item.relationship === 'string'
    && typeof item.countryCode === 'string'
    && typeof item.mobileNumber === 'string',
  )
}

function isValidAccountRecord(value: unknown): value is UserAccount {
  const acc = value as UserAccount | null
  return Boolean(
    acc
    && typeof acc.id === 'string'
    && typeof acc.fullName === 'string'
    && typeof acc.countryCode === 'string'
    && typeof acc.mobileNumber === 'string'
    && Array.isArray(acc.trustedContacts)
    && acc.trustedContacts.every(isValidTrustedContactRecord)
    && typeof acc.emergencyConsent === 'boolean'
    && typeof acc.locationSharingEnabled === 'boolean'
    && typeof acc.isDemoAccount === 'boolean'
    && typeof acc.pinSalt === 'string'
    && typeof acc.pinHash === 'string'
    && typeof acc.failedAttempts === 'number'
    && typeof acc.createdAt === 'number'
    && typeof acc.updatedAt === 'number',
  )
}

function saveAuthState(snapshot: AuthStateSnapshot): void {
  const local = getStorage('local')
  if (local) {
    const payload: StoredAuthState = {
      accounts: snapshot.accounts,
      activeAccountId: snapshot.activeAccountId,
    }
    try {
      local.setItem(AUTH_STATE_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage quota errors
    }
  }

  const session = getStorage('session')
  if (session) {
    try {
      if (snapshot.sessionUnlockedAccountId) {
        session.setItem(SESSION_UNLOCKED_STORAGE_KEY, snapshot.sessionUnlockedAccountId)
      } else {
        session.removeItem(SESSION_UNLOCKED_STORAGE_KEY)
      }
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function loadAuthState(): AuthStateSnapshot {
  const local = getStorage('local')
  const session = getStorage('session')

  let accounts: UserAccount[] = []
  let activeAccountId: string | null = null

  if (local) {
    try {
      const raw = local.getItem(AUTH_STATE_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredAuthState> | null
        if (parsed && Array.isArray(parsed.accounts)) {
          accounts = parsed.accounts.filter(isValidAccountRecord)
        }
        if (parsed && typeof parsed.activeAccountId === 'string') {
          activeAccountId = parsed.activeAccountId
        }
      }
    } catch {
      accounts = []
      activeAccountId = null
    }
  }

  if (activeAccountId && !accounts.some(acc => acc.id === activeAccountId)) {
    activeAccountId = null
  }

  let sessionUnlockedAccountId: string | null = null
  if (session) {
    try {
      const unlocked = session.getItem(SESSION_UNLOCKED_STORAGE_KEY)
      if (unlocked && accounts.some(acc => acc.id === unlocked)) {
        sessionUnlockedAccountId = unlocked
      }
    } catch {
      sessionUnlockedAccountId = null
    }
  }

  return {
    accounts,
    activeAccountId,
    sessionUnlockedAccountId,
  }
}

export function getActiveAccount(): UserAccount | null {
  const state = loadAuthState()
  if (!state.sessionUnlockedAccountId) return null
  return state.accounts.find(acc => acc.id === state.sessionUnlockedAccountId) ?? null
}

export function getRememberedAccount(): UserAccount | null {
  const state = loadAuthState()
  if (!state.activeAccountId) return null
  return state.accounts.find(acc => acc.id === state.activeAccountId) ?? null
}

export function maskMobileNumber(countryCode: string, mobileNumber: string): string {
  const cleanDigits = mobileNumber.replace(/\D/g, '')
  if (cleanDigits.length <= 4) return `${countryCode} ${cleanDigits}`
  const masked = `${'•'.repeat(cleanDigits.length - 4)}${cleanDigits.slice(-4)}`
  return `${countryCode} ${masked}`
}

export function validateMobileNumber(countryCode: string, number: string): MobileValidationResult {
  const cleanCode = countryCode.replace(/[\s-]/g, '').trim()
  const cleanNumber = number.replace(/[\s-]/g, '').trim()

  if (!/^\+\d{1,4}$/.test(cleanCode)) {
    return { valid: false, error: 'Enter a valid country code (e.g. +91).' }
  }

  if (cleanCode === '+91') {
    if (!/^[6-9]\d{9}$/.test(cleanNumber)) {
      return { valid: false, error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' }
    }
  } else if (!/^\d{7,15}$/.test(cleanNumber)) {
    return { valid: false, error: 'Enter a valid mobile number (7 to 15 digits).' }
  }

  return {
    valid: true,
    countryCode: cleanCode,
    mobileNumber: cleanNumber,
  }
}

export function validatePin(pin: string): ValidationResult {
  if (!/^\d{6}$/.test(pin)) {
    return { valid: false, error: 'Security PIN must be exactly 6 digits.' }
  }
  return { valid: true }
}

export function validateRegistration(input: RegistrationInput): RegistrationValidationResult {
  const fieldErrors: Record<string, string> = {}

  if (input.fullName.trim().length < 2) {
    fieldErrors.fullName = 'Full name must be at least 2 characters.'
  }

  const personalMobile = validateMobileNumber(input.countryCode, input.mobileNumber)
  if (!personalMobile.valid) {
    fieldErrors.mobileNumber = personalMobile.error ?? 'Invalid personal mobile number.'
  }

  if (input.trustedName.trim().length < 2) {
    fieldErrors.trustedName = 'Enter the primary trusted contact’s name.'
  }

  if (!input.trustedRelationship.trim()) {
    fieldErrors.trustedRelationship = 'Select or enter a relationship for the trusted contact.'
  }

  const trustedMobile = validateMobileNumber(input.trustedCountryCode, input.trustedMobileNumber)
  if (!trustedMobile.valid) {
    fieldErrors.trustedMobileNumber = trustedMobile.error ?? 'Invalid trusted contact mobile number.'
  }

  const hasSecondary = Boolean(
    input.secondaryTrustedName?.trim()
    || input.secondaryTrustedRelationship?.trim()
    || input.secondaryTrustedMobileNumber?.trim()
    || input.secondaryTrustedCountryCode?.trim(),
  )

  if (hasSecondary) {
    if ((input.secondaryTrustedName ?? '').trim().length < 2) {
      fieldErrors.secondaryTrustedName = 'Enter the 2nd trusted contact’s name.'
    }
    if (!(input.secondaryTrustedRelationship ?? '').trim()) {
      fieldErrors.secondaryTrustedRelationship = 'Select a relationship for the 2nd trusted contact.'
    }
    const secondaryMobile = validateMobileNumber(
      input.secondaryTrustedCountryCode ?? '+91',
      input.secondaryTrustedMobileNumber ?? '',
    )
    if (!secondaryMobile.valid) {
      fieldErrors.secondaryTrustedMobileNumber = secondaryMobile.error ?? 'Invalid 2nd trusted contact mobile number.'
    }
  }

  const pinCheck = validatePin(input.pin)
  if (!pinCheck.valid) {
    fieldErrors.pin = pinCheck.error ?? 'Invalid 6-digit PIN.'
  }

  if (input.confirmPin !== input.pin) {
    fieldErrors.confirmPin = 'PIN confirmation does not match.'
  }

  if (input.emergencyConsent !== true) {
    fieldErrors.emergencyConsent = 'Consent is required to save emergency contacts locally for SOS use.'
  }

  const firstError = Object.values(fieldErrors)[0]
  return {
    valid: Object.keys(fieldErrors).length === 0,
    error: firstError,
    fieldErrors,
  }
}

export async function registerAccount(input: RegistrationInput): Promise<AuthAccountResult> {
  const validation = validateRegistration(input)
  if (!validation.valid) {
    return { ok: false, error: validation.error ?? 'Please review the highlighted registration fields.' }
  }

  const personalMobile = validateMobileNumber(input.countryCode, input.mobileNumber)
  const trustedMobile = validateMobileNumber(input.trustedCountryCode, input.trustedMobileNumber)
  if (!personalMobile.valid || !personalMobile.countryCode || !personalMobile.mobileNumber) {
    return { ok: false, error: personalMobile.error ?? 'Invalid personal mobile number.' }
  }
  if (!trustedMobile.valid || !trustedMobile.countryCode || !trustedMobile.mobileNumber) {
    return { ok: false, error: trustedMobile.error ?? 'Invalid trusted contact mobile number.' }
  }

  const state = loadAuthState()
  const duplicate = state.accounts.find(
    acc => !acc.isDemoAccount
      && acc.countryCode === personalMobile.countryCode
      && acc.mobileNumber === personalMobile.mobileNumber,
  )
  if (duplicate) {
    return {
      ok: false,
      error: 'An account with this mobile number already exists on this device. Please log in or switch accounts.',
    }
  }

  const trustedContacts: TrustedContact[] = [
    {
      id: generateId('contact'),
      name: input.trustedName.trim(),
      relationship: input.trustedRelationship.trim(),
      countryCode: trustedMobile.countryCode,
      mobileNumber: trustedMobile.mobileNumber,
    },
  ]

  const hasSecondary = Boolean(
    input.secondaryTrustedName?.trim()
    || input.secondaryTrustedRelationship?.trim()
    || input.secondaryTrustedMobileNumber?.trim()
    || input.secondaryTrustedCountryCode?.trim(),
  )
  if (hasSecondary) {
    const secondaryMobile = validateMobileNumber(
      input.secondaryTrustedCountryCode ?? '+91',
      input.secondaryTrustedMobileNumber ?? '',
    )
    if (!secondaryMobile.valid || !secondaryMobile.countryCode || !secondaryMobile.mobileNumber) {
      return { ok: false, error: secondaryMobile.error ?? 'Invalid 2nd trusted contact mobile number.' }
    }
    trustedContacts.push({
      id: generateId('contact'),
      name: (input.secondaryTrustedName ?? '').trim(),
      relationship: (input.secondaryTrustedRelationship ?? '').trim(),
      countryCode: secondaryMobile.countryCode,
      mobileNumber: secondaryMobile.mobileNumber,
    })
  }

  const pinSalt = generateSaltHex()
  const pinHash = await hashPin(input.pin, pinSalt)
  const now = Date.now()

  const account: UserAccount = {
    id: generateId('user'),
    fullName: input.fullName.trim(),
    countryCode: personalMobile.countryCode,
    mobileNumber: personalMobile.mobileNumber,
    trustedContacts,
    emergencyConsent: true,
    locationSharingEnabled: input.locationSharingEnabled ?? true,
    autoDemoBookingEnabled: input.autoDemoBookingEnabled ?? false,
    isDemoAccount: false,
    pinSalt,
    pinHash,
    failedAttempts: 0,
    createdAt: now,
    updatedAt: now,
  }

  saveAuthState({
    accounts: [...state.accounts, account],
    activeAccountId: account.id,
    sessionUnlockedAccountId: account.id,
  })

  return { ok: true, account }
}

export async function loginWithPin(accountId: string, pin: string): Promise<LoginResult> {
  const state = loadAuthState()
  const idx = state.accounts.findIndex(acc => acc.id === accountId)
  if (idx === -1) {
    return { ok: false, error: 'Selected account was not found on this device.' }
  }

  let target = state.accounts[idx]
  const now = Date.now()

  if (target.lockedUntilMs && now < target.lockedUntilMs) {
    const remainingSec = Math.max(1, Math.ceil((target.lockedUntilMs - now) / 1000))
    return {
      ok: false,
      error: `Too many incorrect PIN attempts. Try again in ${remainingSec}s.`,
      lockedRemainingSec: remainingSec,
    }
  }

  // Clear expired lock before evaluating this attempt
  if (target.lockedUntilMs && now >= target.lockedUntilMs) {
    target = { ...target, failedAttempts: 0, lockedUntilMs: undefined }
  }

  const pinCheck = validatePin(pin)
  if (!pinCheck.valid) {
    return { ok: false, error: pinCheck.error ?? 'Enter your 6-digit security PIN.' }
  }

  const matches = await verifyPinHash(pin, target.pinSalt, target.pinHash)
  if (!matches) {
    const nextAttempts = target.failedAttempts + 1
    const isNowLocked = nextAttempts >= PIN_LOCK_MAX_ATTEMPTS
    const lockedUntilMs = isNowLocked ? now + PIN_LOCK_DURATION_MS : undefined
    const updatedAccount: UserAccount = {
      ...target,
      failedAttempts: nextAttempts,
      lockedUntilMs,
      updatedAt: now,
    }
    const nextAccounts = state.accounts.map((acc, i) => (i === idx ? updatedAccount : acc))
    saveAuthState({
      accounts: nextAccounts,
      activeAccountId: state.activeAccountId,
      sessionUnlockedAccountId: state.sessionUnlockedAccountId,
    })

    if (isNowLocked) {
      const remainingSec = Math.ceil(PIN_LOCK_DURATION_MS / 1000)
      return {
        ok: false,
        error: `Too many incorrect PIN attempts. Account locked for ${remainingSec}s.`,
        lockedRemainingSec: remainingSec,
      }
    }

    const remainingAttempts = PIN_LOCK_MAX_ATTEMPTS - nextAttempts
    return {
      ok: false,
      error: `Incorrect PIN. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining before temporary lock.`,
    }
  }

  const unlockedAccount: UserAccount = {
    ...target,
    failedAttempts: 0,
    lockedUntilMs: undefined,
    updatedAt: now,
  }
  const nextAccounts = state.accounts.map((acc, i) => (i === idx ? unlockedAccount : acc))
  saveAuthState({
    accounts: nextAccounts,
    activeAccountId: unlockedAccount.id,
    sessionUnlockedAccountId: unlockedAccount.id,
  })

  return { ok: true, account: unlockedAccount }
}

function matchesAccountPhoneDigits(input: string, countryCode: string, mobileNumber: string): boolean {
  const digits = input.replace(/\D/g, '')
  const codeDigits = countryCode.replace(/\D/g, '')
  const localDigits = mobileNumber.replace(/\D/g, '')
  if (!digits || !localDigits) return false
  return digits === localDigits || digits === `${codeDigits}${localDigits}`
}

export async function recoverAccountPin(
  accountId: string,
  personalMobile: string,
  trustedMobile: string,
  newPin: string,
  confirmPin: string,
): Promise<AuthAccountResult> {
  const state = loadAuthState()
  const idx = state.accounts.findIndex(acc => acc.id === accountId)
  if (idx === -1) {
    return { ok: false, error: 'Account was not found on this device.' }
  }

  const account = state.accounts[idx]
  const primaryContact = account.trustedContacts[0]
  if (!primaryContact) {
    return { ok: false, error: 'No primary trusted contact is on file for device-local recovery.' }
  }

  const personalMatches = matchesAccountPhoneDigits(personalMobile, account.countryCode, account.mobileNumber)
  const trustedMatches = matchesAccountPhoneDigits(
    trustedMobile,
    primaryContact.countryCode,
    primaryContact.mobileNumber,
  )

  if (!personalMatches || !trustedMatches) {
    return {
      ok: false,
      error: 'Device-local verification failed: personal mobile and primary trusted contact number must match this account.',
    }
  }

  const pinCheck = validatePin(newPin)
  if (!pinCheck.valid) {
    return { ok: false, error: pinCheck.error ?? 'New PIN must be exactly 6 digits.' }
  }

  if (confirmPin !== newPin) {
    return { ok: false, error: 'PIN confirmation does not match.' }
  }

  const pinSalt = generateSaltHex()
  const pinHash = await hashPin(newPin, pinSalt)
  const now = Date.now()

  const updatedAccount: UserAccount = {
    ...account,
    pinSalt,
    pinHash,
    failedAttempts: 0,
    lockedUntilMs: undefined,
    updatedAt: now,
  }

  const nextAccounts = state.accounts.map((acc, i) => (i === idx ? updatedAccount : acc))
  saveAuthState({
    accounts: nextAccounts,
    activeAccountId: updatedAccount.id,
    sessionUnlockedAccountId: updatedAccount.id,
  })

  return { ok: true, account: updatedAccount }
}

export async function createOrEnterDemoAccount(demoCode?: string): Promise<AuthAccountResult> {
  if (demoCode !== undefined) {
    const trimmed = demoCode.trim()
    if (trimmed !== DEMO_ACCESS_CODE) {
      return {
        ok: false,
        error: trimmed.length !== 6 ? 'Enter the 6-digit demo code.' : 'That code is incorrect. Try 123456.',
      }
    }
  }

  const state = loadAuthState()
  const existing = state.accounts.find(acc => acc.isDemoAccount)
  const now = Date.now()

  if (existing) {
    const unlocked: UserAccount = {
      ...existing,
      failedAttempts: 0,
      lockedUntilMs: undefined,
      updatedAt: now,
    }
    const nextAccounts = state.accounts.map(acc => (acc.id === existing.id ? unlocked : acc))
    saveAuthState({
      accounts: nextAccounts,
      activeAccountId: unlocked.id,
      sessionUnlockedAccountId: unlocked.id,
    })
    return { ok: true, account: unlocked }
  }

  const pinSalt = generateSaltHex()
  const pinHash = await hashPin(DEMO_ACCESS_CODE, pinSalt)

  const demoAccount: UserAccount = {
    id: 'demo-local-account',
    fullName: 'Ananya Kulkarni',
    countryCode: '+91',
    mobileNumber: '9800000111',
    trustedContacts: [
      {
        id: 'demo-contact-1',
        name: 'Meera Kulkarni',
        relationship: 'Mother',
        countryCode: '+91',
        mobileNumber: '9800000222',
      },
    ],
    emergencyConsent: true,
    locationSharingEnabled: true,
    isDemoAccount: true,
    pinSalt,
    pinHash,
    failedAttempts: 0,
    createdAt: now,
    updatedAt: now,
  }

  saveAuthState({
    accounts: [...state.accounts, demoAccount],
    activeAccountId: demoAccount.id,
    sessionUnlockedAccountId: demoAccount.id,
  })

  return { ok: true, account: demoAccount }
}

export function updateAccountProfile(
  accountId: string,
  patch: {
    fullName?: string
    countryCode?: string
    mobileNumber?: string
    trustedContacts?: TrustedContact[]
    locationSharingEnabled?: boolean
    emergencyConsent?: boolean
    autoDemoBookingEnabled?: boolean
  },
): AuthAccountResult {
  const state = loadAuthState()
  const idx = state.accounts.findIndex(acc => acc.id === accountId)
  if (idx === -1) {
    return { ok: false, error: 'Account was not found on this device.' }
  }

  const current = state.accounts[idx]

  const nextFullName = patch.fullName !== undefined ? patch.fullName.trim() : current.fullName
  if (nextFullName.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' }
  }

  let nextCountryCode = current.countryCode
  let nextMobileNumber = current.mobileNumber
  if (patch.countryCode !== undefined || patch.mobileNumber !== undefined) {
    const mobileCheck = validateMobileNumber(
      patch.countryCode ?? current.countryCode,
      patch.mobileNumber ?? current.mobileNumber,
    )
    if (!mobileCheck.valid || !mobileCheck.countryCode || !mobileCheck.mobileNumber) {
      return { ok: false, error: mobileCheck.error ?? 'Invalid mobile number.' }
    }
    nextCountryCode = mobileCheck.countryCode
    nextMobileNumber = mobileCheck.mobileNumber
  }

  const nextConsent = patch.emergencyConsent ?? current.emergencyConsent
  let nextContacts = current.trustedContacts

  if (patch.trustedContacts !== undefined) {
    const validated: TrustedContact[] = []
    for (const contact of patch.trustedContacts) {
      if (contact.name.trim().length < 2) {
        return { ok: false, error: 'Each trusted contact must have a name of at least 2 characters.' }
      }
      if (!contact.relationship.trim()) {
        return { ok: false, error: 'Each trusted contact must include a relationship.' }
      }
      const contactMobile = validateMobileNumber(contact.countryCode, contact.mobileNumber)
      if (!contactMobile.valid || !contactMobile.countryCode || !contactMobile.mobileNumber) {
        return { ok: false, error: contactMobile.error ?? 'Invalid trusted contact mobile number.' }
      }
      validated.push({
        id: contact.id || generateId('contact'),
        name: contact.name.trim(),
        relationship: contact.relationship.trim(),
        countryCode: contactMobile.countryCode,
        mobileNumber: contactMobile.mobileNumber,
      })
    }
    nextContacts = validated
  }

  if (nextConsent && nextContacts.length === 0) {
    return {
      ok: false,
      error: 'Keep at least 1 trusted contact while emergency SOS consent is active.',
    }
  }

  const updatedAccount: UserAccount = {
    ...current,
    fullName: nextFullName,
    countryCode: nextCountryCode,
    mobileNumber: nextMobileNumber,
    trustedContacts: nextContacts,
    emergencyConsent: nextConsent,
    locationSharingEnabled: patch.locationSharingEnabled ?? current.locationSharingEnabled,
    autoDemoBookingEnabled: patch.autoDemoBookingEnabled ?? current.autoDemoBookingEnabled ?? false,
    updatedAt: Date.now(),
  }

  const nextAccounts = state.accounts.map((acc, i) => (i === idx ? updatedAccount : acc))
  saveAuthState({
    accounts: nextAccounts,
    activeAccountId: state.activeAccountId,
    sessionUnlockedAccountId: state.sessionUnlockedAccountId,
  })

  return { ok: true, account: updatedAccount }
}

export async function changeAccountPin(
  accountId: string,
  currentPin: string,
  newPin: string,
  confirmPin: string,
): Promise<AuthAccountResult> {
  const state = loadAuthState()
  const idx = state.accounts.findIndex(acc => acc.id === accountId)
  if (idx === -1) {
    return { ok: false, error: 'Account was not found on this device.' }
  }

  const account = state.accounts[idx]
  const currentCheck = validatePin(currentPin)
  if (!currentCheck.valid) {
    return { ok: false, error: 'Enter your current 6-digit PIN.' }
  }

  const matches = await verifyPinHash(currentPin, account.pinSalt, account.pinHash)
  if (!matches) {
    return { ok: false, error: 'Current PIN is incorrect.' }
  }

  const newPinCheck = validatePin(newPin)
  if (!newPinCheck.valid) {
    return { ok: false, error: newPinCheck.error ?? 'New PIN must be exactly 6 digits.' }
  }

  if (confirmPin !== newPin) {
    return { ok: false, error: 'New PIN confirmation does not match.' }
  }

  const pinSalt = generateSaltHex()
  const pinHash = await hashPin(newPin, pinSalt)

  const updatedAccount: UserAccount = {
    ...account,
    pinSalt,
    pinHash,
    failedAttempts: 0,
    lockedUntilMs: undefined,
    updatedAt: Date.now(),
  }

  const nextAccounts = state.accounts.map((acc, i) => (i === idx ? updatedAccount : acc))
  saveAuthState({
    accounts: nextAccounts,
    activeAccountId: state.activeAccountId,
    sessionUnlockedAccountId: state.sessionUnlockedAccountId,
  })

  return { ok: true, account: updatedAccount }
}

export function deleteAccountRecords(accountId: string): void {
  const state = loadAuthState()
  const remaining = state.accounts.filter(acc => acc.id !== accountId)

  let nextActiveId = state.activeAccountId
  if (nextActiveId === accountId) {
    const preferred = remaining.find(acc => !acc.isDemoAccount) ?? remaining[0] ?? null
    nextActiveId = preferred ? preferred.id : null
  }

  const nextSessionId = state.sessionUnlockedAccountId === accountId ? null : state.sessionUnlockedAccountId

  saveAuthState({
    accounts: remaining,
    activeAccountId: nextActiveId,
    sessionUnlockedAccountId: nextSessionId,
  })
}

export function lockSession(): void {
  const state = loadAuthState()
  saveAuthState({
    accounts: state.accounts,
    activeAccountId: state.activeAccountId,
    sessionUnlockedAccountId: null,
  })
}

export function switchAccount(accountId: string | null): void {
  const state = loadAuthState()
  const exists = accountId ? state.accounts.some(acc => acc.id === accountId) : false
  saveAuthState({
    accounts: state.accounts,
    activeAccountId: exists ? accountId : null,
    sessionUnlockedAccountId: null,
  })
}
