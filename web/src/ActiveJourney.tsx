import { Map as MapIcon, Navigation2, Pause, Play, Shield, SkipForward, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { UserAccount } from './auth/authTypes'
import {
  affects, analyseJourney, applyStreetRanking, formatClock, journeyOptions, journeyProgress, nearbyPlaces, paidFare,
  recover, routeLabel, stepJourney, versusOriginal, versusWaiting,
  type Evidence, type Journey, type JourneyRoutes, type PlanResult, type Problem, type TravelPreferences,
} from './engine'
import MapPanel from './MapPanel'
import { journeyMapPaths, journeyMapPins } from './mapGeometry'
import { PreferencesSummary } from './Planner'
import { deriveRoute, LegList, legTitle, ModeIcon, RouteCard, type RouteChoice } from './Routes'
import { SosPanel } from './sos/SosPanel'
import { Button, Dialog, MapLayout, distanceLabel } from './ui'

export type ActiveTrip = {
  original: Journey
  journey: Journey
  shapes?: JourneyRoutes['shortestShapes']
  destinationId: string
  preferences: TravelPreferences
  minute: number
  confirmed: number[]
  awaitingBoarding?: number
  arrived: boolean
  paused: boolean
  speed: 1 | 2 | 5
  paidBefore: number
  ridesBefore: number
  reroutes: number
}

const problemNames: Record<Problem, string> = {
  BUS_DID_NOT_COME: 'My bus didn’t come',
  MISSED_CONNECTION: 'I missed a connection',
  SERVICE_UNAVAILABLE: 'Transport is not running',
  RUNNING_LATE: 'I’m running late',
}
const recoveryLimit = {
  ON_BOARD: 'You’re on board. Report the problem again at the next stop to see options from there.',
  LAST_LEG: 'You’re on the last part of your journey.',
  NOT_IN_DATA: 'This demo has no alternatives from this location.',
}
const placeTypes = {
  SHOP: 'Shop', FOOD: 'Food place', BANK: 'Bank', PHARMACY: 'Pharmacy', CLINIC: 'Clinic', CINEMA: 'Cinema',
  MARKETPLACE: 'Market', HOSPITAL: 'Hospital', FUEL: 'Fuel station', POLICE: 'Police station', ATM: 'ATM', TRANSIT: 'Transit stop',
}
type Nearby = Awaited<ReturnType<typeof nearbyPlaces>>[number]
type RecoveryState =
  | { phase: 'busy'; problem: Problem }
  | { phase: 'none'; problem: Problem; reason: string }
  | { phase: 'ready'; problem: Problem; place: string; options: RouteChoice[]; selected: number; paid: number; failedRoute?: string; waiting?: ReturnType<typeof versusWaiting> }

function remainingDescription(minute: number, fare: number) {
  const time = minute === 0 ? 'same arrival time' : `${Math.abs(minute)} min ${minute > 0 ? 'later' : 'earlier'}`
  const cost = fare === 0 ? 'no extra cost' : `₹${Math.abs(fare)} ${fare > 0 ? 'more' : 'less'} in total`
  return `${time} · ${cost}`
}

function ridesBefore(journey: Journey, index: number, waiting: boolean) {
  return journey.legs.slice(0, index + (waiting ? 0 : 1)).filter(leg => leg.mode !== 'WALK').length
}

export function ActiveJourney({
  trip, setTrip, evidence, end, onReportConcern, demoBar, suggestedProblem, suggestedActionLabel, simulateOfflineTiles = false,
  account, onlineMode = true, isDemo = false, onOpenProfileSettings,
}: {
  trip: ActiveTrip; setTrip: (update: (before: ActiveTrip) => ActiveTrip) => void; evidence: Evidence[]; end: () => void
  onReportConcern?: () => void; demoBar?: ReactNode; suggestedProblem?: Problem; suggestedActionLabel?: string; simulateOfflineTiles?: boolean
  account?: UserAccount | null; onlineMode?: boolean; isDemo?: boolean; onOpenProfileSettings?: () => void
}) {
  const [modal, setModal] = useState<'problem' | 'recovery' | 'help' | 'end' | 'directions'>()
  const [recovery, setRecovery] = useState<RecoveryState>()
  const [overview, setOverview] = useState(false)
  const [nearby, setNearby] = useState<Nearby[] | null>()
  const [nearbyChoice, setNearbyChoice] = useState<Nearby>()
  const [shareFallback, setShareFallback] = useState('')
  const [shareNote, setShareNote] = useState('')
  const recoveryRequest = useRef(0)
  const helpRequest = useRef(0)
  const { journey, shapes } = trip
  const awaiting = trip.awaitingBoarding !== undefined
  const wasAwaiting = useRef(awaiting)
  useEffect(() => {
    if (awaiting && !wasAwaiting.current) window.scrollTo(0, 0)
    wasAwaiting.current = awaiting
  }, [awaiting])
  const index = journeyProgress(journey, trip.minute, awaiting).legIndex
  const leg = journey.legs[index]
  const allPaths = useMemo(
    () => journeyMapPaths(journey, item => shapes?.[journey.legs.indexOf(item)] ?? undefined, index),
    [journey, shapes, index],
  )
  const progress = journeyProgress(journey, trip.minute, awaiting, allPaths[index]?.points)
  const paths = useMemo(() => {
    if (nearbyChoice) return allPaths
    return overview ? allPaths : allPaths.slice(index, index + 1)
  }, [allPaths, index, nearbyChoice, overview])
  const pins = useMemo(() => {
    const result = journeyMapPins(journey)
    if (nearbyChoice) {
      result.push({ point: nearbyChoice.at, label: placeTypes[nearbyChoice.kind], kind: 'nearby' })
    }
    return result
  }, [journey, nearbyChoice])
  const recoveryRoute = recovery?.phase === 'ready' && recovery.options.length
    ? deriveRoute(recovery.options[recovery.selected], trip.preferences.safetyAware ? 'safest' : 'shortest') : undefined
  const recoveryPaths = useMemo(() => {
    if (!recoveryRoute) return undefined
    const originalRemaining = allPaths.slice(index).map(path => ({ ...path, faded: true }))
    const revised = journeyMapPaths(
      recoveryRoute.journey,
      item => recoveryRoute.shapes?.[recoveryRoute.journey.legs.indexOf(item)] ?? undefined,
    )
    return [...originalRemaining, ...revised]
  }, [allPaths, index, recoveryRoute])

  const destination = journey.legs.at(-1)?.to
  const remaining = Math.max(0, Math.ceil(journey.arriveMin - trip.minute))
  const progressPct = Math.max(0, Math.min(100, 100 * (trip.minute - trip.original.departMin) / Math.max(1, journey.arriveMin - trip.original.departMin)))
  const arrivalRisk = journey.legs.slice(index).some(item => item.mode === 'METRO')
    && journey.cautions.some(caution => caution.type === 'METRO_LAST_TRAIN_UNCERTAIN')
  const reportedRisk = evidence.some(report => affects(report, journey))
  const atRisk = arrivalRisk || reportedRisk

  useEffect(() => {
    if (trip.paused || awaiting || modal || trip.arrived) return
    const timer = window.setInterval(() => {
      setTrip(before => ({ ...before, ...stepJourney(before.journey, before.minute, before.speed * 0.1, before.confirmed) }))
    }, 100)
    return () => window.clearInterval(timer)
  }, [awaiting, modal, setTrip, trip.arrived, trip.paused])

  function skip() {
    const target = progress.waiting ? leg.startMin + leg.waitMin : leg.endMin
    setTrip(before => ({
      ...before,
      ...stepJourney(before.journey, before.minute, Math.max(0, target - before.minute), before.confirmed),
    }))
  }

  function confirm() {
    setTrip(before => before.awaitingBoarding === undefined ? before : ({
      ...before, awaitingBoarding: undefined, paused: false, confirmed: [...before.confirmed, before.awaitingBoarding],
    }))
  }

  async function findRecovery(problem: Problem) {
    const request = ++recoveryRequest.current
    setModal('recovery')
    setRecovery({ phase: 'busy', problem })
    try {
      const answer = recover(journey, trip.destinationId, trip.minute, awaiting, problem, trip.preferences, evidence, progress.position)
      if (answer.type === 'none') {
        setRecovery({ phase: 'none', problem, reason: recoveryLimit[answer.reason] })
        return
      }
      const { result, place, failedRoute } = answer.recovery
      const streets = new Map<Journey, JourneyRoutes | null>()
      if (trip.preferences.safetyAware) {
        await Promise.all(journeyOptions(result).map(async ({ journey: option }) => {
          streets.set(option, await analyseJourney(option, true).catch(() => null))
        }))
      }
      const sorted = applyStreetRanking(result, streets)
      const options = journeyOptions(sorted).map(ranked => ({ ranked, street: streets.get(ranked.journey) ?? null }))
      if (request !== recoveryRequest.current) return
      const displayResult: PlanResult = { ...sorted, ranked: options.map(option => ({
        ...option.ranked, journey: deriveRoute(option, trip.preferences.safetyAware ? 'safest' : 'shortest').journey,
      })) }
      setRecovery({ phase: 'ready', problem, place, options, selected: 0, failedRoute, waiting: versusWaiting(displayResult),
        paid: trip.paidBefore + paidFare(journey, trip.minute, awaiting) })
    } catch {
      if (request !== recoveryRequest.current) return
      setRecovery({ phase: 'none', problem, reason: 'The alternatives could not be checked. Keep your current plan and try again.' })
    }
  }

  function reroute() {
    if (recovery?.phase !== 'ready' || !recoveryRoute) return
    const replacement = recoveryRoute
    const paid = recovery.paid
    setTrip(before => ({
      ...before, journey: replacement.journey, shapes: replacement.shapes, minute: replacement.journey.departMin,
      confirmed: [], awaitingBoarding: undefined, paused: false, paidBefore: paid, reroutes: before.reroutes + 1,
      ridesBefore: before.ridesBefore + ridesBefore(journey, index, progress.waiting),
    }))
    setOverview(true)
    setRecovery(undefined)
    setModal(undefined)
    if (!replacement.shapes) {
      void analyseJourney(replacement.journey).then(street => {
        if (street) setTrip(before => before.journey === replacement.journey ? { ...before, shapes: street.shortestShapes } : before)
      }).catch(() => undefined)
    }
  }

  function closeRecovery() {
    recoveryRequest.current++
    setModal(undefined)
    setRecovery(undefined)
  }

  function openHelp() {
    const request = ++helpRequest.current
    setShareFallback('')
    setShareNote('')
    setNearby(undefined)
    setModal('help')
    if (!progress.position) {
      setNearby([])
      return
    }
    void nearbyPlaces(progress.position, Math.floor(trip.minute)).then(places => {
      if (request === helpRequest.current) setNearby(places)
    }).catch(() => {
      if (request === helpRequest.current) setNearby(null)
    })
  }

  function closeHelp() {
    helpRequest.current++
    setModal(undefined)
  }

  async function share() {
    const position = progress.position
    const message = `Raasta simulated trip to ${destination}. Estimated arrival ${formatClock(journey.arriveMin)}.`
      + (position ? ` Simulated position: ${position.lat.toFixed(5)}, ${position.lon.toFixed(5)}.` : '')
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Raasta demo trip', text: message })
        setShareNote('Share dialog closed.')
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    } else if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(message)
        setShareNote('Trip details copied.')
        return
      } catch {
        // The selectable fallback also works in browsers without clipboard access.
      }
    }
    setShareFallback(message)
  }

  const next = Math.max(0, Math.ceil(progress.nextMin))
  const currentTitle = progress.waiting && leg.mode === 'BUS' ? (awaiting ? `Bus ${leg.route} is due now` : `Bus ${leg.route} in ${next} min`)
    : progress.waiting && leg.mode === 'METRO' ? `${leg.route ?? 'Metro'} train in ${next} min`
      : progress.waiting && leg.mode === 'AUTO' ? `Auto pickup in ${next} min` : legTitle(leg)

  const upcomingJourney = useMemo(() => ({ ...journey, legs: journey.legs.slice(index) }), [journey, index])
  const completedJourney = useMemo(() => ({ ...journey, legs: journey.legs.slice(0, index) }), [journey, index])

  return <>
    <MapLayout kind="active" map={<MapPanel paths={paths} pins={pins} progress={progress.position} fitToPaths={!nearbyChoice} simulateOfflineTiles={simulateOfflineTiles} />} overlay={
      <div className="map-top">
        <div className="current-direction">
          <ModeIcon mode={leg.mode} />
          <div><strong>{currentTitle}</strong><p className="muted">{progress.waiting ? `Wait at ${leg.from}` : `${next} min remaining`}</p></div>
        </div>
        <button type="button" className="icon-button map-button" aria-label="Show whole route" aria-pressed={overview}
          onClick={() => { setOverview(!overview); setNearbyChoice(undefined) }}><MapIcon size={20} aria-hidden /></button>
      </div>
    }>
      {demoBar}
      <div>
        <div className="inline-between"><h1>Arrive {formatClock(journey.arriveMin)}</h1><strong className="active-fare">₹{trip.paidBefore + journey.fare}</strong></div>
        <p className="muted">{remaining} min to {destination} · Simulated journey (no live GPS)</p>
      </div>
      <progress className="journey-progress" max={100} value={progressPct} aria-label="Simulated journey progress" />
      <div className={`trip-status ${awaiting || atRisk ? 'warning' : ''}`}>
        <i aria-hidden /><div><strong>{awaiting ? 'Check needed' : atRisk ? 'At risk' : 'On track'}</strong>
          <p className="muted">{awaiting ? 'The bus is due. Has it come?' : arrivalRisk ? 'The exact last metro departure is uncertain.'
            : reportedRisk ? 'A locally verified demo report affects this route.' : 'Following the simulated plan and timetable.'}</p>
        </div>
      </div>
      {trip.reroutes > 0 && <p className="lime" role="status">Journey updated. Follow the new steps.</p>}
      {nearbyChoice && <p className="muted">Nearby mapped place shown. Opening hours are estimated.</p>}
      {awaiting && <section className="boarding-card stage-stack compact">
        <h2>Has bus {leg.route} arrived?</h2>
        <p className="muted">Tell the simulator whether the bus came at {leg.from}.</p>
        <div className="inline-actions">
          <Button onClick={confirm}>I'm on it</Button>
          <Button variant="outline" onClick={() => void findRecovery('BUS_DID_NOT_COME')}>It didn't come</Button>
        </div>
      </section>}
      {suggestedProblem && !awaiting && (
        <Button variant="outline" className="warning" onClick={() => void findRecovery(suggestedProblem)}>
          <TriangleAlert size={17} aria-hidden /> {suggestedActionLabel ?? problemNames[suggestedProblem]}
        </Button>
      )}
      <div className="journey-actions">
        <Button variant="danger" onClick={openHelp}><Shield size={17} aria-hidden /> SOS</Button>
        <button type="button" className="icon-button" aria-label="Directions" onClick={() => setModal('directions')}><Navigation2 size={19} aria-hidden /></button>
        <Button variant="outline" className="warning problem-action" onClick={() => setModal('problem')}><TriangleAlert size={17} aria-hidden /> Report problem</Button>
      </div>
      {index > 0 && (
        <details className="why-route">
          <summary>{index} completed {index === 1 ? 'step' : 'steps'}</summary>
          <div className="why-route-body"><LegList journey={completedJourney} /></div>
        </details>
      )}
      <LegList journey={upcomingJourney} activeIndex={0} />
      <div className="simulation-controls" aria-label="Simulation controls">
        <button type="button" className="icon-button" aria-label={trip.paused ? 'Resume' : 'Pause'} disabled={awaiting}
          onClick={() => setTrip(before => ({ ...before, paused: !before.paused }))}>
          {trip.paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
        </button>
        <Button variant="text" aria-label={`Demo ${trip.speed}× speed`} onClick={() => setTrip(before => ({
          ...before, speed: before.speed === 1 ? 2 : before.speed === 2 ? 5 : 1,
        }))}>Demo {trip.speed}×</Button>
        <button type="button" className="icon-button" aria-label="Skip to next step" disabled={awaiting}
          onClick={skip}><SkipForward size={18} aria-hidden /></button>
        <Button variant="text" className="error end-button" onClick={() => setModal('end')}>End journey</Button>
      </div>
    </MapLayout>
    {modal === 'problem' && <Dialog title="What went wrong?" close={() => setModal(undefined)}>
      <p className="muted">Raasta will look for other ways from where you are, using your preferences.</p>
      {(Object.entries(problemNames) as [Problem, string][]).map(([problem, label]) =>
        <Button key={problem} variant="outline" onClick={() => void findRecovery(problem)}>{label}</Button>)}
      {onReportConcern && (
        <Button variant="text" onClick={() => { setModal(undefined); onReportConcern() }}>
          Report a public-space safety or lighting concern
        </Button>
      )}
    </Dialog>}
    {modal === 'recovery' && recovery && <Dialog title={recovery.phase === 'none' ? 'No changes possible here' : `${problemNames[recovery.problem]}: other options`}
      close={closeRecovery}>
      {recovery.phase === 'busy' && <p className="check-loading" role="status">Checking alternatives…</p>}
      {recovery.phase === 'none' && <p className="muted">{recovery.reason}</p>}
      {recovery.phase === 'ready' && <>
        <div><p>From {recovery.place} at {formatClock(trip.minute)}</p><PreferencesSummary preferences={trip.preferences} /></div>
        {!recovery.options.length && <p>No other route can be taken from here right now.</p>}
        {recovery.options[0] && <p className="recovery-recommendation">
          {recovery.options[0].ranked.journey.retriesFailedRoute
            ? `Waiting for bus ${recovery.failedRoute} still ranks first.`
            : recovery.failedRoute ? `Consider switching from bus ${recovery.failedRoute}.` : 'Recommended recovery route'}
          <strong>{routeLabel(deriveRoute(recovery.options[0], trip.preferences.safetyAware ? 'safest' : 'shortest').journey)}</strong>
          {recovery.waiting && <span>Compared with waiting for bus {recovery.waiting.failedRoute}, this option is {remainingDescription(-recovery.waiting.minutesSooner, recovery.waiting.extraFare)}.</span>}
        </p>}
        {recoveryRoute && <div className="recovery-map"><MapPanel paths={recoveryPaths} pins={journeyMapPins(recoveryRoute.journey)} simulateOfflineTiles={simulateOfflineTiles} /></div>}
        {recovery.options.map((choice, optionIndex) => {
          const variant = trip.preferences.safetyAware ? 'safest' : 'shortest'
          const comparison = versusOriginal(trip.original, recovery.paid, deriveRoute(choice, variant).journey)
          return <RouteCard key={optionIndex} choice={choice} evidence={evidence} variant={variant} recommended={optionIndex === 0}
            selected={optionIndex === recovery.selected} onSelect={() => setRecovery({ ...recovery, selected: optionIndex })}
            note={<p className="recovery-delta">Compared with your original plan: {remainingDescription(comparison.lateMin, comparison.extraFare)}. ₹{recovery.paid} already paid.</p>} />
        })}
        {recovery.options.length > 0 && <Button onClick={reroute}>Use this recovery route</Button>}
      </>}
      <Button variant="outline" onClick={closeRecovery}>Keep my current plan</Button>
    </Dialog>}
    {modal === 'directions' && <Dialog title="Directions" close={() => setModal(undefined)}>
      <h3>{currentTitle}</h3><p className="muted">{leg.from} → {leg.to}</p>
      <LegList journey={journey} activeIndex={index} detailed />
    </Dialog>}
    {modal === 'help' && <Dialog title="SOS & Emergency Assist" close={closeHelp}>
      <SosPanel
        account={account ?? null}
        compact
        online={onlineMode}
        defaultSimulationMode={Boolean(isDemo || account?.isDemoAccount)}
        onOpenProfileSettings={() => {
          closeHelp()
          onOpenProfileSettings?.()
        }}
      />
      <div className="street-card stage-stack compact">
        <h3>Simulated journey sharing</h3>
        <p className="muted">Uses your simulated trip progress only (separate from real device GPS above).</p>
        <Button variant="outline" onClick={() => void share()}>Share simulated trip</Button>
        {shareNote && <p role="status">{shareNote}</p>}
        {shareFallback && <label className="form-field"><span>Copy trip details</span><textarea readOnly value={shareFallback} onFocus={event => event.target.select()} /></label>}
      </div>
      {nearby === undefined && <p className="muted" role="status">Checking mapped places near simulated leg…</p>}
      {nearby === null && <p className="muted">Street place data is unavailable.</p>}
      {nearby?.length === 0 && <p className="muted">No nearby place found in the bundled data.</p>}
      {nearby && nearby.length > 0 && <div className="stage-stack compact">
        <h3>Nearby mapped places (simulated leg)</h3>
        <p className="muted">Opening hours are estimated.</p>
        {nearby.slice(0, 3).map((place, placeIndex) => <Button key={placeIndex} variant="outline"
          onClick={() => { setNearbyChoice(place); closeHelp() }}>{placeTypes[place.kind]} · {distanceLabel(place.distanceM)} · Show on map</Button>)}
      </div>}
    </Dialog>}
    {modal === 'end' && <Dialog title="End this journey?" close={() => setModal(undefined)} className="center-dialog">
      <p>You’ll go back to journey search.</p>
      <Button variant="danger" onClick={end}>End journey</Button>
      <Button variant="outline" onClick={() => setModal(undefined)}>Keep going</Button>
    </Dialog>}
  </>
}
