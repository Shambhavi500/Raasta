import type { LatLon } from '../engine/model'
import type { RouteSafetySummary } from '../safety-intelligence/service'

export type CustomTransportMode = 'UNSPECIFIED' | 'WALK' | 'AUTO' | 'BUS'

export interface CustomRouteSegmentInfo {
  from: LatLon
  to: LatLon
  points: LatLon[]
  lengthM: number
  snapped: boolean
}

export interface CustomRouteAssessment {
  id: string
  originId: string
  destinationId: string
  originName: string
  destinationName: string
  waypoints: LatLon[]
  snappedWaypoints?: LatLon[]
  points: LatLon[]
  segments: CustomRouteSegmentInfo[]
  totalDistanceM: number
  transportMode: CustomTransportMode
  estimatedDurationMin: number | null
  estimatedFare: number | null
  fareBasisLabel: string
  onePassEligible: boolean
  isRoadNetworkValidated: boolean
  snappedSegmentCount: number
  totalSegmentCount: number
  safetySummary: RouteSafetySummary
  nearbyPoliceCount: number
  nearbyHospitalCount: number
  activeModeratedConcernsCount: number
  insufficientDataSectorsCount: number
  streetIndicators: {
    openPlaces: number
    helpPoints: number
    cameras: number
    darkM: number
    longestGapM: number
  } | null
  warnings: string[]
  createdAt: number
}
