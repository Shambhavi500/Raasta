import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  Info,
  Layers,
  Navigation,
  PhoneCall,
  Route,
  Search,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { corridor, formatClock, parseClock, type Evidence } from '../engine'
import type { MapPath } from '../MapPanel'
import { journeyMapPaths } from '../mapGeometry'
import { concernCategories, corridorAreas, getCategoryMeta } from '../safety-platform/categories'
import { submitConcernReport } from '../safety-platform/lifecycle'
import type { ConcernCategory, PublicConcernReport } from '../safety-platform/types'
import { Button, Header, distanceLabel, itemKey } from '../ui'
import { compareSmartSafeRoutes, type SmartRouteOption } from './routeComparison'
import { defaultSafetyLayers, SafetyMap, type SafetyLayerId, type SafetyLayerState } from './SafetyMap'
import {
  assessSegment,
  buildAssessedSegments,
  DEFAULT_SAFETY_WEIGHTS,
  findNearbyFacilities,
  loadSafetyBundle,
  SAFETY_MANDATORY_DISCLAIMER,
  type AssessedSegment,
  type SafetyBundle,
  type SafetyWeights,
  type TimeBucket,
} from './service'

export type SafetySubTab = 'map' | 'area' | 'routes' | 'report' | 'insights'

const LAYER_LABELS: Array<{ id: SafetyLayerId; label: string; note: string }> = [
  { id: 'heatmap', label: 'Safety assessment heatmap', note: 'Indicative 550 m sectors (never a safety guarantee)' },
  { id: 'police', label: 'Police stations (OSM)', note: 'Mapped police facilities in corridor' },
  { id: 'emergency', label: 'Hospitals & clinics (OSM)', note: 'Clustered medical facilities' },
  { id: 'community', label: 'Community observations', note: 'Separates unverified vs moderated reports' },
  { id: 'pedestrian', label: 'Pedestrian infrastructure', note: 'OSM footways, pedestrian & living streets' },
  { id: 'lighting', label: 'Lighting & late-hour proxy', note: 'Shows OSM lit tag gap vs late-open places' },
  { id: 'crime', label: 'Synthetic crime overlay (demo)', note: 'Generated demo circles — never real NCRB data' },
  { id: 'route', label: 'Selected route overlay', note: 'Planned route geometry from Safe Route Planner' },
]

function factorLabel(key: keyof AssessedSegment['assessment']['factors']) {
  switch (key) {
    case 'historicalCrime': return 'Historical crime indicators'
    case 'streetLighting': return 'Street lighting & infra'
    case 'pedestrianInfra': return 'Pedestrian accessibility'
    case 'communityReports': return 'Community observations'
    case 'emergencyAccess': return 'Emergency & police access'
    case 'contextualFactors': return 'Time-aware activity & transit'
  }
}

export function SafetyIntelligenceHub({
  concerns,
  evidence,
  simulateOfflineTiles = false,
  onUpdateConcerns,
  onOpenRouteInPlanner,
  onOpenInsights,
}: {
  concerns: PublicConcernReport[]
  evidence: Evidence[]
  simulateOfflineTiles?: boolean
  onUpdateConcerns: (next: PublicConcernReport[]) => void
  onOpenRouteInPlanner: (originId: string, destinationId: string, departAt: number) => void
  onOpenInsights: () => void
}) {
  const [tab, setTab] = useState<SafetySubTab>('map')
  const [bundle, setBundle] = useState<SafetyBundle | null>(null)
  const [loadError, setLoadError] = useState('')
  const [timeBucket, setTimeBucket] = useState<TimeBucket>('ALL_DAY')
  const [layers, setLayers] = useState<SafetyLayerState>(defaultSafetyLayers)
  const [weights, setWeights] = useState<SafetyWeights>(DEFAULT_SAFETY_WEIGHTS)
  const [selectedSegId, setSelectedSegId] = useState<string>('')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [focusPoint, setFocusPoint] = useState<{ lat: number; lon: number; label?: string } | null>(null)

  // Safe Route Planner state
  const [originId, setOriginId] = useState(corridor.origins[0].id)
  const [destinationId, setDestinationId] = useState(corridor.destinations[2]?.id ?? corridor.destinations[0].id)
  const [departClock, setDepartClock] = useState('20:30')
  const [routeBusy, setRouteBusy] = useState(false)
  const [routeOptions, setRouteOptions] = useState<SmartRouteOption[]>([])
  const [selectedRouteStrategy, setSelectedRouteStrategy] = useState<string>('LOWER_CONCERN')

  // Community observation state
  const [repCategory, setRepCategory] = useState<ConcernCategory>('POOR_LIGHTING')
  const [repAreaId, setRepAreaId] = useState(corridorAreas[1].id)
  const [repTime, setRepTime] = useState(() => new Date().toISOString().slice(0, 16))
  const [repAnonymous, setRepAnonymous] = useState(true)
  const [repPhotoName, setRepPhotoName] = useState('')
  const [repDesc, setRepDesc] = useState('')
  const [repConsent, setRepConsent] = useState(false)
  const [repStatus, setRepStatus] = useState('')

  useEffect(() => {
    let live = true
    loadSafetyBundle()
      .then(data => {
        if (!live) return
        setBundle(data)
        const initialSeg = data.segments.find(s => s.areaId === 'kharadi-gaon') ?? data.segments[0]
        if (initialSeg) setSelectedSegId(initialSeg.id)
      })
      .catch(() => {
        if (live) setLoadError('Could not load geospatial safety dataset.')
      })
    return () => { live = false }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput.trim().toLowerCase()), 200)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const assessedSegments = useMemo(() => {
    if (!bundle) return []
    return buildAssessedSegments(bundle, concerns, timeBucket, weights)
  }, [bundle, concerns, timeBucket, weights])

  const selectedSegment = useMemo(() => {
    if (!assessedSegments.length) return undefined
    return assessedSegments.find(s => s.id === selectedSegId) ?? assessedSegments[0]
  }, [assessedSegments, selectedSegId])

  const selectedDayVsNight = useMemo(() => {
    if (!selectedSegment) return null
    return {
      day: assessSegment(selectedSegment, { timeBucket: 'DAY', weights }),
      night: assessSegment(selectedSegment, { timeBucket: 'NIGHT', weights }),
    }
  }, [selectedSegment, weights])

  const nearbyFacilities = useMemo(() => {
    if (!bundle || !selectedSegment) return []
    return findNearbyFacilities(bundle.facilities, selectedSegment.center.lat, selectedSegment.center.lon, 6)
  }, [bundle, selectedSegment])

  const areaSearchResults = useMemo(() => {
    const q = debouncedSearch
    const list = assessedSegments.filter(s => !q || s.name.toLowerCase().includes(q) || s.areaId.toLowerCase().includes(q))
    return list.slice(0, 18)
  }, [assessedSegments, debouncedSearch])

  const activeRouteOption = useMemo(() => {
    return routeOptions.find(o => o.strategy === selectedRouteStrategy) ?? routeOptions[0]
  }, [routeOptions, selectedRouteStrategy])

  const routePaths: MapPath[] = useMemo(() => {
    if (!activeRouteOption) return []
    return journeyMapPaths(
      activeRouteOption.journey,
      leg => activeRouteOption.shapes?.[activeRouteOption.journey.legs.indexOf(leg)] ?? undefined,
    )
  }, [activeRouteOption])

  async function runSafeRouteComparison() {
    if (!bundle) return
    setRouteBusy(true)
    try {
      const departMin = /^\d{2}:\d{2}$/.test(departClock) ? parseClock(departClock) : 20 * 60 + 30
      const bucket: TimeBucket = departMin >= 20 * 60 || departMin < 6 * 60 ? 'NIGHT' : 'DAY'
      setTimeBucket(bucket)
      const segs = buildAssessedSegments(bundle, concerns, bucket, weights)
      const compared = await compareSmartSafeRoutes(originId, destinationId, departMin, evidence, segs, bundle.facilities)
      setRouteOptions(compared)
      setSelectedRouteStrategy('LOWER_CONCERN')
      setLayers(prev => ({ ...prev, route: true }))
    } finally {
      setRouteBusy(false)
    }
  }

  function handleSelectSegment(seg: AssessedSegment) {
    setSelectedSegId(seg.id)
    setFocusPoint({ lat: seg.center.lat, lon: seg.center.lon, label: seg.name })
  }

  function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault()
    if (!repConsent) {
      setRepStatus('Please confirm the privacy & moderation consent box first.')
      return
    }
    const area = corridorAreas.find(a => a.id === repAreaId) ?? corridorAreas[0]
    const meta = getCategoryMeta(repCategory)
    const { reports, created, duplicateTarget } = submitConcernReport(
      concerns,
      {
        category: repCategory,
        areaId: area.id,
        placeName: meta.sensitive ? area.label : area.placeNames[0],
        description: repDesc,
        observedAt: repTime,
        isAnonymous: repAnonymous,
        approxLat: meta.sensitive ? undefined : area.lat,
        approxLon: meta.sensitive ? undefined : area.lon,
        hasPhotoAttachment: meta.sensitive ? false : Boolean(repPhotoName),
      },
      itemKey,
    )
    onUpdateConcerns(reports)
    setRepDesc('')
    setRepPhotoName('')
    setRepConsent(false)
    setRepStatus(
      duplicateTarget
        ? `Submitted (${created.status}). Linked as corroboration to existing active observation in ${area.label}.`
        : `Submitted (${created.status}). Enters moderation review before affecting scores.`,
    )
  }

  const insightsStats = useMemo(() => {
    if (!assessedSegments.length) return null
    const scored = assessedSegments.filter(s => s.assessment.indicatorScore !== null)
    const lower = scored.filter(s => s.assessment.tier === 'LOWER').length
    const moderate = scored.filter(s => s.assessment.tier === 'MODERATE').length
    const elevated = scored.filter(s => s.assessment.tier === 'ELEVATED').length
    const higher = scored.filter(s => s.assessment.tier === 'HIGHER').length
    const insufficient = assessedSegments.length - scored.length
    const policeCount = bundle?.facilities.filter(f => f.kind === 'police').length ?? 0
    const medicalCount = bundle?.facilities.filter(f => f.kind === 'hospital' || f.kind === 'clinic').length ?? 0
    return { total: assessedSegments.length, lower, moderate, elevated, higher, insufficient, policeCount, medicalCount }
  }, [assessedSegments, bundle])

  const selectedMeta = getCategoryMeta(repCategory)

  return (
    <main className="si-page has-bottom-nav" id="main-content">
      <Header title="Safety Intelligence" />

      <div className="si-disclaimer" role="note">
        <Info size={18} aria-hidden />
        <p>{SAFETY_MANDATORY_DISCLAIMER}</p>
      </div>

      <nav className="si-subnav" aria-label="Safety Intelligence sections">
        {([
          ['map', 'Explore Safety Map', Layers],
          ['area', 'Check an Area', Search],
          ['routes', 'Safe Route Planner', Route],
          ['report', 'Report a Concern', Flag],
          ['insights', 'Safety Insights', BarChart3],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            className="choice-button si-subnav-btn"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={15} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {loadError && <p className="error" role="alert">{loadError}</p>}

      {!bundle ? (
        <p className="check-loading" role="status">Loading Pune Safety Intelligence geospatial bundle…</p>
      ) : (
        <div className="si-workspace">
          <div className="si-map-column">
            <div className="si-map-toolbar">
              <div className="choice-buttons" role="group" aria-label="Time-of-day context">
                {([
                  ['ALL_DAY', 'All day'],
                  ['DAY', 'Daytime'],
                  ['NIGHT', 'Nighttime'],
                ] as const).map(([bucket, label]) => (
                  <button
                    key={bucket}
                    type="button"
                    className="choice-button"
                    aria-pressed={timeBucket === bucket}
                    onClick={() => setTimeBucket(bucket)}
                  >
                    <Clock size={14} aria-hidden /> {label}
                  </button>
                ))}
              </div>
              <details className="si-layer-dropdown">
                <summary><Layers size={15} aria-hidden /> Layers ({Object.values(layers).filter(Boolean).length}/8)</summary>
                <div className="si-layer-list">
                  {LAYER_LABELS.map(item => (
                    <label key={item.id} className="si-layer-item">
                      <input
                        type="checkbox"
                        checked={layers[item.id]}
                        onChange={e => setLayers(prev => ({ ...prev, [item.id]: e.target.checked }))}
                      />
                      <span>
                        <strong>{item.label}</strong>
                        <small className="muted">{item.note}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </details>
            </div>

            <div className="si-map-frame">
              <SafetyMap
                segments={assessedSegments}
                facilities={bundle.facilities}
                pedestrianSegments={bundle.pedestrianSegments}
                concerns={concerns}
                layers={layers}
                timeBucket={timeBucket}
                selectedSegmentId={selectedSegment?.id}
                onSelectSegment={handleSelectSegment}
                routePaths={routePaths}
                focusPoint={focusPoint}
                simulateOfflineTiles={simulateOfflineTiles}
              />
            </div>

            <div className="si-legend-card" aria-label="Safety indicator colour guide">
              <div className="si-legend">
                <span><i style={{ background: '#10B981' }} /> <strong>Green:</strong> Lower concern (busier streets, mapped support)</span>
                <span><i style={{ background: '#EAB308' }} /> <strong>Yellow:</strong> Moderate concern</span>
                <span><i style={{ background: '#F59E0B' }} /> <strong>Orange:</strong> Elevated concern</span>
                <span><i style={{ background: '#DC2626' }} /> <strong>Red:</strong> Higher concern (sparse support / active reports)</span>
                <span><i style={{ background: '#6B7280' }} /> <strong>Grey:</strong> Insufficient data (not assumed safe)</span>
              </div>
              <p className="si-legend-markers muted">
                Map pins: <strong className="si-key-police">P</strong> Police · <strong className="si-key-med">H</strong> Hospital / Clinic · <strong>+N</strong> Nearby cluster (click/zoom) · <strong>Dots</strong> Community reports
              </p>
            </div>
          </div>

          <section className="si-panel" aria-label="Safety Intelligence details">
            {tab === 'map' && selectedSegment && (
              <div className="stage-stack">
                <div className="si-sector-header">
                  <div>
                    <span className="tag" style={{ color: selectedSegment.assessment.color }}>
                      {selectedSegment.assessment.assessmentLabel}
                    </span>
                    <h2>{selectedSegment.name}</h2>
                    <p className="muted">
                      Sector {selectedSegment.id} · {selectedSegment.metrics.streetSegments} OSM segments · {distanceLabel(selectedSegment.metrics.roadLengthM)} road network
                    </p>
                  </div>
                  <div className="si-score-badge">
                    <strong>{selectedSegment.assessment.indicatorScore ?? '—'}</strong>
                    <small>Indicator</small>
                  </div>
                </div>

                <div className="si-meta-pills">
                  <span className="tag">Data confidence: {selectedSegment.assessment.confidenceLabel} ({selectedSegment.assessment.confidenceScore}%)</span>
                  <span className="tag">Snapshot: {bundle.generatedOn}</span>
                  <span className="tag">Time lens: {timeBucket}</span>
                </div>

                <div className="street-card stage-stack compact">
                  <h3>Why this assessment?</h3>
                  <ul className="si-bullets">
                    {selectedSegment.assessment.contributingIndicators.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                  <p className="muted">
                    {selectedSegment.assessment.unverifiedNearbyCount} unverified observation(s) awaiting review (excluded from score).
                  </p>
                </div>

                <div className="street-card stage-stack compact">
                  <h3>Factor breakdown (transparent weights)</h3>
                  <ul className="si-factor-list">
                    {(Object.entries(selectedSegment.assessment.factors) as Array<
                      [keyof AssessedSegment['assessment']['factors'], AssessedSegment['assessment']['factors']['historicalCrime']]
                    >).map(([key, factor]) => (
                      <li key={key}>
                        <div className="inline-between">
                          <strong>{factorLabel(key)} ({Math.round(factor.weight * 100)}%)</strong>
                          <span className="tag">{factor.status === 'AVAILABLE' ? `${factor.score}/100` : factor.status.replace(/_/g, ' ')}</span>
                        </div>
                        <p className="muted">{factor.detail}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="street-card stage-stack compact">
                  <h3>Nearest mapped emergency facilities (OSM)</h3>
                  <ul className="si-facility-list">
                    {nearbyFacilities.map(fac => (
                      <li key={fac.id} className="inline-between">
                        <span><strong>{fac.name}</strong> · {fac.kind}</span>
                        <span className="muted">{distanceLabel(fac.distanceM)}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <details className="sources">
                  <summary><SlidersHorizontal size={14} aria-hidden /> Configure factor weights & view sources</summary>
                  <div className="stage-stack compact">
                    {(Object.keys(weights) as Array<keyof SafetyWeights>).map(key => (
                      <label key={key} className="si-weight-row">
                        <span>{factorLabel(key)}: {Math.round(weights[key] * 100)}%</span>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={Math.round(weights[key] * 100)}
                          onChange={e => setWeights(prev => ({ ...prev, [key]: Number(e.target.value) / 100 }))}
                        />
                      </label>
                    ))}
                    <Button variant="outline" onClick={() => setWeights(DEFAULT_SAFETY_WEIGHTS)}>Reset default weights</Button>
                    <ul>
                      {bundle.sources.map(src => (
                        <li key={src.id}>
                          <a href={src.url} target="_blank" rel="noopener noreferrer">{src.title}</a>
                          <p className="muted">Retrieved {src.retrieved}. {src.note}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </div>
            )}

            {tab === 'area' && (
              <div className="stage-stack">
                <h2>Check an Area (Pune Corridor)</h2>
                <label className="form-field">
                  <span>Search neighbourhood or sector</span>
                  <div className="search-field">
                    <Search size={18} aria-hidden />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={e => setSearchInput(e.target.value)}
                      placeholder="Try Kharadi, Ramwadi, Deccan, Vanaz…"
                    />
                  </div>
                </label>

                <div className="choice-buttons">
                  {corridorAreas.map(area => (
                    <button
                      key={area.id}
                      type="button"
                      className="choice-button"
                      onClick={() => {
                        setSearchInput(area.label.split(' ')[0])
                        const match = assessedSegments.find(s => s.areaId === area.id)
                        if (match) handleSelectSegment(match)
                      }}
                    >
                      {area.label}
                    </button>
                  ))}
                </div>

                {selectedSegment && selectedDayVsNight && (
                  <div className="street-card stage-stack compact">
                    <h3>Time-aware comparison: {selectedSegment.name}</h3>
                    <div className="si-day-night-grid">
                      <div className="metric-card">
                        <span>Daytime mapped activity</span>
                        <strong>{selectedDayVsNight.day.indicatorScore ?? '—'} ({selectedDayVsNight.day.assessmentLabel})</strong>
                        <small className="muted">{selectedSegment.metrics.dayOpenPois} mapped daytime venues</small>
                      </div>
                      <div className="metric-card">
                        <span>Nighttime mapped activity</span>
                        <strong>{selectedDayVsNight.night.indicatorScore ?? '—'} ({selectedDayVsNight.night.assessmentLabel})</strong>
                        <small className="muted">{selectedSegment.metrics.nightOpenPois} mapped late-evening venues</small>
                      </div>
                    </div>
                    <p className="muted">
                      Note: Time-aware shifts reflect OSM opening hours and timestamped community reports—never time-of-day crime predictions, as NCRB totals lack hourly timestamps.
                    </p>
                  </div>
                )}

                <div className="stage-stack compact">
                  <h3>Matching sectors ({areaSearchResults.length})</h3>
                  {areaSearchResults.map(seg => (
                    <button
                      key={seg.id}
                      type="button"
                      className={`route-card si-area-row ${seg.id === selectedSegment?.id ? 'route-card-selected' : ''}`}
                      onClick={() => handleSelectSegment(seg)}
                    >
                      <div className="inline-between">
                        <strong>{seg.name}</strong>
                        <span className="tag" style={{ color: seg.assessment.color }}>
                          {seg.assessment.assessmentLabel}
                        </span>
                      </div>
                      <p className="muted">
                        Confidence: {seg.assessment.confidenceLabel} · Police {seg.metrics.nearestPoliceM ? distanceLabel(seg.metrics.nearestPoliceM) : 'N/A'} · {seg.metrics.mappedPois} mapped POIs
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === 'routes' && (
              <div className="stage-stack">
                <h2>Smart Safe Route Planner</h2>
                <p className="muted">
                  Compares computed Pune corridor routes across travel time, mapped street activity, nearby police/medical infrastructure, and data confidence. No route is guaranteed safe.
                </p>
                <div className="si-route-form">
                  <label className="form-field">
                    <span>Origin</span>
                    <select value={originId} onChange={e => setOriginId(e.target.value)}>
                      {corridor.origins.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Destination</span>
                    <select value={destinationId} onChange={e => setDestinationId(e.target.value)}>
                      {corridor.destinations.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Departure time (Pune)</span>
                    <input type="time" value={departClock} onChange={e => setDepartClock(e.target.value)} />
                  </label>
                </div>
                <Button onClick={() => void runSafeRouteComparison()} disabled={routeBusy}>
                  <Navigation size={16} aria-hidden /> {routeBusy ? 'Analysing corridor routes…' : 'Compare Safe Route Options'}
                </Button>

                {routeOptions.length > 0 && (
                  <div className="stage-stack">
                    {routeOptions.map(opt => {
                      const isSel = opt.strategy === activeRouteOption?.strategy
                      return (
                        <article
                          key={opt.strategy}
                          className={`route-card ${isSel ? 'route-card-selected' : ''}`}
                        >
                          <div className="inline-between">
                            <span className="tag">{opt.strategy.replace('_', ' ')}</span>
                            <strong>{opt.journey.totalMin} min · ₹{opt.journey.fare}</strong>
                          </div>
                          <h3>{opt.strategyLabel}</h3>
                          <p className="muted">
                            {formatClock(opt.journey.departMin)} → {formatClock(opt.journey.arriveMin)} · Walk {distanceLabel(opt.journey.walkM)} · Quiet stretches {distanceLabel(opt.darkM)}
                          </p>
                          <div className="si-meta-pills">
                            <span className="tag">
                              Avg concern: {opt.safetySummary.avgConcernScore ?? '—'}/100
                            </span>
                            <span className="tag">
                              Street activity: {opt.streetScore ?? '—'}/100
                            </span>
                            <span className="tag">
                              Nearby emergency POIs: {opt.safetySummary.nearbyEmergencyCount}
                            </span>
                            <span className="tag">
                              Confidence: {opt.safetySummary.confidenceLabel}
                            </span>
                          </div>
                          <p>{opt.explanation}</p>
                          <div className="inline-actions">
                            <Button
                              variant={isSel ? 'primary' : 'outline'}
                              onClick={() => {
                                setSelectedRouteStrategy(opt.strategy)
                                setLayers(prev => ({ ...prev, route: true }))
                              }}
                            >
                              {isSel ? 'Shown on Map' : 'Preview on Map'}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => onOpenRouteInPlanner(originId, destinationId, opt.journey.departMin)}
                            >
                              <Compass size={15} aria-hidden /> Open in Journey Planner
                            </Button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === 'report' && (
              <div className="stage-stack">
                <h2>Report a Safety Concern</h2>
                <p className="muted">
                  Reports distinguish <strong>Unverified community observations</strong> from <strong>Moderated reports</strong> and <strong>Officially documented data</strong>. Reporter identity is never published.
                </p>
                <form className="stage-stack compact" onSubmit={handleSubmitReport}>
                  <label className="form-field">
                    <span>Category</span>
                    <select value={repCategory} onChange={e => setRepCategory(e.target.value as ConcernCategory)}>
                      {concernCategories.map(c => <option key={c.id} value={c.id}>{c.defaultLabel}</option>)}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Approximate corridor area</span>
                    <select value={repAreaId} onChange={e => setRepAreaId(e.target.value)}>
                      {corridorAreas.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Date & time observed</span>
                    <input type="datetime-local" value={repTime} onChange={e => setRepTime(e.target.value)} />
                  </label>
                  <label className="form-field">
                    <span>Observation description (no personal names or phone numbers)</span>
                    <textarea
                      maxLength={400}
                      value={repDesc}
                      onChange={e => setRepDesc(e.target.value)}
                      placeholder="Example: Two streetlights out along footpath stretch near bus bay."
                    />
                  </label>
                  {!selectedMeta.sensitive ? (
                    <label className="form-field">
                      <span>Optional supporting photograph (metadata only; kept private in local demo)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => setRepPhotoName(e.target.files?.[0]?.name ?? '')}
                      />
                    </label>
                  ) : (
                    <p className="warning">
                      <ShieldAlert size={15} aria-hidden /> Sensitive category: exact coordinates and photo attachments are disabled to protect reporters.
                    </p>
                  )}
                  <label className="consent-row">
                    <input type="checkbox" checked={repAnonymous} onChange={e => setRepAnonymous(e.target.checked)} />
                    <span>Submit anonymously (never store or publish user contact details)</span>
                  </label>
                  <label className="consent-row">
                    <input type="checkbox" checked={repConsent} onChange={e => setRepConsent(e.target.checked)} />
                    <span>I understand this enters moderation review before affecting route scores.</span>
                  </label>
                  <Button type="submit">Submit Safety Observation</Button>
                  {repStatus && <p className="lime" role="status">{repStatus}</p>}
                </form>

                <div className="street-card stage-stack compact">
                  <div className="inline-between">
                    <h3>Recent community observations ({concerns.length})</h3>
                    <Button variant="text" onClick={onOpenInsights}>Moderation Queue →</Button>
                  </div>
                  {concerns.slice(0, 4).map(c => (
                    <div key={c.id} className="si-obs-row">
                      <div className="inline-between">
                        <strong>{getCategoryMeta(c.category).defaultLabel}</strong>
                        <span className="tag">
                          {c.status === 'MODERATED' || c.status === 'ASSIGNED' || c.status === 'IN_PROGRESS'
                            ? 'Moderated report'
                            : c.status === 'RESOLVED'
                              ? 'Resolved'
                              : 'Unverified observation'}
                        </span>
                      </div>
                      <p className="muted">{c.areaLabel} · {c.corroborations} confirmations</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'insights' && insightsStats && (
              <div className="stage-stack">
                <h2>Safety Intelligence & Data Coverage</h2>
                <div className="insights-metrics">
                  <div className="metric-card"><span>Assessed sectors</span><strong>{insightsStats.total}</strong></div>
                  <div className="metric-card"><span>Police stations (OSM)</span><strong>{insightsStats.policeCount}</strong></div>
                  <div className="metric-card"><span>Hospitals & clinics (OSM)</span><strong>{insightsStats.medicalCount}</strong></div>
                  <div className="metric-card"><span>Elevated/Higher sectors</span><strong>{insightsStats.elevated + insightsStats.higher}</strong></div>
                </div>

                <div className="street-card stage-stack compact">
                  <h3><AlertTriangle size={16} aria-hidden /> Official Crime Data Status ({bundle.crimeContext.cityId.toUpperCase()})</h3>
                  <p>
                    Granularity: <strong>{bundle.crimeContext.granularity}</strong> · Street-level available: <strong>No</strong>
                  </p>
                  <p className="muted">
                    {bundle.crimeContext.limitations[0]} {bundle.crimeContext.limitations[1]}
                  </p>
                  {bundle.crimeContext.verifiedQualitativeContext.map((item, i) => (
                    <p key={i} className="lime">
                      <CheckCircle2 size={14} aria-hidden /> {item.jurisdiction} ({item.publicationYear}): {item.metric} = {item.value}% ({item.sourceRef})
                    </p>
                  ))}
                </div>

                <div className="street-card stage-stack compact">
                  <h3><PhoneCall size={16} aria-hidden /> Verified Emergency Contacts (India)</h3>
                  <ul className="si-facility-list">
                    {bundle.city.emergencyContacts.map(c => (
                      <li key={c.id} className="inline-between">
                        <span><strong>{c.label}</strong></span>
                        <a href={`tel:${c.number}`} className="tag"><Shield size={12} aria-hidden /> Call {c.number}</a>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button variant="outline" onClick={onOpenInsights}>
                  Open Institutional Raasta Insights & Moderation
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
