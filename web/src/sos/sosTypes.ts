import type { EmergencyFacility } from '../safety-intelligence/service'

export type SosSessionStatus = 'IDLE' | 'ACTIVE' | 'SILENT_ACTIVE' | 'CANCELLED' | 'MARKED_SAFE'

export type LocationPermissionStatus = 'UNKNOWN' | 'GRANTED' | 'DENIED' | 'UNAVAILABLE'

export interface CapturedLocation {
  lat: number
  lon: number
  accuracyM: number | null
  capturedAt: number
  mapsUrl: string
}

export interface EmergencyContactCardData {
  id: string
  category: 'NATIONAL_EMERGENCY' | 'WOMENS_HELPLINE' | 'AMBULANCE' | 'TRUSTED_FAMILY' | 'POLICE_STATION' | 'HOSPITAL'
  categoryLabel: string
  name: string
  relationship?: string
  phoneNumber: string | null
  phoneVerified: boolean
  phoneStatusNote: string
  distanceM?: number
  lat?: number
  lon?: number
  directionsUrl?: string
}

export interface ReadinessCheckResult {
  hasTrustedContact: boolean
  hasEmergencyConsent: boolean
  locationPermission: LocationPermissionStatus
  locationSharingEnabled: boolean
  online: boolean
  nearbyPoliceAvailable: boolean
  nearbyMedicalAvailable: boolean
  warnings: string[]
  overallReady: boolean
}

export interface SosSessionState {
  status: SosSessionStatus
  startedAt: number | null
  lastLocation: CapturedLocation | null
  locationStatus: LocationPermissionStatus
  locationError?: string
  lastConfirmedAction?: string
  lastActionAt?: number
  simulationMode: boolean
  updateCount: number
  nearestPolice: (EmergencyFacility & { distanceM: number }) | null
  nearestHospital: (EmergencyFacility & { distanceM: number }) | null
}
