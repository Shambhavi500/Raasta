export type TimeBucket = 'ALL_DAY' | 'DAY' | 'NIGHT'

export interface SafetyWeights {
  historicalCrime: number
  streetLighting: number
  pedestrianInfra: number
  communityReports: number
  emergencyAccess: number
  contextualFactors: number
}

export interface SegmentMetrics {
  streetSegments: number
  roadLengthM: number
  walkableShare: number
  pedestrianInfraRatio: number
  mappedPois: number
  dayOpenPois: number
  nightOpenPois: number
  avgDayActivity: number
  avgNightActivity: number
  mappedCameras: number
  transitSegments: number
  lateHelpSegments: number
  nearestPoliceM: number | null
  nearestMedicalM: number | null
  emergencyFacilitiesWithin1200m: number
  litTagCoveragePct: number | null
  streetLampCount: number | null
  lightingDataStatus: string
  litYesPct?: number
}

export interface SafetySegmentRaw {
  id: string
  areaId: string
  name: string
  corridorTagged: boolean
  center: { lat: number; lon: number }
  bounds: [[number, number], [number, number]]
  metrics: SegmentMetrics
}

export interface FactorAssessment {
  status: 'AVAILABLE' | 'UNAVAILABLE' | 'NO_ACTIVE_REPORTS'
  score: number | null
  weight: number
  detail: string
}

export interface SafetyAssessment {
  segmentId: string
  areaId: string
  name: string
  timeBucket: TimeBucket
  indicatorScore: number | null
  assessmentLabel: string
  tier: 'LOWER' | 'MODERATE' | 'ELEVATED' | 'HIGHER' | 'INSUFFICIENT'
  color: string
  confidenceScore: number
  confidenceLabel: 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT'
  availableWeightPct: number
  factors: {
    historicalCrime: FactorAssessment
    streetLighting: FactorAssessment
    pedestrianInfra: FactorAssessment
    communityReports: FactorAssessment
    emergencyAccess: FactorAssessment
    contextualFactors: FactorAssessment
  }
  contributingIndicators: string[]
  unverifiedNearbyCount: number
  activeModeratedCount: number
  weightsUsed: SafetyWeights
  disclaimer: string
}

export interface AssessedSegment extends SafetySegmentRaw {
  assessment: SafetyAssessment
}

export interface EmergencyFacility {
  id: string
  kind: 'police' | 'hospital' | 'clinic' | 'pharmacy' | 'fuel'
  name: string
  lat: number
  lon: number
  is24x7: boolean
  source: string
}

export interface RouteSafetySummary {
  segmentCount: number
  avgConcernScore: number | null
  maxConcernScore: number | null
  elevatedSegments: number
  confidenceScore: number
  confidenceLabel: 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT'
  nearbyPoliceCount: number
  nearbyEmergencyCount: number
  nearestPoliceM: number | null
  matchedAreas: string[]
}

export const DEFAULT_SAFETY_WEIGHTS: SafetyWeights

export function clamp(min: number, max: number, value: number): number
export function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number
export function assessSegment(
  segment: SafetySegmentRaw,
  options?: {
    weights?: Partial<SafetyWeights>
    timeBucket?: TimeBucket
    nowMs?: number
    communityReports?: Array<{
      category: string
      areaId: string
      status: string
      createdAt?: number
      expiresAt?: number
      corroborations?: number
      duplicateOfId?: string
      approxLat?: number
      approxLon?: number
    }>
    localCrimeRecords?: Array<{
      segmentId?: string
      areaId?: string
      reportedCases?: number | null
      isDevelopmentFixture?: boolean
    }>
  },
): SafetyAssessment

export function assessRoutePath(
  points: Array<{ lat: number; lon: number }>,
  assessedSegments: AssessedSegment[],
  facilities?: EmergencyFacility[],
): RouteSafetySummary
