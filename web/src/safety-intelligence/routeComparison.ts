import {
  analyseJourney,
  applyStreetRanking,
  journeyOptions,
  plan,
  routeLabel,
  type Evidence,
  type Journey,
  type JourneyRoutes,
  type LatLon,
  type TravelPreferences,
} from '../engine'
import { journeyMapPaths } from '../mapGeometry'
import {
  assessRoutePath,
  type AssessedSegment,
  type EmergencyFacility,
  type RouteSafetySummary,
} from './service'

export type RouteRecommendationStrategy = 'FASTEST' | 'LOWER_CONCERN' | 'BALANCED'

export interface SmartRouteOption {
  strategy: RouteRecommendationStrategy
  strategyLabel: string
  journey: Journey
  variant: 'shortest' | 'safest'
  street: JourneyRoutes | null
  shapes: (LatLon[] | null)[] | undefined
  streetScore: number | null
  darkM: number
  safetySummary: RouteSafetySummary
  explanation: string
  points: LatLon[]
}

function collectRoutePoints(journey: Journey, shapes?: (LatLon[] | null)[]): LatLon[] {
  const paths = journeyMapPaths(journey, leg => shapes?.[journey.legs.indexOf(leg)] ?? undefined)
  return paths.flatMap(p => p.points)
}

function buildStrategyExplanation(
  strategy: RouteRecommendationStrategy,
  candidate: SmartRouteOption,
  fastest: SmartRouteOption,
): string {
  const dt = candidate.journey.totalMin - fastest.journey.totalMin
  const df = candidate.journey.fare - fastest.journey.fare
  const timeDelta = dt === 0 ? 'same travel time' : dt > 0 ? `${dt} min longer` : `${Math.abs(dt)} min faster`
  const costDelta = df === 0 ? 'same fare' : df > 0 ? `₹${df} higher fare` : `₹${Math.abs(df)} cheaper`
  const concernText = candidate.safetySummary.avgConcernScore !== null
    ? `avg sector concern ${candidate.safetySummary.avgConcernScore}/100`
    : 'limited sector coverage'
  const emergencyText = candidate.safetySummary.nearbyEmergencyCount > 0
    ? `${candidate.safetySummary.nearbyEmergencyCount} mapped emergency facilities within 600 m`
    : 'no mapped emergency facilities within 600 m'

  if (strategy === 'FASTEST') {
    return `Fastest option (${candidate.journey.totalMin} min, ₹${candidate.journey.fare}) with ${concernText} and ${emergencyText}.`
  }
  if (strategy === 'LOWER_CONCERN') {
    if (candidate.journey === fastest.journey && candidate.variant === fastest.variant) {
      return `Also matches the lowest observed concern among feasible options (${concernText}, ${emergencyText}).`
    }
    return `Recommended for lower observed concern (${concernText}, ${candidate.safetySummary.elevatedSegments} elevated sectors, ${emergencyText}), although it takes ${timeDelta} (${costDelta}) than the fastest route.`
  }
  return `Balances travel time (${timeDelta}, ${costDelta}) with mapped corridor activity (${concernText}) and ${emergencyText}.`
}

export async function compareSmartSafeRoutes(
  originId: string,
  destinationId: string,
  departMin: number,
  evidence: Evidence[],
  assessedSegments: AssessedSegment[],
  facilities: EmergencyFacility[],
): Promise<SmartRouteOption[]> {
  const prefs: TravelPreferences = {
    goals: ['TIME', 'CONVENIENCE'],
    safetyAware: true,
    avoidLongWalks: false,
    considerReports: true,
  }
  const basePlan = plan(originId, destinationId, departMin, prefs, evidence)
  const streets = new Map<Journey, JourneyRoutes | null>()
  await Promise.allSettled(
    journeyOptions(basePlan).map(async ({ journey }) => {
      const street = await analyseJourney(journey, true)
      streets.set(journey, street)
    }),
  )
  const ranked = applyStreetRanking(basePlan, streets)
  const rawOptions = journeyOptions(ranked)
  if (!rawOptions.length) return []

  const candidates: Omit<SmartRouteOption, 'strategy' | 'strategyLabel' | 'explanation'>[] = []
  for (const option of rawOptions) {
    const street = streets.get(option.journey) ?? null
    const variants: Array<'shortest' | 'safest'> = street && street.changedLegs > 0 ? ['shortest', 'safest'] : ['shortest']
    for (const variant of variants) {
      const journey = street ? street[variant] : option.journey
      const shapes = variant === 'shortest' ? street?.shortestShapes : street?.safestShapes
      const exposure = variant === 'shortest' ? street?.shortestExposure : street?.safestExposure
      const points = collectRoutePoints(journey, shapes)
      const safetySummary = assessRoutePath(points, assessedSegments, facilities)
      candidates.push({
        journey,
        variant,
        street,
        shapes,
        streetScore: exposure?.score ?? null,
        darkM: Math.round(exposure?.darkM ?? 0),
        safetySummary,
        points,
      })
    }
  }

  const byFastest = [...candidates].sort((a, b) => a.journey.totalMin - b.journey.totalMin || a.journey.fare - b.journey.fare)[0]
  const byLowerConcern = [...candidates].sort((a, b) => {
    const aConcern = a.safetySummary.avgConcernScore ?? 55
    const bConcern = b.safetySummary.avgConcernScore ?? 55
    const aStreet = a.streetScore ?? 50
    const bStreet = b.streetScore ?? 50
    const aComposite = aConcern - 0.35 * aStreet - 2 * a.safetySummary.nearbyEmergencyCount + a.safetySummary.elevatedSegments * 4
    const bComposite = bConcern - 0.35 * bStreet - 2 * b.safetySummary.nearbyEmergencyCount + b.safetySummary.elevatedSegments * 4
    return aComposite - bComposite || a.journey.totalMin - b.journey.totalMin
  })[0]

  const minTime = Math.min(...candidates.map(c => c.journey.totalMin))
  const minFare = Math.min(...candidates.map(c => c.journey.fare))
  const byBalanced = [...candidates].sort((a, b) => {
    const scoreOf = (c: typeof candidates[number]) => {
      const timeNorm = (c.journey.totalMin - minTime) / 30
      const fareNorm = (c.journey.fare - minFare) / 150
      const concernNorm = ((c.safetySummary.avgConcernScore ?? 50) - 25) / 50
      const streetBonus = ((c.streetScore ?? 50) - 50) / 50
      return 0.45 * timeNorm + 0.25 * fareNorm + 0.40 * concernNorm - 0.20 * streetBonus
    }
    return scoreOf(a) - scoreOf(b)
  })[0]

  const fastestFinal: SmartRouteOption = {
    ...byFastest,
    strategy: 'FASTEST',
    strategyLabel: `Fastest Route · ${routeLabel(byFastest.journey)}`,
    explanation: '',
  }
  fastestFinal.explanation = buildStrategyExplanation('FASTEST', fastestFinal, fastestFinal)

  const lowerFinal: SmartRouteOption = {
    ...byLowerConcern,
    strategy: 'LOWER_CONCERN',
    strategyLabel: `Lower Observed Concern · ${routeLabel(byLowerConcern.journey)}`,
    explanation: '',
  }
  lowerFinal.explanation = buildStrategyExplanation('LOWER_CONCERN', lowerFinal, fastestFinal)

  const balancedPick = (byBalanced.journey === byFastest.journey && candidates.length > 1)
    ? candidates.find(c => c.journey !== byFastest.journey && c.journey !== byLowerConcern.journey) ?? byBalanced
    : byBalanced
  const balancedFinal: SmartRouteOption = {
    ...balancedPick,
    strategy: 'BALANCED',
    strategyLabel: `Balanced Route · ${routeLabel(balancedPick.journey)}`,
    explanation: '',
  }
  balancedFinal.explanation = buildStrategyExplanation('BALANCED', balancedFinal, fastestFinal)

  return [fastestFinal, lowerFinal, balancedFinal]
}
