import type { Condition, Evidence, Goal, Highlight, Journey, PlanResult, RankedJourney, TravelPreferences } from './model'
import type { Exposure, JourneyRoutes } from './street-types'

const metrics: [Highlight, (journey: Journey) => number][] = [
  ['FASTEST', journey => journey.totalMin],
  ['CHEAPEST', journey => journey.fare],
  ['LEAST_WAITING', journey => journey.waitMin],
  ['FEWEST_CHANGES', journey => journey.transfers],
]

const balancedWeights = [1, 0.6, 0.8, 0.3, 0.3, 0.8]
// Time, cost, waiting, walking, transfers and uncertainty in the Kotlin order.
const goalWeights: Record<Goal, number[]> = {
  TIME: [2, 0.4, 1, 0.3, 0.3, 1],
  COST: [0.4, 2, 0.4, 0.2, 0.2, 0.5],
  CONVENIENCE: [0.7, 0.4, 1.6, 0.4, 1.6, 1],
  ACCESSIBILITY: [0.6, 0.5, 0.6, 2, 1.6, 0.6],
}

export const conditionLabels: Record<Condition, string> = {
  BUS_LATE_OR_MISSING: 'Bus late or missing',
  MISSED_CONNECTION: 'Missed connection',
  CROWDED: 'Crowding',
  POOR_LIGHTING: 'Poor lighting',
  FOOTPATH_PROBLEM: 'Footpath problem',
  FELT_UNSAFE: 'Felt unsafe',
}

export function affects(evidence: Evidence, journey: Journey): boolean {
  const { condition, route, place } = evidence
  return journey.legs.some(leg => {
    const onRoute = route !== undefined && leg.route === route
    const atPlace = leg.from === place || leg.to === place
    if (condition === 'BUS_LATE_OR_MISSING') return leg.mode === 'BUS' && onRoute
    if (condition === 'MISSED_CONNECTION' || condition === 'CROWDED') return onRoute || atPlace
    return leg.mode === 'WALK' && atPlace
  })
}

function penalty(evidence: Evidence, preferences: TravelPreferences): number {
  switch (evidence.condition) {
    case 'BUS_LATE_OR_MISSING':
    case 'MISSED_CONNECTION': return 0.3
    case 'CROWDED': return preferences.goals.includes('CONVENIENCE') ? 0.3 : 0.1
    case 'FOOTPATH_PROBLEM': return preferences.goals.includes('ACCESSIBILITY') ? 0.4 : 0.1
    case 'POOR_LIGHTING':
    case 'FELT_UNSAFE': return preferences.safetyAware ? 0.4 : 0.1
  }
}

export function rank(journeys: Journey[], preferences: TravelPreferences, evidence: Evidence[]): RankedJourney[] {
  const goals = [...new Set(preferences.goals)]
  const weights = goals.length
    ? balancedWeights.map((_, index) => goals.reduce((sum, goal) => sum + goalWeights[goal][index], 0) / goals.length)
    : [...balancedWeights]
  if (preferences.avoidLongWalks) weights[3] += 1
  const winners = metrics.map(([highlight, metric]) => {
    const best = Math.min(...journeys.map(metric))
    return { highlight, best, metric, clear: journeys.some(journey => metric(journey) !== best) }
  })
  return journeys.map(journey => {
    const units = [journey.totalMin, journey.fare, journey.waitMin, journey.walkM, journey.transfers, journey.uncertainty]
    const scales = [60, 100, 15, 1000, 2, 1]
    const base = units.reduce((score, amount, index) => score + weights[index] * amount / scales[index], 0)
    const reportPenalty = evidence.filter(report => affects(report, journey)).reduce((total, report) => total + penalty(report, preferences), 0)
    return {
      journey,
      score: base + reportPenalty,
      highlights: winners.filter(({ clear, best, metric }) => clear && metric(journey) === best).map(({ highlight }) => highlight),
    }
  }).sort((a, b) => a.score - b.score)
}

export function applyStreetRanking(
  result: PlanResult,
  comparisons: ReadonlyMap<Journey, JourneyRoutes | null>,
): PlanResult {
  const ranked = result.ranked.map(option => {
    const score = comparisons.get(option.journey)?.safestExposure.score
    return score === undefined ? option : { ...option, score: option.score + 1.5 * (100 - score) / 100 }
  }).sort((a, b) => a.score - b.score)
  return { ...result, ranked }
}

export function tradeoffs(
  option: Journey,
  reference?: Journey,
  evidence: Evidence[] = [],
  exposure?: Exposure,
  referenceExposure?: Exposure,
): { pros: string[]; cons: string[] } {
  const pros: string[] = []
  const cons: string[] = []
  let longerWait = false
  let longerWalk = false
  if (reference) {
    const differences: [number, number, string, string, (value: number) => string][] = [
      [reference.arriveMin - option.arriveMin, 3, 'faster', 'slower', value => `${value} min`],
      [reference.fare - option.fare, 5, 'cheaper', 'more', value => `₹${value}`],
      [reference.waitMin - option.waitMin, 3, 'less waiting', 'more waiting', value => `${value} min`],
      [reference.walkM - option.walkM, 150, 'less walking', 'more walking', value => `${value} m`],
      [reference.transfers - option.transfers, 1, 'fewer changes', 'more changes', value => String(value)],
    ]
    for (const [gain, threshold, positive, negative, label] of differences) {
      if (gain >= threshold) pros.push(`${label(gain)} ${positive}`)
      if (-gain >= threshold) cons.push(`${label(-gain)} ${negative}`)
    }
    longerWait = option.waitMin - reference.waitMin >= 3
    longerWalk = option.walkM - reference.walkM >= 150
    if (exposure && referenceExposure) {
      const score = exposure.score - referenceExposure.score
      if (score >= 3) pros.push('Stronger mapped street activity')
      if (score <= -3) cons.push('Weaker mapped street activity')
      const gap = Math.round(referenceExposure.longestGapM) - Math.round(exposure.longestGapM)
      if (gap >= 100) pros.push(`${gap} m shorter quiet stretch`)
      if (gap <= -100) cons.push(`${-gap} m longer quiet stretch`)
      const places = exposure.openPlaces - referenceExposure.openPlaces
      if (places >= 3) pros.push(`About ${places} more likely-open places`)
      if (places <= -3) cons.push(`About ${-places} fewer likely-open places`)
    }
  }
  if (option.confidence === 'HIGH') pros.push('More figures use published data')
  if (option.confidence === 'LOW') cons.push('Mostly estimates')
  if (option.waitMin >= 15 && !longerWait) cons.push(`Waits total ${option.waitMin} min`)
  if (option.walkM >= 1000 && !longerWalk) cons.push(`Walks total ${(option.walkM / 1000).toFixed(1)} km`)
  for (const report of evidence.filter(report => affects(report, option))) {
    cons.push(`${conditionLabels[report.condition]} at ${report.place} (local demo report)`)
  }
  return { pros, cons }
}

export function versusOriginal(original: Journey, paid: number, option: Journey) {
  return { lateMin: option.arriveMin - original.arriveMin, extraFare: paid + option.fare - original.fare }
}

export function versusWaiting(result: PlanResult) {
  const best = result.ranked[0]?.journey
  const waiting = result.ranked.find(option => option.journey.retriesFailedRoute)?.journey
  if (!best || !waiting || best === waiting) return undefined
  return { failedRoute: waiting.busRoute, minutesSooner: waiting.arriveMin - best.arriveMin, extraFare: best.fare - waiting.fare }
}
