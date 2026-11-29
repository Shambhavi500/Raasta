import { corridor } from './model'
import type { PlanResult, Source, TravelPreferences } from './model'

export type CheckStatus = 'OK' | 'ESTIMATE' | 'UNKNOWN' | 'OUTDATED'
export type StreetSafety = 'READY' | 'PARTIAL' | 'LOADING' | 'NOT_AVAILABLE'
export type Topic =
  | 'METRO_FARES' | 'BUS_FARES' | 'AUTO_FARES' | 'BUS_TIMES' | 'METRO_TIMES'
  | 'WALKING_ROUTES' | 'LIVE_UPDATES' | 'RIDER_REPORTS' | 'STREET_SAFETY'
  | 'STEP_FREE_ACCESS' | 'AUTO_AVAILABILITY'

export interface DataCheck {
  topic: Topic
  status: CheckStatus
  source?: Source
  ageDays?: number
  count: number
  extra: number
}

export function dataChecks(
  result: PlanResult, preferences: TravelPreferences, today: string,
  verifiedReports = 0, pendingReports = 0, streetSafety: StreetSafety = 'NOT_AVAILABLE',
): DataCheck[] {
  const journeys = result.ranked.map(option => option.journey)
  const modes = new Set(journeys.flatMap(journey => journey.legs.map(leg => leg.mode)))
  const usesMetro = modes.has('METRO') || result.unavailable.length > 0
  const all: DataCheck[] = []
  function add(topic: Topic, status: CheckStatus, id?: string, count = 0, extra = 0) {
    const source = corridor.sources.find(candidate => candidate.id === id)
    const age = source ? Math.trunc((Date.parse(today) - Date.parse(source.retrieved)) / 86_400_000) : undefined
    const ageDays = age !== undefined && Number.isFinite(age) ? age : undefined
    all.push({ topic, status: ageDays !== undefined && ageDays > 90 ? 'OUTDATED' : status, source, ageDays, count, extra })
  }
  if (usesMetro) add('METRO_FARES', 'OK', 'metro_fare')
  if (modes.has('BUS')) add('BUS_FARES', 'ESTIMATE', 'pmpml_fare')
  if (modes.has('AUTO')) add('AUTO_FARES', 'OK', 'auto_fare')
  if (modes.has('BUS')) {
    const estimate = journeys.some(journey => journey.cautions.some(caution => caution.type === 'TIMETABLE_ENDS'))
    add('BUS_TIMES', estimate ? 'ESTIMATE' : 'OK', 'pmpml_gtfs')
  }
  if (usesMetro) add('METRO_TIMES', 'ESTIMATE', 'metro_service')
  add('WALKING_ROUTES', 'OK', 'osrm')
  add('LIVE_UPDATES', 'UNKNOWN')
  add('RIDER_REPORTS', 'OK', undefined, verifiedReports, pendingReports)
  if (preferences.safetyAware) {
    const status = streetSafety === 'READY' ? 'OK' : streetSafety === 'PARTIAL' ? 'ESTIMATE' : 'UNKNOWN'
    add('STREET_SAFETY', status)
  }
  if (preferences.goals.includes('ACCESSIBILITY')) add('STEP_FREE_ACCESS', 'UNKNOWN')
  if (modes.has('AUTO')) add('AUTO_AVAILABILITY', 'UNKNOWN')
  return all
}
