import type { ConcernCategory } from './types'

export interface CategoryMeta {
  id: ConcernCategory
  labelKey: string
  defaultLabel: string
  expiryDays: number
  sensitive: boolean
  plannerCondition: 'POOR_LIGHTING' | 'FOOTPATH_PROBLEM' | 'FELT_UNSAFE' | 'BUS_LATE_OR_MISSING' | 'MISSED_CONNECTION'
}

export const concernCategories: CategoryMeta[] = [
  { id: 'POOR_LIGHTING', labelKey: 'cat.POOR_LIGHTING', defaultLabel: 'Poor lighting', expiryDays: 14, sensitive: false, plannerCondition: 'POOR_LIGHTING' },
  { id: 'BROKEN_STREETLIGHT', labelKey: 'cat.BROKEN_STREETLIGHT', defaultLabel: 'Broken streetlight', expiryDays: 14, sensitive: false, plannerCondition: 'POOR_LIGHTING' },
  { id: 'HARASSMENT_CONCERN', labelKey: 'cat.HARASSMENT_CONCERN', defaultLabel: 'Harassment concern', expiryDays: 21, sensitive: true, plannerCondition: 'FELT_UNSAFE' },
  { id: 'BROKEN_FOOTPATH', labelKey: 'cat.BROKEN_FOOTPATH', defaultLabel: 'Broken footpath', expiryDays: 30, sensitive: false, plannerCondition: 'FOOTPATH_PROBLEM' },
  { id: 'OBSTRUCTED_PATH', labelKey: 'cat.OBSTRUCTED_PATH', defaultLabel: 'Obstructed pedestrian path', expiryDays: 7, sensitive: false, plannerCondition: 'FOOTPATH_PROBLEM' },
  { id: 'INACCESSIBLE_STOP', labelKey: 'cat.INACCESSIBLE_STOP', defaultLabel: 'Inaccessible stop', expiryDays: 30, sensitive: false, plannerCondition: 'FOOTPATH_PROBLEM' },
  { id: 'ISOLATED_WAIT_AREA', labelKey: 'cat.ISOLATED_WAIT_AREA', defaultLabel: 'Isolated waiting area', expiryDays: 21, sensitive: true, plannerCondition: 'FELT_UNSAFE' },
  { id: 'UNSAFE_CROSSING', labelKey: 'cat.UNSAFE_CROSSING', defaultLabel: 'Unsafe road crossing', expiryDays: 30, sensitive: false, plannerCondition: 'FOOTPATH_PROBLEM' },
  { id: 'TRANSIT_INFRASTRUCTURE', labelKey: 'cat.TRANSIT_INFRASTRUCTURE', defaultLabel: 'Transit stop issue', expiryDays: 14, sensitive: false, plannerCondition: 'BUS_LATE_OR_MISSING' },
  { id: 'OTHER', labelKey: 'cat.OTHER', defaultLabel: 'Other safety concern', expiryDays: 14, sensitive: false, plannerCondition: 'FELT_UNSAFE' },
]

export function getCategoryMeta(category: ConcernCategory): CategoryMeta {
  return concernCategories.find(item => item.id === category) ?? concernCategories[0]
}

export interface CorridorArea {
  id: string
  label: string
  placeNames: string[]
  lat: number
  lon: number
}

export const corridorAreas: CorridorArea[] = [
  {
    id: 'wtc-kharadi',
    label: 'Kharadi IT Park / WTC',
    placeNames: ['World Trade Center, Kharadi', 'World Trade Center', 'World Trade Center No. 3 Kharadi', 'EON IT Park Phase 2, Kharadi', 'Eon Phase 2', 'Common Zone Kharadi'],
    lat: 18.5529,
    lon: 73.9478,
  },
  {
    id: 'kharadi-gaon',
    label: 'Kharadi Gaon & Bypass',
    placeNames: ['Kharadi Gaon'],
    lat: 18.548352,
    lon: 73.945981,
  },
  {
    id: 'ramwadi-nagar-rd',
    label: 'Ramwadi Metro & Nagar Rd',
    placeNames: ['Ramwadi', 'Ramwadi Metro', 'Ramwadi Metro Station', 'Ramwadi Metro platform'],
    lat: 18.557028,
    lon: 73.908563,
  },
  {
    id: 'central-aqua-line',
    label: 'Bund Garden – District Court',
    placeNames: ['Bund Garden', 'Pune Railway Station', 'District Court'],
    lat: 18.532718,
    lon: 73.877749,
  },
  {
    id: 'deccan-gymkhana',
    label: 'Deccan Gymkhana',
    placeNames: ['Deccan Gymkhana'],
    lat: 18.516678,
    lon: 73.843003,
  },
  {
    id: 'kothrud-vanaz',
    label: 'Anand Nagar – Vanaz',
    placeNames: ['Anand Nagar', 'Anand Nagar, Kothrud', 'Vanaz', 'Vanaj Corner, Kothrud'],
    lat: 18.5086,
    lon: 73.8108,
  },
]

export const institutionalAssignees = [
  'PMC Streetlight & Electrical Cell',
  'PMPML Transit Operations',
  'Kharadi IT Park Facility Team',
  'PMC Road & Footpath Maintenance',
  'MahaMetro Station Operations',
]
