import type { Problem, TravelPreferences } from '../engine'

export type DemoScenarioId =
  | 'flagship-saferoute'
  | 'missed-bus'
  | 'missed-metro'
  | 'late-night'
  | 'budget-journey'
  | 'less-walking'
  | 'poor-lighting'
  | 'broken-footpath'
  | 'community-moderation'
  | 'institutional-resolution'
  | 'offline-journey'

export type DemoTargetScreen = 'compare' | 'journey' | 'community' | 'report' | 'insights'

export type DemoAdvanceTarget = 'bus_due' | 'metro_wait'

export interface DemoScenario {
  id: DemoScenarioId
  title: string
  category: 'Flagship' | 'Recovery' | 'Planning' | 'Community' | 'Institutional' | 'Resilience'
  shortDescription: string
  objective: string
  originId: string
  destinationId: string
  departAt: number
  preferences: TravelPreferences
  targetScreen: DemoTargetScreen
  preferredKind?: 'BUS_METRO' | 'AUTO_METRO' | 'AUTO_DIRECT'
  preferredBusRoute?: string
  advanceTo?: DemoAdvanceTarget
  suggestedProblem?: Problem
  suggestedActionLabel?: string
  simulateOfflineTiles?: boolean
  seedModeratedLighting?: boolean
  limitationNote?: string
}

export interface ActiveDemoState {
  scenarioId: DemoScenarioId
  simulateOfflineTiles: boolean
}
