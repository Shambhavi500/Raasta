import { distanceM } from './geo'
import { corridor, defaultPreferences, journeyWithLegs } from './model'
import type {
  AccessOption, AutoFare, AutoRide, BusAccess, Caution, Destination, Evidence, FareSlab,
  Journey, JourneyKind, Leg, PlanResult, TravelPreferences, Unavailable,
} from './model'
import { rank } from './ranking'

const dayMinutes = 24 * 60

export function minuteOfDay(minute: number): number {
  return ((minute % dayMinutes) + dayMinutes) % dayMinutes
}

export function parseClock(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}

export function formatClock(minute: number): string {
  const withinDay = minuteOfDay(Math.trunc(minute))
  const text = `${String(Math.floor(withinDay / 60)).padStart(2, '0')}:${String(withinDay % 60).padStart(2, '0')}`
  const day = Math.floor(minute / dayMinutes)
  return day > 0 ? `${text} (+${day}d)` : text
}

const puneTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function puneMinute(date = new Date()): number {
  return parseClock(puneTime.format(date))
}

export function isWithin(minute: number, start: number, end: number): boolean {
  const time = minuteOfDay(minute)
  return start <= end ? time >= start && time < end : time >= start || time < end
}

export function busFare(slabs: FareSlab[], rideKm: number): number | undefined {
  return [...slabs].sort((a, b) => a.upToKm - b.upToKm).find(slab => rideKm <= slab.upToKm)?.fare
}

export function isAutoNight(rule: AutoFare, pickupMinute: number): boolean {
  return isWithin(pickupMinute, parseClock(rule.nightStart), parseClock(rule.nightEnd))
}

export function autoFare(rule: AutoFare, km: number, pickupMinute: number): number {
  const day = rule.baseFare + Math.max(0, km - rule.baseKm) * rule.perKm
  const multiplier = isAutoNight(rule, pickupMinute) ? (100 + rule.nightSurchargePercent) / 100 : 1
  return Math.round(day * multiplier)
}

const { assumptions, metro } = corridor
const station = metro.stations.find(candidate => candidate.name === metro.transferStation)!
const transferName = `${station.name} Metro`
const platformName = `${transferName} platform`

class Chain {
  readonly legs: Leg[] = []
  readonly cautions: Caution[] = []
  uncertainty = 0

  constructor(public minute: number) {}

  add(leg: Omit<Leg, 'startMin' | 'endMin' | 'fare'> & { fare?: number }) {
    const waitMin = Math.round(leg.waitMin)
    const moveMin = Math.round(leg.moveMin)
    const endMin = this.minute + waitMin + moveMin
    this.legs.push({ ...leg, startMin: this.minute, endMin, waitMin, moveMin, fare: leg.fare ?? 0 })
    this.minute = endMin
  }

  caution(caution: Caution, uncertainty: number) {
    this.cautions.push(caution)
    this.uncertainty += uncertainty
  }

  toJourney(kind: JourneyKind, busRoute?: string, retriesFailedRoute = false): Journey {
    return journeyWithLegs({
      kind,
      busRoute,
      cautions: this.cautions,
      uncertainty: Math.min(this.uncertainty, 1),
      retriesFailedRoute,
    }, this.legs)
  }
}

function addBus(chain: Chain, from: string, bus: BusAccess, retrying: boolean) {
  if (bus.walkToStopM > 0) chain.add({
    mode: 'WALK', from, to: bus.boardStop.name, waitMin: 0, moveMin: bus.walkToStopMin,
    distanceM: bus.walkToStopM, timeBasis: 'MAP_ROUTE',
  })
  const time = minuteOfDay(chain.minute)
  const next = bus.departures.map(parseClock).find(departure => retrying ? departure > time : departure >= time)
  const headway = bus.medianHeadwayMin ?? 30
  if (next === undefined) chain.caution({ type: 'TIMETABLE_ENDS', route: bus.route, lastDeparture: bus.departures.at(-1) }, 0.4)
  if (retrying) chain.caution({ type: 'FAILED_ROUTE_MAY_REPEAT', route: bus.route }, 0.3)
  const fare = busFare(corridor.fares.pmpmlFareSlabs, bus.rideKm)
  if (fare === undefined) chain.caution({ type: 'BUS_FARE_UNKNOWN', route: bus.route }, 0.1)
  chain.add({
    mode: 'BUS', from: bus.boardStop.name, to: bus.alightStop.name, route: bus.route,
    waitMin: next === undefined ? headway / (retrying ? 1 : 2) : next - time,
    moveMin: bus.rideMin, distanceM: Math.round(bus.rideKm * 1000), fare,
    timeBasis: next === undefined ? 'ESTIMATE' : 'TIMETABLE', fareBasis: 'REPORTED',
  })
  chain.add({
    mode: 'WALK', from: bus.alightStop.name, to: platformName, waitMin: 0,
    moveMin: bus.walkToStationMin + assumptions.stationEntryMin, distanceM: bus.walkToStationM,
    timeBasis: 'ESTIMATE',
  })
}

function addAuto(chain: Chain, from: string, to: string, ride: AutoRide) {
  const rule = corridor.fares.autoFare
  const pickup = chain.minute + Math.round(assumptions.autoPickupWaitMin)
  chain.caution({ type: 'AUTO_AVAILABILITY_UNKNOWN' }, 0.3)
  if (isAutoNight(rule, pickup)) chain.caution({ type: 'AUTO_NIGHT_SURCHARGE' }, 0)
  chain.add({
    mode: 'AUTO', from, to, waitMin: assumptions.autoPickupWaitMin,
    moveMin: Math.max(ride.freeFlowMin, ride.km / assumptions.autoAvgSpeedKmh * 60),
    distanceM: Math.round(ride.km * 1000), fare: autoFare(rule, ride.km, pickup),
    timeBasis: 'ESTIMATE', fareBasis: 'REPORTED',
  })
}

function addMetroAndWalk(chain: Chain, destination: Destination, missedTrain = false): boolean {
  const { service, line } = metro
  const time = minuteOfDay(chain.minute)
  if (!isWithin(time, parseClock(service.firstTrain), parseClock(service.lastTrainLatest))) return false
  if (time >= parseClock(service.lastTrainEarliest)) chain.caution({ type: 'METRO_LAST_TRAIN_UNCERTAIN' }, 0.5)
  const peak = service.peakWindows.some(([start, end]) => isWithin(time, parseClock(start), parseClock(end)))
  const headway = peak ? service.headwayPeakMin : service.headwayOffPeakMin
  const target = metro.stations.find(candidate => candidate.name === destination.metroStation)!
  const rideKm = target.kmFromRamwadi - station.kmFromRamwadi
  chain.uncertainty += 0.1
  chain.add({
    mode: 'METRO', from: station.name, to: target.name, route: line,
    waitMin: headway / (missedTrain ? 1 : 2), moveMin: rideKm / assumptions.metroAvgSpeedKmh * 60,
    distanceM: Math.round(rideKm * 1000), fare: target.fareFromRamwadi,
    timeBasis: 'ESTIMATE', fareBasis: 'OFFICIAL_FARE',
  })
  chain.add({
    mode: 'WALK', from: target.name, to: destination.name, waitMin: 0, moveMin: destination.walkFromStationMin,
    distanceM: destination.walkFromStationM, timeBasis: 'MAP_ROUTE',
  })
  return true
}

function outsideService(kind: JourneyKind, busRoute?: string): Unavailable {
  return { kind, busRoute, metroOpensAt: metro.service.firstTrain, metroClosesBy: metro.service.lastTrainLatest }
}

function buildJourneys(
  from: string,
  access: AccessOption[],
  autoDirect: AutoRide,
  destination: Destination,
  start: number,
  preferences: TravelPreferences,
  evidence: Evidence[],
  failedRoute?: string,
): PlanResult {
  const candidates: Journey[] = []
  const unavailable: Unavailable[] = []
  for (const option of access) {
    const chain = new Chain(start)
    const bus = option.type === 'bus' ? option : undefined
    const retries = bus !== undefined && bus.route === failedRoute
    const kind = bus ? 'BUS_METRO' : 'AUTO_METRO'
    if (option.type === 'bus') {
      addBus(chain, from, option, retries)
    } else {
      addAuto(chain, from, transferName, option)
      chain.add({
        mode: 'WALK', from: transferName, to: platformName,
        waitMin: 0, moveMin: assumptions.stationEntryMin, timeBasis: 'ESTIMATE',
      })
    }
    if (addMetroAndWalk(chain, destination)) candidates.push(chain.toJourney(kind, bus?.route, retries))
    else unavailable.push(outsideService(kind, bus?.route))
  }
  const direct = new Chain(start)
  addAuto(direct, from, destination.name, autoDirect)
  candidates.push(direct.toJourney('AUTO_DIRECT'))
  return { ranked: rank(candidates, preferences, evidence), unavailable }
}

export function plan(
  originId: string,
  destinationId: string,
  departMin: number,
  preferences = defaultPreferences,
  evidence: Evidence[] = [],
): PlanResult {
  const origin = corridor.origins.find(candidate => candidate.id === originId)
  const destination = corridor.destinations.find(candidate => candidate.id === destinationId)
  const direct = corridor.autoDirect.find(ride => ride.origin === originId && ride.destination === destinationId)
  if (!origin || !destination || !direct || !Number.isInteger(departMin)) return { ranked: [], unavailable: [] }
  return buildJourneys(origin.name, origin.accessToMetro, direct, destination, departMin, preferences, evidence)
}

const busAccesses = new Map<string, BusAccess>()
for (const origin of corridor.origins) {
  for (const access of origin.accessToMetro) {
    if (access.type !== 'bus') continue
    const key = JSON.stringify([access.route, access.boardStop.name])
    if (!busAccesses.has(key)) busAccesses.set(key, access)
  }
}

export function recoverFromStop(
  pointId: string, destinationId: string, nowMin: number, failedRoute: string | undefined,
  preferences = defaultPreferences, evidence: Evidence[] = [],
): PlanResult {
  const point = corridor.recoveryPoints.find(candidate => candidate.id === pointId)
  const destination = corridor.destinations.find(candidate => candidate.id === destinationId)
  const direct = point?.autoToDestinations.find(ride => ride.destination === destinationId)
  if (!point || !destination || !direct || !Number.isInteger(nowMin)) return { ranked: [], unavailable: [] }
  const buses = new Map<string, BusAccess>()
  for (const bus of busAccesses.values()) {
    const walk = point.walksToStops.find(candidate => candidate.to === bus.boardStop.name)
    if (!walk || (bus.route === failedRoute && walk.m !== 0)) continue
    const known = buses.get(bus.route)
    if (!known || known.walkToStopM > walk.m) buses.set(bus.route, { ...bus, walkToStopM: walk.m, walkToStopMin: walk.min })
  }
  return buildJourneys(
    point.name, [...buses.values(), point.autoToTransfer], direct,
    destination, nowMin, preferences, evidence, failedRoute,
  )
}

export function recoverAtTransfer(
  destinationId: string, nowMin: number, metroUnavailable: boolean,
  preferences = defaultPreferences, evidence: Evidence[] = [],
): PlanResult {
  const destination = corridor.destinations.find(candidate => candidate.id === destinationId)
  if (!destination || !Number.isInteger(nowMin)) return { ranked: [], unavailable: [] }
  const candidates: Journey[] = []
  const unavailable: Unavailable[] = []
  if (!metroUnavailable) {
    const chain = new Chain(nowMin)
    if (addMetroAndWalk(chain, destination, true)) candidates.push(chain.toJourney('METRO'))
    else unavailable.push(outsideService('METRO'))
  }
  const direct = new Chain(nowMin)
  const km = distanceM(station, destination) / 1000 * 1.35
  direct.caution({ type: 'AUTO_DISTANCE_ESTIMATED' }, 0.2)
  addAuto(direct, transferName, destination.name, { km, freeFlowMin: 0 })
  candidates.push(direct.toJourney('AUTO_DIRECT'))
  return { ranked: rank(candidates, preferences, evidence), unavailable }
}

export function journeyOptions(result: PlanResult) {
  return result.ranked.filter(option => option.journey.waitMin <= 90)
}
