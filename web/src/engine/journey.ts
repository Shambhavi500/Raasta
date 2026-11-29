import { distanceM, fallbackPath, pointAlong } from './geo'
import { corridor, defaultPreferences } from './model'
import type { Evidence, Journey, LatLon, PlanResult } from './model'
import { recoverAtTransfer, recoverFromStop } from './planner'

export type Problem = 'BUS_DID_NOT_COME' | 'MISSED_CONNECTION' | 'SERVICE_UNAVAILABLE' | 'RUNNING_LATE'
export type NoRecovery = 'ON_BOARD' | 'LAST_LEG' | 'NOT_IN_DATA'

export type RecoveryResult =
  | { type: 'none'; reason: NoRecovery }
  | { type: 'options'; recovery: { problem: Problem; place: string; failedRoute?: string; result: PlanResult } }

export function journeyProgress(journey: Journey, minute: number, awaitingBoarding = false, path?: LatLon[]) {
  const active = journey.legs.findIndex(leg => minute < leg.endMin)
  const legIndex = active < 0 ? journey.legs.length - 1 : active
  const leg = journey.legs[legIndex]
  const boarding = leg.startMin + leg.waitMin
  const waiting = minute < boarding || awaitingBoarding
  const geometry = path?.length ? path : fallbackPath(leg)
  const fraction = waiting || !leg.moveMin ? 0 : (minute - boarding) / leg.moveMin
  const position = minute >= journey.arriveMin ? geometry.at(-1) : pointAlong(geometry, fraction)
  return {
    legIndex,
    waiting,
    nextMin: Math.max(0, Math.ceil((waiting ? boarding : leg.endMin) - minute)),
    position,
  }
}

export function stepJourney(journey: Journey, minute: number, advance: number, confirmedBoarding: number[]) {
  const next = Math.min(minute + Math.max(0, advance), journey.arriveMin)
  for (const [index, leg] of journey.legs.entries()) {
    const boardAt = leg.startMin + leg.waitMin
    if (leg.mode === 'BUS' && minute <= boardAt && next >= boardAt && !confirmedBoarding.includes(index)) {
      return { minute: boardAt, awaitingBoarding: index, arrived: false }
    }
  }
  return { minute: next, arrived: next >= journey.arriveMin }
}

export function paidFare(journey: Journey, minute: number, awaitingBoarding = false): number {
  const { legIndex, waiting } = journeyProgress(journey, minute, awaitingBoarding)
  const onboard = waiting ? legIndex : legIndex + 1
  return journey.legs.slice(0, onboard).reduce((sum, leg) => sum + leg.fare, 0)
}

export function recover(
  journey: Journey,
  destinationId: string,
  minute: number,
  awaitingBoarding: boolean,
  problem: Problem,
  preferences = defaultPreferences,
  evidence: Evidence[] = [],
  position?: LatLon,
): RecoveryResult {
  const progress = journeyProgress(journey, minute, awaitingBoarding)
  const index = progress.legIndex
  const leg = journey.legs[index]
  const now = Math.trunc(minute)
  const metro = journey.legs.findIndex(candidate => candidate.mode === 'METRO')
  if ((leg.mode === 'BUS' || leg.mode === 'AUTO') && !progress.waiting) return { type: 'none', reason: 'ON_BOARD' }
  if (metro < 0 || index < metro - 1) {
    const here = position ?? progress.position
    let point = corridor.recoveryPoints.find(candidate => candidate.name === leg.from)
    let nearest = 800
    if (!point && here) {
      for (const candidate of corridor.recoveryPoints) {
        const distance = distanceM(here, candidate)
        if (distance <= nearest) {
          point = candidate
          nearest = distance
        }
      }
    }
    if (!point) return { type: 'none', reason: 'NOT_IN_DATA' }
    const bus = journey.legs.slice(index).find(candidate => candidate.mode === 'BUS')
    const failedRoute = problem === 'BUS_DID_NOT_COME' || problem === 'SERVICE_UNAVAILABLE' ? bus?.route : undefined
    const result = recoverFromStop(point.id, destinationId, now, failedRoute, preferences, evidence)
    return { type: 'options', recovery: { problem, place: point.name, failedRoute, result } }
  }
  if (index < metro || (index === metro && progress.waiting)) {
    const result = recoverAtTransfer(destinationId, now, problem === 'SERVICE_UNAVAILABLE', preferences, evidence)
    return { type: 'options', recovery: { problem, place: `${corridor.metro.transferStation} Metro`, result } }
  }
  return { type: 'none', reason: 'LAST_LEG' }
}

export function journeyPlaces(journey: Journey): string[] {
  const platform = `${corridor.metro.transferStation} Metro platform`
  return [...new Set(journey.legs.flatMap(leg => [leg.from, leg.to]).filter(place => place !== platform))]
}
