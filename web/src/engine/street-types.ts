import type { Journey, LatLon } from './model'

export interface Exposure {
  score: number
  lengthM: number
  riskM: number
  busyM: number
  darkM: number
  longestGapM: number
  openPlaces: number
  helpPoints: number
  cameras: number
}

export interface JourneyRoutes {
  shortest: Journey
  safest: Journey
  shortestExposure: Exposure
  safestExposure: Exposure
  shortestShapes: (LatLon[] | null)[]
  safestShapes: (LatLon[] | null)[]
  changedLegs: number
}

export const placeKinds = [
  'SHOP', 'FOOD', 'BANK', 'PHARMACY', 'CLINIC', 'CINEMA', 'MARKETPLACE', 'HOSPITAL', 'FUEL', 'POLICE', 'ATM', 'TRANSIT',
] as const

export interface NearbyPlace {
  kind: typeof placeKinds[number]
  at: LatLon
  distanceM: number
}

export interface ActivityHeatSpot {
  at: LatLon
  radiusM: number
  intensity: number
  openPlaces: number
}

export interface CustomPathResult {
  points: LatLon[]
  snappedWaypoints: LatLon[]
  segments: {
    from: LatLon
    to: LatLon
    points: LatLon[]
    lengthM: number
    snapped: boolean
  }[]
  totalDistanceM: number
  isRoadNetworkValidated: boolean
  snappedSegmentCount: number
  totalSegmentCount: number
  streetIndicators: {
    openPlaces: number
    helpPoints: number
    cameras: number
    darkM: number
    longestGapM: number
  }
}

export type StreetRequest =
  | { type: 'journey'; journey: Journey; compare: boolean }
  | { type: 'places'; at: LatLon; minute: number }
  | { type: 'activity'; minute: number }
  | { type: 'custom-path'; waypoints: LatLon[]; minute: number; mode?: 'WALK' | 'DRIVE'; anchorLastToPoint?: boolean }

export interface StreetResponse {
  id: number
  result: JourneyRoutes | NearbyPlace[] | { spots: ActivityHeatSpot[] } | CustomPathResult | null
}
