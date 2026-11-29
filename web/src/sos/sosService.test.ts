import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UserAccount } from '../auth/authTypes'
import type { EmergencyFacility } from '../safety-intelligence/service'
import {
  buildDistressMessage,
  buildEmergencyContacts,
  buildSmsHref,
  buildWhatsAppHref,
  evaluateEmergencyReadiness,
  requestRealLocation,
} from './sosService'
import type { CapturedLocation } from './sosTypes'

const sampleAccount: UserAccount = {
  id: 'user-1',
  fullName: 'Ananya Deshmukh',
  countryCode: '+91',
  mobileNumber: '9823011223',
  trustedContacts: [
    {
      id: 'tc-1',
      name: 'Meera Deshmukh',
      relationship: 'Mother',
      countryCode: '+91',
      mobileNumber: '9823099887',
    },
  ],
  emergencyConsent: true,
  locationSharingEnabled: true,
  isDemoAccount: false,
  pinSalt: 'salt',
  pinHash: 'hash',
  failedAttempts: 0,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
}

const sampleFacilities: EmergencyFacility[] = [
  {
    id: 'osm-poi-57',
    kind: 'police',
    name: 'Police Facility (OSM)',
    lat: 18.524425,
    lon: 73.878856,
    is24x7: true,
    source: 'osm_overpass_snapshot',
  },
  {
    id: 'osm-poi-75',
    kind: 'hospital',
    name: 'Hospital (OSM)',
    lat: 18.525143,
    lon: 73.869566,
    is24x7: true,
    source: 'osm_overpass_snapshot',
  },
]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sosService', () => {
  it('includes verified 112, 1091, and 108 emergency contact cards', () => {
    const { cards } = buildEmergencyContacts(null, sampleFacilities, { lat: 18.5289, lon: 73.8744 })
    const c112 = cards.find(c => c.category === 'NATIONAL_EMERGENCY')
    const c1091 = cards.find(c => c.category === 'WOMENS_HELPLINE')
    const c108 = cards.find(c => c.category === 'AMBULANCE')

    expect(c112?.phoneNumber).toBe('112')
    expect(c112?.phoneVerified).toBe(true)
    expect(c1091?.phoneNumber).toBe('1091')
    expect(c1091?.phoneVerified).toBe(true)
    expect(c108?.phoneNumber).toBe('108')
    expect(c108?.phoneVerified).toBe(true)
  })

  it('includes trusted family contact card when registered with emergency consent and hides it when consent is false', () => {
    const withConsent = buildEmergencyContacts(sampleAccount, sampleFacilities, null)
    const trustedCard = withConsent.cards.find(c => c.category === 'TRUSTED_FAMILY')
    expect(trustedCard).toBeDefined()
    expect(trustedCard?.name).toBe('Meera Deshmukh')
    expect(trustedCard?.relationship).toBe('Mother')
    expect(trustedCard?.phoneNumber).toBe('+91 9823099887')

    const withoutConsent = buildEmergencyContacts(
      { ...sampleAccount, emergencyConsent: false },
      sampleFacilities,
      null,
    )
    expect(withoutConsent.cards.find(c => c.category === 'TRUSTED_FAMILY')).toBeUndefined()
  })

  it('includes nearest police and hospital cards without fabricating phone numbers', () => {
    const { cards, nearestPolice, nearestHospital } = buildEmergencyContacts(
      sampleAccount,
      sampleFacilities,
      { lat: 18.5289, lon: 73.8744 },
    )

    const policeCard = cards.find(c => c.category === 'POLICE_STATION')
    const hospitalCard = cards.find(c => c.category === 'HOSPITAL')

    expect(nearestPolice?.id).toBe('osm-poi-57')
    expect(nearestHospital?.id).toBe('osm-poi-75')
    expect(policeCard?.phoneNumber).toBeNull()
    expect(policeCard?.phoneVerified).toBe(false)
    expect(policeCard?.phoneStatusNote).toContain('Phone unavailable in OSM snapshot')
    expect(policeCard?.directionsUrl).toBe('https://www.google.com/maps/dir/?api=1&destination=18.524425,73.878856')

    expect(hospitalCard?.phoneNumber).toBeNull()
    expect(hospitalCard?.phoneVerified).toBe(false)
    expect(hospitalCard?.phoneStatusNote).toContain('Phone unavailable in OSM snapshot')
    expect(hospitalCard?.directionsUrl).toBe('https://www.google.com/maps/dir/?api=1&destination=18.525143,73.869566')

    // When live GPS coords are null, distance note explicitly references Pune corridor center
    const fallback = buildEmergencyContacts(sampleAccount, sampleFacilities, null)
    const fallbackPolice = fallback.cards.find(c => c.category === 'POLICE_STATION')
    expect(fallbackPolice?.phoneStatusNote).toContain('Distance from Pune corridor center (live GPS unavailable)')
  })

  it('generates exact distress message with GPS location, accuracy, and timestamp', () => {
    const captured: CapturedLocation = {
      lat: 18.52043,
      lon: 73.856744,
      accuracyM: 18,
      capturedAt: 1_732_800_000_000,
      mapsUrl: 'https://www.google.com/maps?q=18.520430,73.856744',
    }

    const msg = buildDistressMessage(sampleAccount, captured, 'GRANTED')

    expect(msg).toContain('URGENT: I need help. I may be in danger and may not be able to speak.')
    expect(msg).toContain('Name: Ananya Deshmukh')
    expect(msg).toContain('Contact: +91 9823011223')
    expect(msg).toContain('Current location: https://www.google.com/maps?q=18.520430,73.856744')
    expect(msg).toContain('Location accuracy: ±18 m')
    expect(msg).not.toContain('Location captured at: Unavailable')
    expect(msg).toContain('Sent through Raasta SOS.')
  })

  it('generates honest distress message without fabricated coordinates when location is denied or unavailable', () => {
    const msg = buildDistressMessage(null, null, 'DENIED')

    expect(msg).toContain('Name: Unregistered Raasta user')
    expect(msg).toContain('Contact: Not registered')
    expect(msg).toContain('Current location: Unavailable (location permission denied / GPS unavailable)')
    expect(msg).toContain('Location accuracy: Unavailable')
    expect(msg).toContain('Location captured at: Unavailable')
    expect(msg).not.toMatch(/18\.\d+/)
    expect(msg).not.toMatch(/73\.\d+/)
  })

  it('encodes SMS and WhatsApp composer URLs properly', () => {
    const body = 'URGENT: Help!\nLocation: https://www.google.com/maps?q=18.52,73.85'
    const smsHref = buildSmsHref('+91 98230-99887', body)
    const waHref = buildWhatsAppHref('+91 98230-99887', body)

    expect(smsHref).toBe(`sms:+919823099887?body=${encodeURIComponent(body)}`)
    expect(waHref).toBe(`https://wa.me/919823099887?text=${encodeURIComponent(body)}`)
  })

  it('evaluates emergency readiness honestly when trusted contact or location is missing/denied', () => {
    const noContact = evaluateEmergencyReadiness(
      { ...sampleAccount, trustedContacts: [] },
      'DENIED',
      false,
      sampleFacilities,
    )

    expect(noContact.hasTrustedContact).toBe(false)
    expect(noContact.locationPermission).toBe('DENIED')
    expect(noContact.online).toBe(false)
    expect(noContact.nearbyPoliceAvailable).toBe(true)
    expect(noContact.nearbyMedicalAvailable).toBe(true)
    expect(noContact.overallReady).toBe(false)
    expect(noContact.warnings.some(w => w.includes('trusted family contact'))).toBe(true)
    expect(noContact.warnings.some(w => w.includes('Location permission is denied'))).toBe(true)
    expect(noContact.warnings.some(w => w.includes('offline'))).toBe(true)

    const ready = evaluateEmergencyReadiness(sampleAccount, 'GRANTED', true, sampleFacilities)
    expect(ready.overallReady).toBe(true)
    expect(ready.warnings).toHaveLength(0)
  })

  it('handles requestRealLocation success and permission denied errors cleanly', async () => {
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (
          success: (pos: GeolocationPosition) => void,
          _error: (err: GeolocationPositionError) => void,
          options?: PositionOptions,
        ) => {
          expect(options).toEqual({ enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 })
          success({
            coords: {
              latitude: 18.531,
              longitude: 73.844,
              accuracy: 14.4,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: 1_732_800_000_000,
            toJSON: () => ({}),
          } as GeolocationPosition)
        },
      },
    })

    const okRes = await requestRealLocation()
    expect(okRes.ok).toBe(true)
    if (okRes.ok) {
      expect(okRes.location.lat).toBe(18.531)
      expect(okRes.location.lon).toBe(73.844)
      expect(okRes.location.accuracyM).toBe(14)
      expect(okRes.location.mapsUrl).toBe('https://www.google.com/maps?q=18.531000,73.844000')
    }

    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (
          _success: (pos: GeolocationPosition) => void,
          error: (err: GeolocationPositionError) => void,
        ) => {
          error({ code: 1, message: 'User denied Geolocation' } as GeolocationPositionError)
        },
      },
    })

    const deniedRes = await requestRealLocation()
    expect(deniedRes.ok).toBe(false)
    if (!deniedRes.ok) {
      expect(deniedRes.permission).toBe('DENIED')
    }
  })
})
