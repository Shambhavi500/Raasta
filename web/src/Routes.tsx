import { BusFront, CarTaxiFront, Check, ChevronRight, CircleCheck, CircleHelp, Eye, Footprints, Minus, Play, Plus, Route, Ticket, TrainFront, TriangleAlert } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { BookingAssistant } from './booking/BookingAssistant'
import type { AutoProviderId, BookingDraft, OnePassJourneyPass } from './booking/types'
import { segmentsToMapPaths } from './custom-route/customRouteAssess'
import { CustomRouteCard } from './custom-route/CustomRouteCard'
import type { CustomRouteAssessment } from './custom-route/customRouteTypes'
import {
  cautionLabel, classificationLabels, corridor, dataChecks, formatClock, passengerGeometryLabels, routeLabel, tradeoffs,
  type Evidence, type Journey, type JourneyRoutes, type Leg, type PlanResult, type RankedJourney, type TravelPreferences,
} from './engine'
import MapPanel from './MapPanel'
import { journeyMapPaths, journeyMapPins, legGeometryInfo } from './mapGeometry'
import { PreferencesSummary, Sources, TripLabel, type TripInput } from './Planner'
import { Action, Back, Button, Header, MapLayout, distanceLabel, localDate } from './ui'

export type RouteChoice = { ranked: RankedJourney; street: JourneyRoutes | null }
export type RouteVariant = 'shortest' | 'safest'
export type PlanSnapshot = {
  result: PlanResult
  options: RouteChoice[]
  preferences: TravelPreferences
  departure: number
  streetFailed: boolean
}

const modeIcons = { WALK: Footprints, BUS: BusFront, METRO: TrainFront, AUTO: CarTaxiFront }
const modeNames = { WALK: 'Walk', BUS: 'Bus', METRO: 'Metro', AUTO: 'Auto' }
const bases = {
  TIMETABLE: 'Published timetable',
  OFFICIAL_FARE: 'Official fare chart',
  REPORTED: 'Published rate or schedule',
  ESTIMATE: 'Estimate',
  MAP_ROUTE: 'Mapped distance',
}
const highlightReasons = {
  FASTEST: 'Fastest option',
  CHEAPEST: 'Lowest fare',
  LEAST_WAITING: 'Least waiting',
  FEWEST_CHANGES: 'Fewest transfers',
}

export function ModeIcon({ mode, small = false, route }: { mode: Leg['mode']; small?: boolean; route?: string }) {
  const Icon = modeIcons[mode]
  const chip = small && mode === 'BUS' && route
  return <span className={`mode-icon mode-${mode.toLowerCase()} ${small ? 'mode-small' : ''} ${chip ? 'mode-route' : ''}`} role={small ? 'img' : undefined}
    aria-label={small ? [modeNames[mode], route].filter(Boolean).join(' ') : undefined} aria-hidden={small ? undefined : true}>
    <Icon size={small ? 14 : 21} aria-hidden />{chip}
  </span>
}

export function deriveRoute(choice: RouteChoice, variant: RouteVariant) {
  const route = choice.street
  return {
    journey: route?.[variant] ?? choice.ranked.journey,
    shapes: variant === 'shortest' ? route?.shortestShapes : route?.safestShapes,
    exposure: variant === 'shortest' ? route?.shortestExposure : route?.safestExposure,
  }
}

export function mapPaths(journey: Journey, shapes?: JourneyRoutes['shortestShapes']) {
  return journeyMapPaths(journey, leg => shapes?.[journey.legs.indexOf(leg)] ?? undefined)
}

export function legTitle(leg: Leg) {
  switch (leg.mode) {
    case 'WALK': return `Walk to ${leg.to}`
    case 'BUS': return `Bus ${leg.route} to ${leg.to}`
    case 'METRO': return `${leg.route ?? 'Metro'} to ${leg.to}`
    case 'AUTO': return `Auto to ${leg.to}`
  }
}

export function LegList({ journey, activeIndex, detailed = false }: { journey: Journey; activeIndex?: number; detailed?: boolean }) {
  return <ol className="legs">
    {journey.legs.map((leg, index) => <li key={`${leg.mode}-${index}`} aria-current={index === activeIndex ? 'step' : undefined}>
      <ModeIcon mode={leg.mode} />
      <div className="leg-content">
        <strong>{legTitle(leg)}</strong>
        <p className="muted">{formatClock(leg.startMin)} · {leg.moveMin} min{leg.waitMin > 0 && ` · wait ${leg.waitMin} min`}{leg.distanceM !== undefined && ` · ${distanceLabel(leg.distanceM)}`}</p>
        {detailed && <p>From {leg.from}{leg.mode !== 'WALK' && ` · depart ${formatClock(leg.startMin + leg.waitMin)}`}</p>}
        {detailed && <p className="muted">Time: {bases[leg.timeBasis]}{leg.fareBasis && ` · Fare: ${bases[leg.fareBasis]}`}</p>}
        {detailed && <p className="muted">Map shape: {passengerGeometryLabels[legGeometryInfo(leg).classification]} ({classificationLabels[legGeometryInfo(leg).classification]})</p>}
      </div>
      <strong className="leg-fare">{leg.mode !== 'WALK' ? (leg.mode === 'BUS' && !leg.fareBasis ? 'Unknown fare' : `₹${leg.fare}`) : ''}{index === activeIndex && <span className="current-dot" />}</strong>
    </li>)}
  </ol>
}

export function Cautions({ journey }: { journey: Journey }) {
  if (!journey.cautions.length) return null
  return <ul className="cautions">{journey.cautions.map((caution, index) =>
    <li key={index}><TriangleAlert size={16} aria-hidden /><span>{cautionLabel(caution)}</span></li>)}</ul>
}

function TradeOffs({ journey, reference, evidence, exposure, otherExposure }: {
  journey: Journey; reference?: Journey; evidence: Evidence[]; exposure?: JourneyRoutes['safestExposure']
  otherExposure?: JourneyRoutes['safestExposure']
}) {
  const points = tradeoffs(journey, reference, evidence, exposure, otherExposure)
  if (!points.pros.length && !points.cons.length) return null
  return <ul className="trade-offs">
    {points.pros.map(point => <li key={point}><Plus size={15} aria-label="Advantage" />{point}</li>)}
    {points.cons.map(point => <li key={point}><Minus size={15} aria-label="Trade-off" />{point}</li>)}
  </ul>
}

function primaryReason(choice: RouteChoice, journey: Journey, recommended?: boolean) {
  if (journey.retriesFailedRoute) return `Next scheduled bus ${journey.busRoute}`
  const firstHighlight = choice.ranked.highlights[0]
  if (firstHighlight) return highlightReasons[firstHighlight]
  if (recommended) return 'Best match for your priorities'
  return `${journey.confidence[0] + journey.confidence.slice(1).toLowerCase()} confidence`
}

export function RouteCard({
  choice, reference, evidence, variant, recommended, selected, onSelect, onViewRoute, onBook, onStartRoute, note,
}: {
  choice: RouteChoice; reference?: RouteChoice; evidence: Evidence[]; variant: RouteVariant
  recommended?: boolean; selected?: boolean; onSelect: () => void
  onViewRoute?: () => void; onBook?: () => void; onStartRoute?: () => void; note?: ReactNode
}) {
  const { journey, shapes, exposure } = deriveRoute(choice, variant)
  const other = reference ? deriveRoute(reference, variant) : undefined
  const name = journey.retriesFailedRoute ? `Keep waiting for bus ${journey.busRoute}` : routeLabel(journey)
  const reason = primaryReason(choice, journey, recommended)
  const paths = mapPaths(journey, shapes)
  const geomSummary = paths.every(path => path.classification === 'SOURCE_PROVIDED' || path.classification === 'NETWORK_RECONSTRUCTED')
    ? 'Mapped roads & track'
    : 'Includes approximate connectors'

  return <article className={`route-card ${selected ? 'route-card-selected' : ''}`}>
    <div className="route-select">
      {recommended && <span className="recommended">Recommended</span>}
      <span className="route-title">
        <span><button type="button" className="route-select-button" onClick={onSelect} aria-pressed={Boolean(selected)}>{name}</button><span className="mode-list">{journey.legs.map((leg, index) =>
          <Fragment key={index}>{index > 0 && <ChevronRight className="mode-chevron" size={12} aria-hidden />}
            <ModeIcon mode={leg.mode} route={leg.route} small />
          </Fragment>)}</span></span>
        <span className="route-price"><strong>{journey.totalMin} min</strong><span className="muted">₹{journey.fare}</span></span>
      </span>
      <span className="muted">{journey.transfers} {journey.transfers === 1 ? 'transfer' : 'transfers'} · {distanceLabel(journey.walkM)} walking · Arrive {formatClock(journey.arriveMin)}</span>
      <span className="route-reason">{reason}{exposure && ` · Street score ${exposure.score}/100`}</span>
    </div>
    {note}
    <Cautions journey={journey} />
    <details className="why-route">
      <summary>Why this route?</summary>
      <div className="why-route-body">
        <p className="muted">Leave {formatClock(journey.departMin)} · Wait {journey.waitMin} min · {journey.confidence[0] + journey.confidence.slice(1).toLowerCase()} confidence · {geomSummary}</p>
        {other && <p className="trade-offs-label muted">{recommended ? 'Compared with the next best route' : 'Compared with the recommended route'}</p>}
        <TradeOffs journey={journey} reference={other?.journey} evidence={evidence} exposure={exposure} otherExposure={other?.exposure} />
      </div>
    </details>
    {(onViewRoute || onBook || onStartRoute) && (
      <div className="onepass-route-actions">
        {onViewRoute && (
          <Button variant="outline" onClick={onViewRoute}>
            <Eye size={15} aria-hidden /> View Route
          </Button>
        )}
        {onBook && (
          <Button variant={selected ? 'primary' : 'outline'} onClick={onBook}>
            <Ticket size={15} aria-hidden /> Book Entire Journey
          </Button>
        )}
        {onStartRoute && (
          <Button variant="outline" onClick={onStartRoute}>
            <Play size={15} aria-hidden /> Start Journey
          </Button>
        )}
      </div>
    )}
  </article>
}

const topics = {
  METRO_FARES: ['Metro fares', 'Station-to-station fares from the official chart.'],
  BUS_FARES: ['Bus fares', 'Distance slabs reported in the news.'],
  AUTO_FARES: ['Auto fares', 'Published meter rates with the night surcharge where it applies.'],
  BUS_TIMES: ['Bus times', 'Waits come from bundled timetables. Gaps in the snapshot can require estimated waits.'],
  METRO_TIMES: ['Metro times', 'Service hours and gaps between trains come from a secondary source.'],
  WALKING_ROUTES: ['Walking and road routes', 'Bundled distances and street paths use OpenStreetMap-based data where available.'],
  LIVE_UPDATES: ['Live updates', 'No live bus or metro positions are available. The journey simulator asks you to confirm boarding.'],
  RIDER_REPORTS: ['Rider reports', 'Only reports marked Verified on this browser can affect ranking.'],
  STREET_SAFETY: ['Street activity', 'Estimates use mapped places, opening hours and nearby help points. Synthetic crime data is excluded.'],
  STEP_FREE_ACCESS: ['Step-free access', 'Ranking uses walking distance and transfers. Lift and step-free access data are unknown.'],
  AUTO_AVAILABILITY: ['Auto availability', 'The availability of an auto and its pickup time are unknown.'],
}
const statuses = { OK: 'Checked', ESTIMATE: 'Estimate', UNKNOWN: 'Unknown', OUTDATED: 'May be outdated' }

export function RouteChecks({
  input, snapshot, preferences, busy, error, evidence, pending, back, compare, retry,
}: {
  input: TripInput; snapshot?: PlanSnapshot; preferences: TravelPreferences; busy: boolean; error: string
  evidence: Evidence[]; pending: number; back: () => void; compare: () => void; retry: () => void
}) {
  const checks = snapshot ? dataChecks(snapshot.result, snapshot.preferences, localDate(), evidence.length, pending,
    snapshot.streetFailed ? 'NOT_AVAILABLE' : 'PARTIAL') : []
  return <main className="stage" id="main-content">
    <Header title="Checking routes" back={back} />
    <div className="stage-content stage-stack">
      <TripLabel input={input} departure={snapshot?.departure} />
      <PreferencesSummary preferences={preferences} />
      {busy && <p className="check-loading" role="status">Checking schedules, fares and route options…</p>}
      {error && <div className="stage-stack"><p className="error" role="alert">{error}</p><Button variant="outline" onClick={retry}>Retry route check</Button></div>}
      {!busy && snapshot?.streetFailed && <p className="warning">Street activity data is unavailable. Standard route comparisons are ready.</p>}
      {!busy && snapshot && !snapshot.options.length && <p>No route options found for this time. Return to the planner to change departure.</p>}
      <ul className="check-list">{checks.map(check => {
        const [title, body] = topics[check.topic]
        const Icon = check.status === 'OK' ? CircleCheck : check.status === 'UNKNOWN' ? CircleHelp : TriangleAlert
        return <li key={check.topic} className={`check-row check-${check.status.toLowerCase()}`}>
          <Icon size={20} aria-hidden />
          <div><div className="inline-between"><strong>{title}</strong><strong className="check-status">{statuses[check.status]}</strong></div>
            <p className="muted">{body}</p>
            {check.source && <p className="muted">{check.source.title} · retrieved {check.source.retrieved}</p>}
            {check.topic === 'RIDER_REPORTS' && <p className="muted">{check.count} verified · {check.extra} awaiting review</p>}
          </div>
        </li>
      })}</ul>
      {snapshot && <Sources />}
    </div>
    <Action><Button onClick={compare} disabled={busy || !snapshot?.options.length}>
      {busy ? 'Checking…' : `Compare ${snapshot?.options.length ?? 0} routes`}
    </Button></Action>
  </main>
}

export function CompareRoutes({
  input, snapshot, selected, mappedChoice, choose, variant, evidence, back, edit, details, openSafety, demoBar, simulateOfflineTiles = false,
  customRoute, customSelected = false, onSelectCustom, onDrawCustomRoute, onViewRoute, onBookRoute, onStartRoute, onBookCustomRoute,
  activeBookingDraft, activePass, autoDemoBookingEnabled = false, onToggleAutoDemoBooking, onSelectDraftAutoProvider, onConfirmAssistantBooking, onViewPass,
}: {
  input: TripInput; snapshot: PlanSnapshot; selected: number; choose: (index: number) => void
  mappedChoice?: RouteChoice
  variant: RouteVariant; evidence: Evidence[]; back: () => void; edit: () => void; details: () => void
  openSafety?: () => void; demoBar?: ReactNode; simulateOfflineTiles?: boolean
  customRoute?: CustomRouteAssessment | null
  customSelected?: boolean
  onSelectCustom?: () => void
  onDrawCustomRoute?: () => void
  onViewRoute?: (index: number) => void
  onBookRoute?: (index: number) => void
  onStartRoute?: (index: number) => void
  onBookCustomRoute?: () => void
  activeBookingDraft?: BookingDraft | null
  activePass?: OnePassJourneyPass | null
  autoDemoBookingEnabled?: boolean
  onToggleAutoDemoBooking?: (enabled: boolean) => void
  onSelectDraftAutoProvider?: (provider: AutoProviderId) => void
  onConfirmAssistantBooking?: (draft: BookingDraft) => void
  onViewPass?: () => void
}) {
  const activeChoice = mappedChoice ?? snapshot.options[selected] ?? snapshot.options[0]
  const route = deriveRoute(activeChoice, variant)
  const alternativePaths = snapshot.options
    .filter((_, index) => customSelected || index !== selected)
    .flatMap(option => {
      const alt = deriveRoute(option, variant)
      return mapPaths(alt.journey, alt.shapes).map(path => ({ ...path, faded: true }))
    })
  const originPlace = corridor.origins.find(o => o.id === input.originId)
  const destinationPlace = corridor.destinations.find(d => d.id === input.destinationId)
  const selectedPaths = customSelected && customRoute
    ? segmentsToMapPaths(customRoute.segments)
    : mapPaths(route.journey, route.shapes)
  const displayedWaypoints = customRoute
    ? (customRoute.snappedWaypoints?.length === customRoute.waypoints.length
        ? customRoute.snappedWaypoints
        : customRoute.waypoints)
    : []
  const mapPins = customSelected && customRoute && originPlace && destinationPlace
    ? [
        { point: { lat: originPlace.lat, lon: originPlace.lon }, label: originPlace.name, kind: 'origin' as const },
        ...displayedWaypoints.map((wp, idx) => ({ point: wp, label: `Waypoint ${idx + 1}`, kind: 'waypoint' as const, badge: idx + 1 })),
        { point: { lat: destinationPlace.lat, lon: destinationPlace.lon }, label: destinationPlace.name, kind: 'destination' as const },
      ]
    : journeyMapPins(route.journey)
  return <MapLayout kind="compare"
    map={<MapPanel paths={[...alternativePaths, ...selectedPaths]} pins={mapPins}
      streetContext={snapshot.preferences.safetyAware ? { minute: route.journey.departMin } : undefined}
      simulateOfflineTiles={simulateOfflineTiles} />}
    overlay={<div className="map-top"><Back floating onClick={back} /></div>}
    action={customSelected && onDrawCustomRoute
      ? <Button onClick={onDrawCustomRoute}>Edit or inspect custom route</Button>
      : <Button onClick={details}>View journey details</Button>}>
    {demoBar}
    <div>
      <h1>Compare routes</h1>
      <TripLabel input={input} departure={snapshot.departure} />
      <div className="inline-between"><PreferencesSummary preferences={snapshot.preferences} /><Button variant="text" onClick={edit}>Change</Button></div>
    </div>
    {!customSelected && activeBookingDraft && onConfirmAssistantBooking && onViewPass && onSelectDraftAutoProvider && onToggleAutoDemoBooking && (
      <BookingAssistant
        key={activeBookingDraft.idempotencyKey}
        draft={activeBookingDraft}
        existingPass={activePass}
        autoDemoBookingEnabled={autoDemoBookingEnabled}
        onToggleAutoDemoBooking={onToggleAutoDemoBooking}
        onSelectAutoProvider={onSelectDraftAutoProvider}
        onConfirmBooking={onConfirmAssistantBooking}
        onViewPass={onViewPass}
        onOpenFullSummary={() => onBookRoute?.(selected)}
      />
    )}
    {snapshot.options.map((option, index) => <div key={index}>
      {index === 1 && <h2 className="alternate-heading">Other routes</h2>}
      <RouteCard choice={option} reference={snapshot.options[index === 0 ? 1 : 0]} evidence={evidence}
        variant={variant} recommended={index === 0} selected={!customSelected && index === selected} onSelect={() => choose(index)}
        onViewRoute={onViewRoute ? () => onViewRoute(index) : undefined}
        onBook={onBookRoute ? () => onBookRoute(index) : undefined}
        onStartRoute={onStartRoute ? () => onStartRoute(index) : undefined} />
    </div>)}
    {onDrawCustomRoute && (
      <section className="stage-stack compact" aria-label="Custom route drawing option">
        <h2 className="alternate-heading">Custom route option</h2>
        {customRoute ? (
          <CustomRouteCard
            route={customRoute}
            selected={customSelected}
            onSelect={() => onSelectCustom?.()}
            onEdit={onDrawCustomRoute}
            onBook={onBookCustomRoute}
          />
        ) : (
          <article className="route-card stage-stack compact">
            <div className="inline-between">
              <div>
                <span className="tag">Option 6 · Interactive Map</span>
                <h3 className="inline-icon-title" style={{ marginTop: 6 }}>
                  <Route size={17} aria-hidden /> Draw My Own Route
                </h3>
              </div>
            </div>
            <p className="muted">
              Tap waypoints on the Leaflet map to draw a custom street path and evaluate it with Raasta’s Safety Intelligence Engine.
            </p>
            <Button variant="outline" onClick={onDrawCustomRoute}>
              <Route size={16} aria-hidden /> Draw My Own Route
            </Button>
          </article>
        )}
      </section>
    )}
    {snapshot.result.unavailable.length > 0 && <p className="warning">{snapshot.result.unavailable.length} metro combination{snapshot.result.unavailable.length === 1 ? '' : 's'} unavailable at this time. Aqua Line runs approximately {snapshot.result.unavailable[0].metroOpensAt}–{snapshot.result.unavailable[0].metroClosesBy}.</p>}
    {openSafety && <Button variant="outline" onClick={openSafety}>Explore corridor in Safety Intelligence Map</Button>}
    <Sources />
  </MapLayout>
}

export function JourneyDetails({
  choice, reference, variant, update, evidence, safetyAware, back, start, onBook, demoBar, simulateOfflineTiles = false,
}: {
  choice: RouteChoice; reference?: RouteChoice; variant: RouteVariant; update: (variant: RouteVariant) => void
  evidence: Evidence[]; safetyAware: boolean; back: () => void; start: () => void; onBook?: () => void
  demoBar?: ReactNode; simulateOfflineTiles?: boolean
}) {
  const { journey, shapes, exposure } = deriveRoute(choice, variant)
  const other = reference ? deriveRoute(reference, variant) : undefined
  const street = choice.street
  return <MapLayout kind="details" map={<MapPanel paths={mapPaths(journey, shapes)} pins={journeyMapPins(journey)}
    streetContext={safetyAware ? { minute: journey.departMin } : undefined} simulateOfflineTiles={simulateOfflineTiles} />}
    overlay={<div className="map-top"><Back floating onClick={back} /></div>}
    action={<Button onClick={start}>Start journey</Button>}>
    {demoBar}
    <div><h1>{routeLabel(journey)}</h1><p className="muted">Leave {formatClock(journey.departMin)} · arrive {formatClock(journey.arriveMin)}</p></div>
    <dl className="metric-row"><div><dt>Travel time</dt><dd>{journey.totalMin} min</dd></div><div><dt>Estimated fare</dt><dd>₹{journey.fare}</dd></div><div><dt>Changes</dt><dd>{journey.transfers}</dd></div></dl>
    {onBook && (
      <Button variant="outline" onClick={onBook}>
        <Ticket size={17} aria-hidden /> Book Entire Journey
      </Button>
    )}
    <Cautions journey={journey} />
    {safetyAware && <section className="stage-stack compact street-card">
      <h2>Streets for walks and auto rides</h2>
      {street ? <>
        <div className="street-options" role="group" aria-label="Street comparison">
          {(['shortest', 'safest'] as const).map(value => {
            const info = deriveRoute(choice, value)
            return <button key={value} className="street-option" type="button" aria-pressed={value === variant} onClick={() => update(value)}>
              <strong>{value === 'shortest' ? 'Shortest' : 'Safety route'}{value === variant && <Check size={15} aria-hidden />}</strong>
              <span>{info.journey.totalMin} min · ₹{info.journey.fare}</span><span>Street score {info.exposure?.score}/100</span>
            </button>
          })}
        </div>
        {street.changedLegs === 0 && <p className="muted">Both choices use the same streets for this trip.</p>}
        {exposure && <p className="muted">About {exposure.openPlaces} likely-open places along this option{exposure.longestGapM > 0 && ` · longest quiet stretch ${distanceLabel(exposure.longestGapM)}`}.</p>}
        <p className="muted">Street scores estimate mapped activity and nearby help. They cannot guarantee safety.</p>
      </> : <p className="muted">No street comparison is available for this option.</p>}
    </section>}
    <section><h2>Steps</h2><LegList journey={journey} detailed /></section>
    <details className="why-route">
      <summary>Why this route? Trade-offs and confidence</summary>
      <div className="why-route-body">
        <TradeOffs journey={journey} reference={other?.journey} evidence={evidence} exposure={exposure} otherExposure={other?.exposure} />
        <p className="muted">{journey.confidence[0] + journey.confidence.slice(1).toLowerCase()} confidence · based on the share of timetable, published fare and estimated inputs.</p>
      </div>
    </details>
    <Sources />
  </MapLayout>
}
