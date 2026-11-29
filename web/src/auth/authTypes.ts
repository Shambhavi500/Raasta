export interface TrustedContact {
  id: string
  name: string
  relationship: string
  countryCode: string
  mobileNumber: string
}

export interface UserAccount {
  id: string
  fullName: string
  countryCode: string
  mobileNumber: string
  trustedContacts: TrustedContact[]
  emergencyConsent: boolean
  locationSharingEnabled: boolean
  autoDemoBookingEnabled?: boolean
  isDemoAccount: boolean
  /** Device-local salted PBKDF2/SHA-256 PIN hash; never stores raw PIN. */
  pinSalt: string
  pinHash: string
  failedAttempts: number
  lockedUntilMs?: number
  createdAt: number
  updatedAt: number
}

export interface AuthStateSnapshot {
  accounts: UserAccount[]
  activeAccountId: string | null
  sessionUnlockedAccountId: string | null
}

export interface RegistrationInput {
  fullName: string
  countryCode: string
  mobileNumber: string
  trustedName: string
  trustedRelationship: string
  trustedCountryCode: string
  trustedMobileNumber: string
  secondaryTrustedName?: string
  secondaryTrustedRelationship?: string
  secondaryTrustedCountryCode?: string
  secondaryTrustedMobileNumber?: string
  pin: string
  confirmPin: string
  emergencyConsent: boolean
  locationSharingEnabled?: boolean
  autoDemoBookingEnabled?: boolean
}
