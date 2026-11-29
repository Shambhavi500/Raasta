import { BusFront, CarTaxiFront, Check, Footprints, MapPin, Minus, Plus, RotateCcw, Route, Shield, Ticket, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatClock, snapCustomPath, type CustomPathResult, type LatLon, type Place } from '../engine'
import MapPanel, { type MapPath, type MapPin as MapPanelPin } from '../MapPanel'
import type { PublicConcernReport } from '../safety-platform/types'
import { Back, Button, MapLayout, distanceLabel } from '../ui'
import {
  buildCustomRouteAssessment,
  calculateCustomTransportMetrics,
  pathDistanceM,
  segmentsToMapPaths,
} from './customRouteAssess'
import type { CustomRouteAssessment, CustomTransportMode } from './customRouteTypes'

export interface CustomRouteDrawerProps {
  origin: Place & { id: string }
  destination: Place & { id: string }
  departMin: number
  concerns: PublicConcernReport[]
  existingRoute?: CustomRouteAssessment | null
  compareBaseline?: {
    fastestMin: number
    cheapestFare: number
    lowestConcernScore: number | null
    balancedMin: number
  }
  simulateOfflineTiles?: boolean
  onSave: (assessment: CustomRouteAssessment) => void
  onBook?: (assessment: CustomRouteAssessment) => void
  onCancel: () => void
}

const TRANSPORT_OPTIONS: { id: Exclude<CustomTransportMode, 'UNSPECIFIED'>; label: string; icon: typeof Footprints }[] = [
  { id: 'WALK', label: 'Walk', icon: Footprints },
  { id: 'AUTO', label: 'Auto', icon: CarTaxiFront },
  { id: 'BUS', label: 'Bus', icon: BusFront },
]

export function CustomRouteDrawer({
  origin,
  destination,
  departMin,
  concerns,
  existingRoute,
  compareBaseline,
  simulateOfflineTiles = false,
  onSave,
  onBook,
  onCancel,
}: CustomRouteDrawerProps) {
  // Ordered intermediate waypoints only: Origin -> P1 -> P2 -> ... (Destination connects ONLY on Finish)
  const [waypoints, setWaypoints] = useState<LatLon[]>(() => existingRoute?.waypoints ?? [])
  const [history, setHistory] = useState<LatLon[][]>([])
  const [transportMode, setTransportMode] = useState<CustomTransportMode>(
    () => existingRoute?.transportMode ?? 'UNSPECIFIED',
  )
  const [isDrawing, setIsDrawing] = useState(true)
  const [snappingLive, setSnappingLive] = useState(false)
  const [liveSnap, setLiveSnap] = useState<CustomPathResult | null>(null)
  const [assessing, setAssessing] = useState(false)
  const [assessError, setAssessError] = useState('')
  const [assessment, setAssessment] = useState<CustomRouteAssessment | null>(existingRoute ?? null)
  const liveRequestRef = useRef(0)
  const finishRequestRef = useRef(0)

  const originPoint: LatLon = useMemo(() => ({ lat: origin.lat, lon: origin.lon }), [origin.lat, origin.lon])
  const destinationPoint: LatLon = useMemo(() => ({ lat: destination.lat, lon: destination.lon }), [destination.lat, destination.lon])
  const streetTravelMode = transportMode === 'AUTO' || transportMode === 'BUS' ? 'DRIVE' : 'WALK'

  // Sequential street snapping during drawing: strictly [Origin, ...waypoints] — NEVER Destination!
  useEffect(() => {
    if (!isDrawing) return
    const reqId = ++liveRequestRef.current
    if (waypoints.length === 0) {
      setLiveSnap(null)
      setSnappingLive(false)
      return
    }
    setSnappingLive(true)
    const sequence = [originPoint, ...waypoints]
    void snapCustomPath(sequence, departMin, streetTravelMode, false)
      .then(result => {
        if (reqId !== liveRequestRef.current) return
        setLiveSnap(result)
      })
      .catch(() => {
        if (reqId !== liveRequestRef.current) return
        setLiveSnap(null)
      })
      .finally(() => {
        if (reqId === liveRequestRef.current) {
          setSnappingLive(false)
        }
      })
  }, [isDrawing, waypoints, originPoint, departMin, streetTravelMode])

  const livePreviewDistanceM = useMemo(() => {
    if (waypoints.length === 0) return 0
    if (liveSnap && liveSnap.totalDistanceM > 0) return liveSnap.totalDistanceM
    return Math.round(pathDistanceM([originPoint, ...waypoints]))
  }, [waypoints, liveSnap, originPoint])

  const initialFocusPoints = useMemo<LatLon[]>(
    () => [originPoint, destinationPoint],
    [originPoint, destinationPoint],
  )

  const previewPins = useMemo<MapPanelPin[]>(() => {
    const displayedWaypoints = !isDrawing && assessment?.snappedWaypoints?.length === waypoints.length
      ? assessment.snappedWaypoints
      : (isDrawing && liveSnap?.snappedWaypoints?.length === waypoints.length + 1
          ? liveSnap.snappedWaypoints.slice(1)
          : waypoints)

    return [
      { point: originPoint, label: `Origin: ${origin.name}`, kind: 'origin' },
      ...displayedWaypoints.map((wp, index) => ({
        point: wp,
        label: `Waypoint ${index + 1}`,
        kind: 'waypoint' as const,
        badge: index + 1,
      })),
      { point: destinationPoint, label: `Destination: ${destination.name}`, kind: 'destination' },
    ]
  }, [isDrawing, assessment, liveSnap, waypoints, originPoint, origin.name, destinationPoint, destination.name])

  const previewPaths = useMemo<MapPath[]>(() => {
    if (!isDrawing) {
      if (!assessment) return []
      return segmentsToMapPaths(assessment.segments)
    }
    // While drawing: zero lines when no waypoints; otherwise strictly Origin -> P1 -> ... -> Pk (NO Destination!)
    if (waypoints.length === 0) return []
    if (liveSnap && liveSnap.segments.length === waypoints.length) {
      return segmentsToMapPaths(liveSnap.segments)
    }
    // Fallback while worker is snapping: show ONLY sequential unverified prefix Origin -> ... -> Pk
    return [{
      points: [originPoint, ...waypoints],
      mode: 'CUSTOM_UNVERIFIED',
      approximate: true,
      classification: 'APPROXIMATE',
    }]
  }, [isDrawing, assessment, waypoints, liveSnap, originPoint])

  function updateWaypoints(next: LatLon[]) {
    setHistory(prev => [...prev, waypoints])
    setWaypoints(next)
    setAssessment(null)
    setAssessError('')
  }

  function handleMapClick(point: LatLon) {
    if (!isDrawing) return
    updateWaypoints([...waypoints, { lat: point.lat, lon: point.lon }])
  }

  function handleAddMidpoint() {
    if (!isDrawing) return
    const prev = waypoints.at(-1) ?? originPoint
    const midpoint: LatLon = {
      lat: (prev.lat + destinationPoint.lat) / 2,
      lon: (prev.lon + destinationPoint.lon) / 2,
    }
    updateWaypoints([...waypoints, midpoint])
  }

  function handleRemoveLast() {
    if (!isDrawing || waypoints.length === 0) return
    updateWaypoints(waypoints.slice(0, -1))
  }

  function handleUndo() {
    if (!isDrawing || history.length === 0) return
    const previous = history[history.length - 1]
    setHistory(prev => prev.slice(0, -1))
    setWaypoints(previous)
    setAssessment(null)
    setAssessError('')
  }

  function handleClear() {
    if (!isDrawing) return
    liveRequestRef.current += 1
    setLiveSnap(null)
    setSnappingLive(false)
    if (waypoints.length > 0) {
      updateWaypoints([])
    }
  }

  async function runFinishAssessment(modeOverride?: CustomTransportMode) {
    const activeMode = modeOverride ?? transportMode
    const reqId = ++finishRequestRef.current
    liveRequestRef.current += 1
    setIsDrawing(false)
    setAssessing(true)
    setAssessError('')
    try {
      const result = await buildCustomRouteAssessment({
        originId: origin.id,
        destinationId: destination.id,
        originName: origin.name,
        destinationName: destination.name,
        originPoint,
        destinationPoint,
        waypoints,
        departMin,
        transportMode: activeMode,
        concerns,
      })
      if (reqId !== finishRequestRef.current) return
      setAssessment(result)
    } catch {
      if (reqId !== finishRequestRef.current) return
      setAssessError('Could not assess custom route. You can edit the path or retry finishing.')
    } finally {
      if (reqId === finishRequestRef.current) {
        setAssessing(false)
      }
    }
  }

  function handleSelectTransportMode(mode: Exclude<CustomTransportMode, 'UNSPECIFIED'>) {
    setTransportMode(mode)
    if (!isDrawing && assessment) {
      // Re-snap if switching between WALK and DRIVE street rules, or recalculate fare/duration immediately
      const priorStreetMode = assessment.transportMode === 'AUTO' || assessment.transportMode === 'BUS' ? 'DRIVE' : 'WALK'
      const nextStreetMode = mode === 'AUTO' || mode === 'BUS' ? 'DRIVE' : 'WALK'
      if (priorStreetMode !== nextStreetMode) {
        void runFinishAssessment(mode)
      } else {
        const nextMetrics = calculateCustomTransportMetrics(
          assessment.totalDistanceM,
          departMin,
          mode,
          assessment.isRoadNetworkValidated,
        )
        const nextWarnings = assessment.warnings.filter(w => !w.startsWith('Fares are not estimated'))
        if (nextMetrics.estimatedFare === null) {
          nextWarnings.unshift('Fares are not estimated until a supported transport mode is selected on a road-validated route.')
        }
        setAssessment({
          ...assessment,
          transportMode: mode,
          estimatedDurationMin: nextMetrics.estimatedDurationMin,
          estimatedFare: nextMetrics.estimatedFare,
          fareBasisLabel: nextMetrics.fareBasisLabel,
          onePassEligible: nextMetrics.onePassEligible,
          warnings: nextWarnings,
        })
      }
    }
  }

  function handleEditRoute() {
    finishRequestRef.current += 1
    setAssessing(false)
    setAssessError('')
    setIsDrawing(true)
  }

  function handleSave() {
    if (!assessment || isDrawing || assessing) return
    onSave(assessment)
  }

  return (
    <MapLayout
      kind="compare"
      map={
        <MapPanel
          drawingMode={isDrawing}
          onMapClick={handleMapClick}
          paths={previewPaths}
          pins={previewPins}
          focusPoints={initialFocusPoints}
          preserveViewport={isDrawing}
          simulateOfflineTiles={simulateOfflineTiles}
        />
      }
      overlay={
        <div className="map-top">
          <Back floating onClick={onCancel} />
        </div>
      }
      action={
        <div className="inline-actions">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          {isDrawing ? (
            <Button onClick={() => void runFinishAssessment()}>
              <Check size={18} aria-hidden />
              Finish drawing
            </Button>
          ) : (
            <Button onClick={handleSave} disabled={assessing || !assessment}>
              <Check size={18} aria-hidden />
              Save route
            </Button>
          )}
        </div>
      }
    >
      <div className="stage-stack compact">
        <div className="inline-between">
          <div>
            <h1>Draw custom route</h1>
            <p className="muted trip-label">
              {origin.name} → {destination.name} · Depart {formatClock(departMin)}
            </p>
          </div>
          <span className="tag">{isDrawing ? 'Drawing mode' : 'Assessed'}</span>
        </div>

        {isDrawing ? (
          <section className="street-card stage-stack compact" aria-label="Route drawing controls">
            <p className="muted">
              Tap the map to place waypoints sequentially (Origin → P1 → P2…). Destination connects only when you click <strong>Finish drawing</strong>.
            </p>
            <dl className="metric-row">
              <div>
                <dt>Waypoints</dt>
                <dd>{waypoints.length}</dd>
              </div>
              <div>
                <dt>Path so far</dt>
                <dd>{waypoints.length === 0 ? '0 m' : distanceLabel(livePreviewDistanceM)}</dd>
              </div>
              <div>
                <dt>Snapping</dt>
                <dd>{waypoints.length === 0 ? 'Ready' : snappingLive ? 'Routing…' : liveSnap?.isRoadNetworkValidated ? 'Road-snapped' : 'Unverified'}</dd>
              </div>
            </dl>
            <div className="inline-actions">
              <Button variant="outline" onClick={handleAddMidpoint}>
                <Plus size={16} aria-hidden />
                Add midpoint
              </Button>
              <Button variant="outline" onClick={handleRemoveLast} disabled={waypoints.length === 0}>
                <Minus size={16} aria-hidden />
                Remove last waypoint
              </Button>
              <Button variant="outline" onClick={handleUndo} disabled={history.length === 0}>
                <RotateCcw size={16} aria-hidden />
                Undo
              </Button>
              <Button variant="outline" onClick={handleClear} disabled={waypoints.length === 0}>
                <Trash2 size={16} aria-hidden />
                Clear route
              </Button>
            </div>
            {waypoints.length > 0 && (
              <p className="muted">
                <MapPin size={14} aria-hidden /> {waypoints.length} custom {waypoints.length === 1 ? 'waypoint' : 'waypoints'} placed sequentially.
              </p>
            )}
          </section>
        ) : (
          <section className="stage-stack compact" aria-label="Custom route assessment">
            <div className="inline-between">
              <h2>Assessment summary</h2>
              <Button variant="outline" onClick={handleEditRoute}>
                Edit route
              </Button>
            </div>

            {assessing && (
              <p className="check-loading" role="status">
                Snapping final segment to destination and running Safety Intelligence assessment…
              </p>
            )}

            {assessError && (
              <div className="stage-stack compact">
                <p className="error" role="alert">{assessError}</p>
                <Button variant="outline" onClick={() => void runFinishAssessment()}>
                  Retry assessment
                </Button>
              </div>
            )}

            {!assessing && assessment && (
              <div className="stage-stack compact">
                <div className="si-meta-pills">
                  <span className="tag">User-defined</span>
                  <span className={`tag ${assessment.isRoadNetworkValidated ? 'report-verified' : 'report-unverified'}`}>
                    {assessment.isRoadNetworkValidated
                      ? `Road-snapped (${assessment.snappedSegmentCount}/${assessment.totalSegmentCount} segments)`
                      : 'Manually drawn, unverified path'}
                  </span>
                </div>

                <div className="street-card stage-stack compact" role="group" aria-label="Select transport mode">
                  <strong>Select transport mode</strong>
                  <p className="muted">
                    {transportMode === 'UNSPECIFIED'
                      ? 'Choose Walk, Auto, or Bus to calculate travel duration, Raasta fare, and OnePass eligibility.'
                      : assessment.fareBasisLabel}
                  </p>
                  <div className="choice-buttons">
                    {TRANSPORT_OPTIONS.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        className="choice-button"
                        aria-pressed={transportMode === id}
                        onClick={() => handleSelectTransportMode(id)}
                      >
                        <span className="inline-icon-title">
                          <Icon size={15} aria-hidden />
                          {label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <dl className="metric-row">
                  <div>
                    <dt>Mapped distance</dt>
                    <dd>{distanceLabel(assessment.totalDistanceM)}</dd>
                  </div>
                  <div>
                    <dt>Est. duration</dt>
                    <dd>
                      {assessment.estimatedDurationMin !== null
                        ? `${assessment.estimatedDurationMin} min`
                        : transportMode === 'UNSPECIFIED' ? 'Select mode' : 'Unverified'}
                    </dd>
                  </div>
                  <div>
                    <dt>Est. fare</dt>
                    <dd>
                      {assessment.estimatedFare !== null
                        ? `₹${assessment.estimatedFare}`
                        : transportMode === 'UNSPECIFIED' ? 'Select mode' : 'N/A'}
                    </dd>
                  </div>
                </dl>

                {onBook && (
                  assessment.onePassEligible ? (
                    <Button variant="outline" onClick={() => onBook(assessment)}>
                      <Ticket size={16} aria-hidden />
                      Book Demo OnePass ({transportMode === 'AUTO' ? 'Auto' : 'Bus'})
                    </Button>
                  ) : (
                    <p className="muted" style={{ fontSize: '.82rem' }}>
                      OnePass demo booking is enabled only for road-validated Auto or Bus routes.
                    </p>
                  )
                )}

                <div className="street-card stage-stack compact">
                  <h3 className="inline-icon-title">
                    <Shield size={16} aria-hidden />
                    Safety Intelligence
                  </h3>
                  <p>
                    <strong>Observed concern:</strong>{' '}
                    {assessment.safetySummary.avgConcernScore !== null
                      ? `${assessment.safetySummary.avgConcernScore}/100 avg (max ${assessment.safetySummary.maxConcernScore}/100)`
                      : 'Insufficient sector data'}
                  </p>
                  <p className="muted">
                    <strong>Evidence confidence:</strong> {assessment.safetySummary.confidenceLabel} ({assessment.safetySummary.confidenceScore}%)
                  </p>
                  <p className="muted">
                    <strong>Nearby facilities (800 m):</strong> {assessment.nearbyPoliceCount} police · {assessment.nearbyHospitalCount} hospitals
                  </p>
                  <p className="muted">
                    <strong>Active moderated concerns:</strong> {assessment.activeModeratedConcernsCount}
                    {' · '}
                    <strong>Insufficient-data sectors:</strong> {assessment.insufficientDataSectorsCount} of {assessment.safetySummary.segmentCount}
                  </p>
                  {assessment.streetIndicators && (
                    <p className="muted">
                      <strong>Street indicators:</strong> {assessment.streetIndicators.openPlaces} open places ·{' '}
                      {assessment.streetIndicators.helpPoints} help points · {assessment.streetIndicators.cameras} cameras ·{' '}
                      {distanceLabel(assessment.streetIndicators.darkM)} quiet stretches (longest gap {distanceLabel(assessment.streetIndicators.longestGapM)})
                    </p>
                  )}
                </div>

                {compareBaseline && (
                  <div className="street-card stage-stack compact">
                    <h3 className="inline-icon-title">
                      <Route size={16} aria-hidden />
                      Comparison against corridor options
                    </h3>
                    <p className="muted">
                      {assessment.estimatedDurationMin !== null
                        ? `${transportMode} estimate ${assessment.estimatedDurationMin} min vs Fastest ${compareBaseline.fastestMin} min and Balanced ${compareBaseline.balancedMin} min.`
                        : `Corridor Fastest ${compareBaseline.fastestMin} min, Balanced ${compareBaseline.balancedMin} min.`}
                    </p>
                    <p className="muted">
                      {assessment.safetySummary.avgConcernScore !== null && compareBaseline.lowestConcernScore !== null
                        ? `Observed concern ${assessment.safetySummary.avgConcernScore}/100 vs Lowest-concern corridor option ${compareBaseline.lowestConcernScore}/100.`
                        : `Lowest-concern corridor option: ${compareBaseline.lowestConcernScore !== null ? `${compareBaseline.lowestConcernScore}/100` : 'Insufficient data'}.`}
                    </p>
                    <p className="muted">
                      {assessment.estimatedFare !== null
                        ? `Estimated fare ₹${assessment.estimatedFare} vs cheapest corridor option ₹${compareBaseline.cheapestFare}.`
                        : `Cheapest transit/auto fare is ₹${compareBaseline.cheapestFare}.`}
                    </p>
                  </div>
                )}

                {assessment.warnings.length > 0 && (
                  <ul className="cautions">
                    {assessment.warnings.map((warning, index) => (
                      <li key={index}>
                        <TriangleAlert size={16} aria-hidden />
                        <span>{warning}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </MapLayout>
  )
}
