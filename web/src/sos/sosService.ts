import type { UserAccount } from '../auth/authTypes'
import { haversineMetres, type EmergencyFacility } from '../safety-intelligence/service'
import type {
  CapturedLocation,
  EmergencyContactCardData,
  LocationPermissionStatus,
  ReadinessCheckResult,
} from './sosTypes'

/** Central Pune corridor reference used ONLY when live GPS is unavailable, always labeled explicitly. */
export const PUNE_CORRIDOR_CENTER: Readonly<{ lat: number; lon: number }> = {
  lat: 18.5289,
  lon: 73.8744,
}

export const VERIFIED_PUBLIC_HELPLINES = [
  {
    id: 'helpline-112',
    category: 'NATIONAL_EMERGENCY' as const,
    categoryLabel: 'National Emergency Response',
    name: 'National Emergency Response (112)',
    phoneNumber: '112',
    phoneVerified: true,
    phoneStatusNote: 'Verified official public emergency number (India) — opens your phone dialer',
  },
  {
    id: 'helpline-1091',
    category: 'WOMENS_HELPLINE' as const,
    categoryLabel: "Pune Women's Helpline",
    name: "Pune Women's Helpline (1091)",
    phoneNumber: '1091',
    phoneVerified: true,
    phoneStatusNote: 'Verified official public emergency helpline (Pune / India) — opens your phone dialer',
  },
  {
    id: 'helpline-108',
    category: 'AMBULANCE' as const,
    categoryLabel: 'Ambulance Assistance',
    name: 'National Ambulance Service (108)',
    phoneNumber: '108',
    phoneVerified: true,
    phoneStatusNote: 'Verified official emergency ambulance helpline (India) — opens your phone dialer',
  },
] as const

export function formatPhoneDisplay(countryCode?: string, mobileNumber?: string): string {
  const num = mobileNumber?.trim() ?? ''
  if (!num) return ''
  const cc = countryCode?.trim() ?? ''
  if (!cc || num.startsWith('+')) return num
  return `${cc} ${num}`
}

export function formatTimestamp(tsMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date(tsMs))
  } catch {
    return new Date(tsMs).toISOString()
  }
}

export function buildMapsDirectionsUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
}

export function buildMapsLocationUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`
}

export function requestRealLocation(): Promise<
  | { ok: true; location: CapturedLocation }
  | { ok: false; permission: LocationPermissionStatus; error: string }
> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({
      ok: false,
      permission: 'UNAVAILABLE',
      error: 'Geolocation is unavailable on this browser or device.',
    })
  }

  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        const accuracyM = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null
        const capturedAt = Number.isFinite(pos.timestamp) && pos.timestamp > 0 ? pos.timestamp : Date.now()
        resolve({
          ok: true,
          location: {
            lat,
            lon,
            accuracyM,
            capturedAt,
            mapsUrl: buildMapsLocationUrl(lat, lon),
          },
        })
      },
      err => {
        if (err.code === 1) {
          resolve({
            ok: false,
            permission: 'DENIED',
            error: 'Location permission was denied. Distress message will be generated without GPS coordinates.',
          })
          return
        }
        if (err.code === 3) {
          resolve({
            ok: false,
            permission: 'UNAVAILABLE',
            error: 'GPS location request timed out. Distress message will be generated without GPS coordinates.',
          })
          return
        }
        resolve({
          ok: false,
          permission: 'UNAVAILABLE',
          error: 'Current GPS location is unavailable. Distress message will be generated without coordinates.',
        })
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 15000,
      },
    )
  })
}

export function buildDistressMessage(
  account: UserAccount | null,
  location: CapturedLocation | null,
  locationStatus: LocationPermissionStatus,
): string {
  const userName = account?.fullName?.trim() || 'Unregistered Raasta user'
  const userContact = account ? formatPhoneDisplay(account.countryCode, account.mobileNumber) || 'Not registered' : 'Not registered'

  const hasValidLocation =
    location !== null
    && locationStatus !== 'DENIED'
    && locationStatus !== 'UNAVAILABLE'
    && Number.isFinite(location.lat)
    && Number.isFinite(location.lon)
  const locationLine = hasValidLocation
    ? location.mapsUrl || buildMapsLocationUrl(location.lat, location.lon)
    : 'Unavailable (location permission denied / GPS unavailable)'

  const accuracyLine = hasValidLocation && location.accuracyM !== null && Number.isFinite(location.accuracyM)
    ? `±${Math.round(location.accuracyM)} m`
    : 'Unavailable'

  const capturedAtLine = hasValidLocation && Number.isFinite(location.capturedAt)
    ? formatTimestamp(location.capturedAt)
    : 'Unavailable'

  return [
    'URGENT: I need help. I may be in danger and may not be able to speak.',
    '',
    `Name: ${userName}`,
    '',
    `Contact: ${userContact}`,
    '',
    `Current location: ${locationLine}`,
    '',
    `Location accuracy: ${accuracyLine}`,
    '',
    `Location captured at: ${capturedAtLine}`,
    '',
    'Please contact emergency services if necessary and reach me as soon as possible.',
    '',
    'Sent through Raasta SOS.',
  ].join('\n')
}

function findNearestFacilityByKind(
  facilities: EmergencyFacility[],
  kind: EmergencyFacility['kind'],
  refCoords: { lat: number; lon: number },
): (EmergencyFacility & { distanceM: number }) | null {
  let nearest: (EmergencyFacility & { distanceM: number }) | null = null
  for (const fac of facilities) {
    if (fac.kind !== kind) continue
    const distanceM = Math.round(haversineMetres(refCoords.lat, refCoords.lon, fac.lat, fac.lon))
    if (!nearest || distanceM < nearest.distanceM) {
      nearest = { ...fac, distanceM }
    }
  }
  return nearest
}

function buildFacilityCard(
  fac: EmergencyFacility & { distanceM: number },
  category: 'POLICE_STATION' | 'HOSPITAL',
  categoryLabel: string,
  hasLiveCoords: boolean,
): EmergencyContactCardData {
  // OSM snapshots do not carry verified phone numbers; never invent one.
  const maybePhone = (fac as EmergencyFacility & { phone?: string }).phone?.trim() || null
  const distanceContext = hasLiveCoords
    ? 'Phone unavailable in OSM snapshot'
    : 'Phone unavailable in OSM snapshot · Distance from Pune corridor center (live GPS unavailable)'

  return {
    id: `facility-${fac.id}`,
    category,
    categoryLabel,
    name: fac.name,
    phoneNumber: maybePhone,
    phoneVerified: Boolean(maybePhone),
    phoneStatusNote: maybePhone ? 'Reported in facility record' : distanceContext,
    distanceM: fac.distanceM,
    lat: fac.lat,
    lon: fac.lon,
    directionsUrl: buildMapsDirectionsUrl(fac.lat, fac.lon),
  }
}

export function buildEmergencyContacts(
  account: UserAccount | null,
  facilities: EmergencyFacility[],
  coords: { lat: number; lon: number } | null,
): {
  cards: EmergencyContactCardData[]
  nearestPolice: (EmergencyFacility & { distanceM: number }) | null
  nearestHospital: (EmergencyFacility & { distanceM: number }) | null
} {
  const cards: EmergencyContactCardData[] = VERIFIED_PUBLIC_HELPLINES.map(item => ({
    id: item.id,
    category: item.category,
    categoryLabel: item.categoryLabel,
    name: item.name,
    phoneNumber: item.phoneNumber,
    phoneVerified: item.phoneVerified,
    phoneStatusNote: item.phoneStatusNote,
  }))

  if (account && account.emergencyConsent !== false && Array.isArray(account.trustedContacts)) {
    for (const contact of account.trustedContacts) {
      const displayNumber = formatPhoneDisplay(contact.countryCode, contact.mobileNumber)
      if (!displayNumber) continue
      cards.push({
        id: `trusted-${contact.id}`,
        category: 'TRUSTED_FAMILY',
        categoryLabel: 'Trusted Family Member',
        name: contact.name,
        relationship: contact.relationship,
        phoneNumber: displayNumber,
        phoneVerified: true,
        phoneStatusNote: `Registered trusted contact (${contact.relationship}) — opens your phone dialer / SMS`,
      })
    }
  }

  const hasLiveCoords = coords !== null && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)
  const refCoords = hasLiveCoords ? coords : PUNE_CORRIDOR_CENTER

  const nearestPolice = findNearestFacilityByKind(facilities, 'police', refCoords)
  const nearestHospital = findNearestFacilityByKind(facilities, 'hospital', refCoords)

  if (nearestPolice) {
    cards.push(buildFacilityCard(nearestPolice, 'POLICE_STATION', 'Nearest Police Station (OSM)', hasLiveCoords))
  }
  if (nearestHospital) {
    cards.push(buildFacilityCard(nearestHospital, 'HOSPITAL', 'Nearest Hospital (OSM)', hasLiveCoords))
  }

  return { cards, nearestPolice, nearestHospital }
}

export function buildSmsHref(phoneWithCountryCode: string, body: string): string {
  const cleaned = phoneWithCountryCode.trim().replace(/[^\d+]/g, '')
  const encodedBody = encodeURIComponent(body)
  return cleaned ? `sms:${cleaned}?body=${encodedBody}` : `sms:?body=${encodedBody}`
}

export function buildWhatsAppHref(phoneWithCountryCode: string, body: string): string {
  const digits = phoneWithCountryCode.replace(/\D/g, '')
  const encodedBody = encodeURIComponent(body)
  return digits ? `https://wa.me/${digits}?text=${encodedBody}` : `https://wa.me/?text=${encodedBody}`
}

export function evaluateEmergencyReadiness(
  account: UserAccount | null,
  locationStatus: LocationPermissionStatus,
  online: boolean,
  facilities: EmergencyFacility[],
): ReadinessCheckResult {
  const hasTrustedContact = Boolean(
    account
      && Array.isArray(account.trustedContacts)
      && account.trustedContacts.some(c => c.name.trim().length > 0 && c.mobileNumber.trim().length > 0),
  )
  const hasEmergencyConsent = Boolean(account?.emergencyConsent)
  const locationSharingEnabled = Boolean(account?.locationSharingEnabled)
  const nearbyPoliceAvailable = facilities.some(f => f.kind === 'police')
  const nearbyMedicalAvailable = facilities.some(f => f.kind === 'hospital' || f.kind === 'clinic')

  const warnings: string[] = []
  if (!account) {
    warnings.push('No Raasta user profile is active. Sign in or register to attach your name and trusted family contact to SOS alerts.')
  } else {
    if (!hasTrustedContact) {
      warnings.push('No trusted family contact is registered. Add a contact so Silent SOS can prepare prefilled SMS and WhatsApp alerts.')
    }
    if (!hasEmergencyConsent) {
      warnings.push('Emergency contact consent is currently disabled in your profile; trusted contact cards are hidden until enabled.')
    }
  }

  if (locationStatus === 'DENIED') {
    warnings.push('Location permission is denied. SOS messages will be generated without live GPS coordinates.')
  } else if (locationStatus === 'UNAVAILABLE') {
    warnings.push('Live GPS is currently unavailable. SOS messages will omit coordinates rather than estimating them.')
  } else if (locationStatus === 'UNKNOWN') {
    warnings.push('Live GPS has not been checked yet on this session. Tap Check GPS or trigger SOS to request device coordinates.')
  }

  if (account && !locationSharingEnabled) {
    warnings.push('Location sharing preference is turned off in profile settings; GPS is only requested when you explicitly activate SOS.')
  }
  if (!online) {
    warnings.push('You appear to be offline. Cellular calls (112/1091/108) and SMS still work, while WhatsApp and Google Maps links require internet.')
  }
  if (!nearbyPoliceAvailable) {
    warnings.push('No mapped police facilities are loaded from the offline OSM snapshot.')
  }
  if (!nearbyMedicalAvailable) {
    warnings.push('No mapped hospital or clinic facilities are loaded from the offline OSM snapshot.')
  }

  const overallReady =
    hasTrustedContact
    && hasEmergencyConsent
    && locationStatus === 'GRANTED'
    && nearbyPoliceAvailable
    && nearbyMedicalAvailable

  return {
    hasTrustedContact,
    hasEmergencyConsent,
    locationPermission: locationStatus,
    locationSharingEnabled,
    online,
    nearbyPoliceAvailable,
    nearbyMedicalAvailable,
    warnings,
    overallReady,
  }
}
