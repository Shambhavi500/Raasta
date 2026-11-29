import corridorData from '@raasta-assets/corridor.json'

export type Mode = 'WALK' | 'BUS' | 'METRO' | 'AUTO'
export type Basis = 'TIMETABLE' | 'OFFICIAL_FARE' | 'REPORTED' | 'ESTIMATE' | 'MAP_ROUTE'
export type JourneyKind = 'BUS_METRO' | 'AUTO_METRO' | 'AUTO_DIRECT' | 'METRO'
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW'
export type Goal = 'TIME' | 'COST' | 'CONVENIENCE' | 'ACCESSIBILITY'
export type Highlight = 'FASTEST' | 'CHEAPEST' | 'LEAST_WAITING' | 'FEWEST_CHANGES'
export type Condition =
  | 'BUS_LATE_OR_MISSING' | 'MISSED_CONNECTION' | 'CROWDED'
  | 'POOR_LIGHTING' | 'FOOTPATH_PROBLEM' | 'FELT_UNSAFE'

export type Caution =
  | { type: 'TIMETABLE_ENDS'; route: string; lastDeparture?: string }
  | { type: 'BUS_FARE_UNKNOWN' | 'FAILED_ROUTE_MAY_REPEAT'; route: string }
  | { type: 'METRO_LAST_TRAIN_UNCERTAIN' | 'AUTO_AVAILABILITY_UNKNOWN' | 'AUTO_NIGHT_SURCHARGE' | 'AUTO_DISTANCE_ESTIMATED' }

export interface Leg {
  mode: Mode
  from: string
  to: string
  route?: string
  startMin: number
  endMin: number
  waitMin: number
  moveMin: number
  distanceM?: number
  fare: number
  timeBasis: Basis
  fareBasis?: Basis
}

export interface Journey {
  kind: JourneyKind
  busRoute?: string
  legs: Leg[]
  cautions: Caution[]
  uncertainty: number
  retriesFailedRoute: boolean
  departMin: number
  arriveMin: number
  totalMin: number
  fare: number
  waitMin: number
  walkM: number
  transfers: number
  confidence: Confidence
}

export interface Unavailable {
  kind: JourneyKind
  busRoute?: string
  metroOpensAt: string
  metroClosesBy: string
}

export interface TravelPreferences {
  goals: Goal[]
  safetyAware: boolean
  avoidLongWalks: boolean
  considerReports?: boolean
}

export const defaultPreferences: TravelPreferences = {
  goals: ['TIME'],
  safetyAware: false,
  avoidLongWalks: false,
  considerReports: true,
}

export interface Evidence {
  condition: Condition
  place: string
  route?: string
}

export interface RankedJourney {
  journey: Journey
  score: number
  highlights: Highlight[]
}

export interface PlanResult {
  ranked: RankedJourney[]
  unavailable: Unavailable[]
}

export interface LatLon {
  lat: number
  lon: number
}

export interface Place extends LatLon {
  name: string
}

export interface Source {
  id: string
  title: string
  url: string
  retrieved: string
  note: string
}

export interface BusAccess {
  type: 'bus'
  route: string
  routeName: string
  boardStop: Place
  alightStop: Place
  rideKm: number
  rideMin: number
  departures: string[]
  medianHeadwayMin?: number | null
  walkToStopM: number
  walkToStopMin: number
  walkToStationM: number
  walkToStationMin: number
}

export interface AutoRide {
  km: number
  freeFlowMin: number
}

export interface AutoAccess extends AutoRide {
  // Recovery point auto rides have no discriminator in the bundled data.
  type?: 'auto'
}

export interface AutoFare {
  baseFare: number
  baseKm: number
  perKm: number
  nightSurchargePercent: number
  nightStart: string
  nightEnd: string
}

export interface FareSlab {
  upToKm: number
  fare: number
}

export type AccessOption = BusAccess | AutoAccess

export interface Origin extends Place {
  id: string
  accessToMetro: AccessOption[]
}

export interface Destination extends Place {
  id: string
  metroStation: string
  walkFromStationM: number
  walkFromStationMin: number
}

export interface RecoveryPoint extends Place {
  id: string
  routes: string[]
  walksToStops: { to: string; m: number; min: number }[]
  autoToTransfer: AutoAccess
  autoToDestinations: (AutoRide & { destination: string })[]
}

export interface Corridor {
  corridor: string
  generatedOn: string
  sources: Source[]
  fares: { pmpmlFareSlabs: FareSlab[]; autoFare: AutoFare }
  metro: {
    line: string
    transferStation: string
    stations: (Place & { kmFromRamwadi: number; fareFromRamwadi: number })[]
    service: {
      firstTrain: string
      lastTrainEarliest: string
      lastTrainLatest: string
      headwayPeakMin: number
      headwayOffPeakMin: number
      peakWindows: string[][]
    }
  }
  assumptions: {
    metroAvgSpeedKmh: number
    stationEntryMin: number
    autoAvgSpeedKmh: number
    autoPickupWaitMin: number
  }
  origins: Origin[]
  destinations: Destination[]
  autoDirect: (AutoRide & { origin: string; destination: string })[]
  recoveryPoints: RecoveryPoint[]
}

export const corridor = corridorData as Corridor

export function journeyWithLegs(
  identity: Pick<Journey, 'kind' | 'busRoute' | 'cautions' | 'uncertainty' | 'retriesFailedRoute'>,
  legs: Leg[],
): Journey {
  const { uncertainty } = identity
  const departMin = legs[0].startMin
  const arriveMin = legs[legs.length - 1].endMin
  return {
    kind: identity.kind,
    busRoute: identity.busRoute,
    cautions: identity.cautions,
    uncertainty,
    retriesFailedRoute: identity.retriesFailedRoute,
    legs,
    departMin,
    arriveMin,
    totalMin: arriveMin - departMin,
    fare: legs.reduce((sum, leg) => sum + leg.fare, 0),
    waitMin: legs.reduce((sum, leg) => sum + leg.waitMin, 0),
    walkM: legs.reduce((sum, leg) => sum + (leg.mode === 'WALK' ? (leg.distanceM ?? 0) : 0), 0),
    transfers: Math.max(0, legs.filter(leg => leg.mode !== 'WALK').length - 1),
    confidence: uncertainty < 0.25 ? 'HIGH' : uncertainty < 0.6 ? 'MEDIUM' : 'LOW',
  }
}

export function routeLabel(journey: Journey): string {
  switch (journey.kind) {
    case 'BUS_METRO': return `Bus ${journey.busRoute} + Metro`
    case 'AUTO_METRO': return 'Auto + Metro'
    case 'AUTO_DIRECT': return 'Auto all the way'
    case 'METRO': return 'Next Metro'
  }
}

export function cautionLabel(caution: Caution): string {
  switch (caution.type) {
    case 'TIMETABLE_ENDS':
      return caution.lastDeparture
        ? `${caution.route} timetable ends at ${caution.lastDeparture}. Later waits are estimated.`
        : `${caution.route} has no published departures in the bundled timetable.`
    case 'BUS_FARE_UNKNOWN': return `Fare for bus ${caution.route} is outside the known distance slabs.`
    case 'METRO_LAST_TRAIN_UNCERTAIN': return 'The exact last Metro departure is uncertain.'
    case 'AUTO_AVAILABILITY_UNKNOWN': return 'Auto availability and pickup time are estimated.'
    case 'AUTO_NIGHT_SURCHARGE': return 'Estimated fare includes the night surcharge.'
    case 'FAILED_ROUTE_MAY_REPEAT': return `Route ${caution.route} may be disrupted again.`
    case 'AUTO_DISTANCE_ESTIMATED': return 'The fare uses an estimated road distance.'
  }
}

export type Preferences = TravelPreferences
