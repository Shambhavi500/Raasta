import { Compass, HandHelping, Settings as SettingsIcon, ShieldCheck, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { deleteAccountRecords, getActiveAccount, lockSession, updateAccountProfile } from './auth/authStore'
import type { UserAccount } from './auth/authTypes'
import { WelcomeAuth } from './auth/WelcomeAuth'
import {
  cancelDemoPass, confirmDemoBooking, prepareBookingDraft, syncPassWithTripProgress, updateDraftAutoProvider,
} from './booking/bookingEngine'
import { BookingSummary } from './booking/BookingSummary'
import { JourneyPass } from './booking/JourneyPass'
import { clearOnePassStorage, getActiveOnePass, loadOnePassStore, upsertOnePass } from './booking/storage'
import type { AutoProviderId, BookingDraft, OnePassJourneyPass } from './booking/types'
import { CustomRouteDrawer } from './custom-route/CustomRouteDrawer'
import type { CustomRouteAssessment } from './custom-route/customRouteTypes'
import {
  analyseJourney, applyStreetRanking, corridor, defaultPreferences, journeyOptions, plan, puneMinute,
  type Journey, type JourneyRoutes, type TravelPreferences as PreferenceValues,
} from './engine'
import { ActiveJourney, type ActiveTrip } from './ActiveJourney'
import { AssistPage } from './Assist'
import { Community, ReportConcernPage } from './Community'
import { ActiveDemoBar, DemoSelector } from './demos/DemoSelector'
import { prepareDemoScenario } from './demos/demoController'
import { getDemoScenario } from './demos/scenarios'
import type { ActiveDemoState, DemoScenarioId } from './demos/scenarioTypes'
import { useI18n } from './i18n'
import { InsightsDashboard } from './Insights'
import { MissingPage, PlaceSearch, Planner, TravelPreferences, type Navigate, type TripInput } from './Planner'
import { emptyFeedback, Feedback, Reports, validFeedback, type FeedbackLog } from './Reports'
import { CompareRoutes, deriveRoute, JourneyDetails, RouteChecks, type PlanSnapshot, type RouteVariant } from './Routes'
import { toPlannerEvidence, transitionConcernStatus } from './safety-platform/lifecycle'
import {
  isSupabaseConfigured, loadConfidenceFeedback, loadPrivateIncidents, loadPublicConcerns, loadTrustedShares,
  resetSafetyPlatformStorage, saveConfidenceFeedback, savePrivateIncidents, savePublicConcerns, saveTrustedShares,
  syncPendingConcerns,
} from './safety-platform/storageProvider'
import type { PublicConcernReport } from './safety-platform/types'
import { SafetyIntelligenceHub } from './safety-intelligence/SafetyIntelligenceHub'
import { SettingsPage } from './SettingsPage'
import { readSaved, writeSaved } from './ui'
import './styles.css'

const initialInput: TripInput = { originId: corridor.origins[0].id }
const knownGoals = ['TIME', 'COST', 'CONVENIENCE', 'ACCESSIBILITY']

function isInput(value: unknown) {
  const entry = value as TripInput | null
  return Boolean(entry && corridor.origins.some(origin => origin.id === entry.originId)
    && (entry.destinationId === undefined || corridor.destinations.some(destination => destination.id === entry.destinationId))
    && (entry.departAt === undefined || Number.isInteger(entry.departAt) && entry.departAt >= 0 && entry.departAt < 1440))
}

function isPreferences(value: unknown) {
  const entry = value as PreferenceValues | null
  return Boolean(entry && typeof entry.safetyAware === 'boolean' && typeof entry.avoidLongWalks === 'boolean'
    && Array.isArray(entry.goals) && entry.goals.every(goal => knownGoals.includes(goal)))
}

function isJourney(value: unknown): value is Journey {
  const entry = value as Journey | null
  return Boolean(entry && Array.isArray(entry.legs) && entry.legs.length && Array.isArray(entry.cautions)
    && ['HIGH', 'MEDIUM', 'LOW'].includes(entry.confidence)
    && entry.legs.every(leg => leg && typeof leg.from === 'string' && typeof leg.to === 'string'
      && Number.isFinite(leg.startMin) && Number.isFinite(leg.endMin) && ['WALK', 'BUS', 'METRO', 'AUTO'].includes(leg.mode)))
}

function isPlan(value: unknown) {
  const entry = value as PlanSnapshot | null
  return Boolean(entry && isPreferences(entry.preferences) && Number.isFinite(entry.departure)
    && entry.result && Array.isArray(entry.result.ranked) && Array.isArray(entry.result.unavailable)
    && Array.isArray(entry.options) && entry.options.every(choice => choice?.ranked && Array.isArray(choice.ranked.highlights) && isJourney(choice.ranked.journey)
      && (!choice.street || isJourney(choice.street.shortest) && isJourney(choice.street.safest))))
}

function isTrip(value: unknown) {
  const trip = value as ActiveTrip | null
  return Boolean(trip && isJourney(trip.journey) && isJourney(trip.original) && isPreferences(trip.preferences)
    && Number.isFinite(trip.minute) && Array.isArray(trip.confirmed) && [1, 2, 5].includes(trip.speed)
    && corridor.destinations.some(place => place.id === trip.destinationId))
}

function isDemoState(value: unknown) {
  const demo = value as ActiveDemoState | null
  return Boolean(demo && typeof demo.scenarioId === 'string' && Boolean(getDemoScenario(demo.scenarioId))
    && typeof demo.simulateOfflineTiles === 'boolean')
}

function initialPreferences(input: TripInput) {
  const minute = input.departAt ?? puneMinute()
  return { ...defaultPreferences, safetyAware: minute >= 19 * 60 || minute < 6 * 60 }
}

function readPath() {
  return location.pathname.replace(/\/+$/, '') || '/'
}

export default function App() {
  const { t } = useI18n()
  const [path, setPath] = useState(readPath)
  const [account, setAccount] = useState<UserAccount | null>(() => getActiveAccount())
  const signedIn = Boolean(account)
  const [input, setInput] = useState(() => readSaved('input', initialInput, true, isInput))
  const [storedPreferences, setStoredPreferences] = useState(() => readSaved<PreferenceValues | null>('preferences', null, false, isPreferences))
  const [draftPreferences, setDraftPreferences] = useState<PreferenceValues | null>(null)
  const [snapshot, setSnapshot] = useState(() => readSaved<PlanSnapshot | null>('plan', null, true, isPlan))
  const [selected, setSelected] = useState(() => readSaved('selected', 0, true, Number.isInteger))
  const [customRoutes, setCustomRoutes] = useState<Record<string, CustomRouteAssessment>>(() => readSaved('custom-routes', {}, true))
  const [customSelected, setCustomSelected] = useState(() => readSaved<boolean>('custom-selected', false, true) === true)
  const [bookingDraft, setBookingDraft] = useState<BookingDraft | null>(() => readSaved<BookingDraft | null>('onepass-draft', null, true))
  const [assistantAutoProvider, setAssistantAutoProvider] = useState<AutoProviderId>('uber_auto')
  const [activePass, setActivePass] = useState<OnePassJourneyPass | null>(() => getActiveOnePass())
  const [variant, setVariant] = useState<RouteVariant>(() => readSaved('variant', 'shortest', true, value => value === 'shortest' || value === 'safest'))
  const [trip, setActiveTrip] = useState(() => readSaved<ActiveTrip | null>('active', null, true, isTrip))
  const [savedFeedback, setSavedFeedback] = useState(() => readSaved<boolean>('feedback-saved', false, true) === true)
  const [feedback, setFeedback] = useState(() => readSaved('feedback-log', emptyFeedback, false, validFeedback))
  const [publicConcerns, setPublicConcerns] = useState(() => loadPublicConcerns(true))
  const [privateNotes, setPrivateNotes] = useState(() => loadPrivateIncidents())
  const [trustedShares, setTrustedShares] = useState(() => loadTrustedShares())
  const [confidenceFeedback, setConfidenceFeedback] = useState(() => loadConfidenceFeedback())
  const [onlineMode, setOnlineMode] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [reportReturn, setReportReturn] = useState(() => readSaved('reports-return', '/', true, value => value === '/' || value === '/feedback'))
  const [activeDemo, setActiveDemo] = useState(() => readSaved<ActiveDemoState | null>('demo', null, true, isDemoState))
  const [demoModalOpen, setDemoModalOpen] = useState(false)
  const [demoBusyId, setDemoBusyId] = useState<DemoScenarioId>()
  const [demoError, setDemoError] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const hasDestination = Boolean(input.destinationId)
  const preferences = draftPreferences ?? storedPreferences ?? initialPreferences(input)
  const communityEvidence = useMemo(
    () => (preferences.considerReports === false ? [] : toPlannerEvidence(publicConcerns)),
    [preferences.considerReports, publicConcerns],
  )
  const evidence = useMemo(
    () => [...feedback.reports.filter(report => report.status === 'VERIFIED'), ...communityEvidence],
    [communityEvidence, feedback],
  )
  const pending = feedback.reports.filter(report => report.status === 'UNVERIFIED').length
  const currentDemo = useMemo(() => getDemoScenario(activeDemo?.scenarioId), [activeDemo])
  const simulateOfflineTiles = Boolean(activeDemo?.simulateOfflineTiles)
  const routePairKey = `${input.originId}:${input.destinationId ?? ''}`
  const currentCustomRoute = input.destinationId ? (customRoutes[routePairKey] ?? null) : null
  const isCalculatedPage = path === '/compare' || path === '/details' || path === '/custom-route'
  let page = path
  if (!signedIn && page !== '/insights') page = '/welcome'
  else if (page === '/welcome' && signedIn) page = '/'
  else if (page === '/journey' && trip?.arrived) page = '/feedback'
  else if ((page === '/journey' && !trip) || (page === '/feedback' && !trip?.arrived)) page = '/'
  else if (page === '/book' && !bookingDraft) page = snapshot?.options.length ? '/compare' : '/'
  else if (page === '/pass' && !activePass) page = '/'
  else if ((page === '/preferences' || page === '/checks' || isCalculatedPage) && !hasDestination) page = '/'
  else if (isCalculatedPage && !snapshot?.options.length) page = '/checks'

  useEffect(() => {
    const onOnline = () => setOnlineMode(true)
    const onOffline = () => setOnlineMode(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const navigate = useCallback<Navigate>((next, replace = false) => {
    if (next === readPath()) return
    if (replace) history.replaceState(null, '', next)
    else history.pushState(null, '', next)
    setPath(next)
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const onPop = () => setPath(readPath())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (page !== path) navigate(page, true)
    document.title = page === '/' || page === '/welcome' ? 'Raasta | Journey planner'
      : `Raasta | ${({
        '/preferences': 'Travel preferences', '/checks': 'Checking routes', '/compare': 'Compare routes', '/custom-route': 'Draw custom route',
        '/details': 'Journey details', '/book': 'Raasta OnePass Booking', '/pass': 'Raasta OnePass',
        '/journey': 'Simulated journey', '/feedback': 'Journey complete',
        '/reports': 'Your reports', '/safety': 'Safety Intelligence', '/search/from': 'Choose a starting point', '/search/to': 'Choose a destination',
        '/community': 'Community safety', '/community/report': 'Report concern',
        '/assist': 'Assist & trusted sharing', '/settings': 'Settings', '/insights': 'Raasta Insights',
      } as Record<string, string>)[page] ?? 'Journey planner'}`
  }, [page, path, navigate])

  useEffect(() => { writeSaved('active', trip, true) }, [trip])
  useEffect(() => { writeSaved('demo', activeDemo, true) }, [activeDemo])
  useEffect(() => { writeSaved('onepass-draft', bookingDraft, true) }, [bookingDraft])

  useEffect(() => {
    if (!trip?.onePassId || !activePass || activePass.passId !== trip.onePassId) return
    const synced = syncPassWithTripProgress(activePass, trip.journey, trip.minute, trip.awaitingBoarding !== undefined)
    if (synced !== activePass) {
      upsertOnePass(synced, true)
      setActivePass(synced)
    }
  }, [activePass, trip?.awaitingBoarding, trip?.journey, trip?.minute, trip?.onePassId])

  useEffect(() => {
    if (page !== '/checks' || !input.destinationId || snapshot) return
    let live = true
    const destinationId = input.destinationId
    const currentPrefs = storedPreferences ?? initialPreferences(input)
    const departure = input.departAt ?? puneMinute()
    setChecking(true)
    setCheckError('')
    async function check() {
      try {
        const result = plan(input.originId, destinationId, departure, currentPrefs, evidence)
        const streets = new Map<Journey, JourneyRoutes | null>()
        let streetFailed = false
        if (currentPrefs.safetyAware) {
          const found = await Promise.allSettled(journeyOptions(result).map(async ({ journey }) =>
            [journey, await analyseJourney(journey, true)] as const))
          for (const item of found) {
            if (item.status === 'fulfilled') streets.set(...item.value)
            else streetFailed = true
          }
          streetFailed ||= ![...streets.values()].some(Boolean)
        }
        const ranked = applyStreetRanking(result, streets)
        const computed = {
          result: ranked, options: journeyOptions(ranked).map(option => ({ ranked: option, street: streets.get(option.journey) ?? null })),
          preferences: currentPrefs, departure, streetFailed,
        }
        if (live) {
          setSnapshot(computed)
          writeSaved('plan', computed, true)
        }
      } catch {
        if (live) setCheckError('Raasta couldn’t check these routes. Retry or return to the planner.')
      } finally {
        if (live) setChecking(false)
      }
    }
    void check()
    return () => { live = false }
  }, [attempt, evidence, input, page, snapshot, storedPreferences])

  const selectedIndex = snapshot?.options[selected] ? selected : 0
  const selectedChoice = snapshot?.options[selectedIndex]
  const plainJourney = selectedChoice?.street ? undefined : selectedChoice?.ranked.journey
  const [loadedShape, setLoadedShape] = useState<{ journey: Journey; street: JourneyRoutes }>()
  useEffect(() => {
    if (!plainJourney || !(page === '/details' || page === '/compare')) return
    let live = true
    void analyseJourney(plainJourney).then(street => {
      if (live && street) setLoadedShape({ journey: plainJourney, street })
    }).catch(() => undefined)
    return () => { live = false }
  }, [page, plainJourney])

  const setTrip = useCallback((update: (prior: ActiveTrip) => ActiveTrip) => {
    setActiveTrip(before => before ? update(before) : before)
  }, [])

  function clearPlan() {
    setSnapshot(null)
    setSelected(0)
    setCustomSelected(false)
    setVariant('shortest')
    setCheckError('')
    writeSaved('plan', null, true)
    writeSaved('selected', null, true)
    writeSaved('custom-selected', null, true)
    writeSaved('variant', null, true)
  }

  function clearDemo() {
    setActiveDemo(null)
    writeSaved('demo', null, true)
  }

  function changeInput(next: TripInput) {
    setInput(next)
    setDraftPreferences(null)
    writeSaved('input', next, true)
    clearPlan()
    clearDemo()
  }

  function openPreferences() {
    setDraftPreferences(null)
    navigate('/preferences')
  }

  function findRoutes() {
    setStoredPreferences(preferences)
    writeSaved('preferences', preferences)
    clearPlan()
    chooseVariant(preferences.safetyAware ? 'safest' : 'shortest')
    navigate('/checks')
  }

  function choose(index: number) {
    setSelected(index)
    setCustomSelected(false)
    writeSaved('selected', index, true)
    writeSaved('custom-selected', false, true)
  }

  function chooseCustom() {
    setCustomSelected(true)
    writeSaved('custom-selected', true, true)
  }

  function saveCustomRoute(assessment: CustomRouteAssessment) {
    const key = `${assessment.originId}:${assessment.destinationId}`
    const next = { ...customRoutes, [key]: assessment }
    setCustomRoutes(next)
    writeSaved('custom-routes', next, true)
    setCustomSelected(true)
    writeSaved('custom-selected', true, true)
    navigate('/compare')
  }

  function chooseVariant(next: RouteVariant) {
    setVariant(next)
    writeSaved('variant', next, true)
  }

  function updatePublicConcerns(next: PublicConcernReport[]) {
    setPublicConcerns(next)
    savePublicConcerns(next)
    clearPlan()
  }

  async function launchDemo(id: DemoScenarioId) {
    const scenario = getDemoScenario(id)
    if (!scenario) return
    setDemoBusyId(id)
    setDemoError('')
    try {
      let nextConcerns = publicConcerns
      if (scenario.seedModeratedLighting) {
        const target = nextConcerns.find(item => item.id === 'demo-concern-1')
        if (target && target.status !== 'MODERATED') {
          nextConcerns = transitionConcernStatus(nextConcerns, 'demo-concern-1', 'MODERATED', 'moderator', { note: 'Verified lighting hazard for demo' })
          setPublicConcerns(nextConcerns)
          savePublicConcerns(nextConcerns)
        }
      }
      const nextEvidence = [
        ...feedback.reports.filter(report => report.status === 'VERIFIED'),
        ...(scenario.preferences.considerReports === false ? [] : toPlannerEvidence(nextConcerns)),
      ]
      const prepared = await prepareDemoScenario(scenario, nextEvidence)
      setInput(prepared.input)
      writeSaved('input', prepared.input, true)
      setDraftPreferences(null)
      setStoredPreferences(scenario.preferences)
      writeSaved('preferences', scenario.preferences)
      setSnapshot(prepared.snapshot)
      writeSaved('plan', prepared.snapshot, true)
      setSelected(prepared.selectedIndex)
      writeSaved('selected', prepared.selectedIndex, true)
      setVariant(prepared.variant)
      writeSaved('variant', prepared.variant, true)
      setSavedFeedback(false)
      writeSaved('feedback-saved', null, true)
      setActiveTrip(prepared.trip)
      writeSaved('active', prepared.trip, true)
      setActiveDemo({
        scenarioId: scenario.id,
        simulateOfflineTiles: Boolean(scenario.simulateOfflineTiles),
      })
      setDemoModalOpen(false)
      const nextRoute = scenario.targetScreen === 'journey' && prepared.trip
        ? '/journey'
        : scenario.targetScreen === 'community'
          ? '/community'
          : scenario.targetScreen === 'report'
            ? '/community/report'
            : scenario.targetScreen === 'insights'
              ? '/insights'
              : '/compare'
      navigate(nextRoute)
    } catch {
      setDemoError('Could not start this demonstration scenario. Please try again.')
    } finally {
      setDemoBusyId(undefined)
    }
  }

  function exitDemo() {
    clearDemo()
    setActiveTrip(null)
    clearPlan()
    navigate('/', true)
  }

  function handleAuthenticated(nextAccount: UserAccount) {
    setAccount(nextAccount)
    navigate('/', true)
  }

  function endTrip() {
    setActiveTrip(null)
    setSavedFeedback(false)
    writeSaved('feedback-saved', null, true)
    navigate('/', true)
  }

  function signOut() {
    lockSession()
    setAccount(null)
    clearDemo()
    endTrip()
    changeInput(initialInput)
    navigate('/welcome', true)
  }

  function reset() {
    if (account) {
      deleteAccountRecords(account.id)
    }
    setStoredPreferences(null)
    setFeedback(emptyFeedback)
    setReportReturn('/')
    setCustomRoutes({})
    setCustomSelected(false)
    setBookingDraft(null)
    setActivePass(null)
    clearOnePassStorage()
    writeSaved('preferences', null)
    writeSaved('feedback-log', null)
    writeSaved('reports-return', null, true)
    writeSaved('custom-routes', null, true)
    writeSaved('custom-selected', null, true)
    writeSaved('onepass-draft', null, true)
    resetSafetyPlatformStorage()
    setPublicConcerns(loadPublicConcerns(true))
    setPrivateNotes([])
    setTrustedShares([])
    setConfidenceFeedback([])
    signOut()
  }

  function showReports(from: '/' | '/feedback') {
    setReportReturn(from)
    writeSaved('reports-return', from, true)
    navigate('/reports')
  }

  const lastShape = loadedShape?.journey === selectedChoice?.ranked.journey ? loadedShape?.street : undefined
  const displayChoice = useMemo(
    () => (selectedChoice && (lastShape ? { ...selectedChoice, street: lastShape } : selectedChoice)),
    [lastShape, selectedChoice],
  )
  const autoDemoBookingEnabled = Boolean(account?.autoDemoBookingEnabled)

  const assistantDraft = useMemo(() => {
    if (!displayChoice || !snapshot || customSelected) return null
    const { journey } = deriveRoute(displayChoice, variant)
    const originName = corridor.origins.find(o => o.id === input.originId)?.name ?? journey.legs[0]?.from ?? 'Origin'
    const destinationName = corridor.destinations.find(d => d.id === input.destinationId)?.name ?? journey.legs.at(-1)?.to ?? 'Destination'
    return prepareBookingDraft({
      journey,
      originId: input.originId,
      destinationId: input.destinationId,
      originName,
      destinationName,
      passengerName: account?.fullName,
      selectedAutoProvider: assistantAutoProvider,
    })
  }, [account?.fullName, assistantAutoProvider, customSelected, displayChoice, input.destinationId, input.originId, snapshot, variant])

  function handleToggleAutoDemoBooking(enabled: boolean) {
    if (!account) return
    const result = updateAccountProfile(account.id, { autoDemoBookingEnabled: enabled })
    if (result.ok) setAccount(result.account)
  }

  function buildDraftForRoute(index: number): BookingDraft | null {
    if (!snapshot?.options[index]) return null
    const choice = snapshot.options[index]
    const effectiveChoice = loadedShape?.journey === choice.ranked.journey && loadedShape?.street
      ? { ...choice, street: loadedShape.street }
      : choice
    const { journey } = deriveRoute(effectiveChoice, variant)
    const originName = corridor.origins.find(o => o.id === input.originId)?.name ?? journey.legs[0]?.from ?? 'Origin'
    const destinationName = corridor.destinations.find(d => d.id === input.destinationId)?.name ?? journey.legs.at(-1)?.to ?? 'Destination'
    return prepareBookingDraft({
      journey,
      originId: input.originId,
      destinationId: input.destinationId,
      originName,
      destinationName,
      passengerName: account?.fullName,
      selectedAutoProvider: assistantAutoProvider,
    })
  }

  function openBookingForRoute(index: number) {
    const draft = buildDraftForRoute(index)
    if (!draft) return
    choose(index)
    setBookingDraft(draft)
    navigate('/book')
  }

  function viewRoute(index: number) {
    if (!snapshot?.options[index]) return
    choose(index)
    navigate('/details')
  }

  function startRouteDirectly(index: number) {
    if (!snapshot?.options[index] || !input.destinationId) return
    choose(index)
    const choice = snapshot.options[index]
    const effectiveChoice = loadedShape?.journey === choice.ranked.journey && loadedShape?.street
      ? { ...choice, street: loadedShape.street }
      : choice
    const { journey, shapes } = deriveRoute(effectiveChoice, variant)
    const matchingPass = activePass && activePass.status !== 'CANCELLED'
      && activePass.journey.departMin === journey.departMin
      && activePass.journey.kind === journey.kind
      && activePass.journey.busRoute === journey.busRoute
      ? activePass
      : undefined
    setActiveTrip({
      original: journey,
      journey,
      shapes,
      destinationId: input.destinationId,
      preferences: snapshot.preferences,
      minute: journey.departMin,
      confirmed: [],
      arrived: false,
      paused: false,
      speed: 2,
      paidBefore: matchingPass?.previouslyIncurredFare ?? 0,
      ridesBefore: 0,
      reroutes: 0,
      onePassId: matchingPass?.passId,
    })
    setSavedFeedback(false)
    writeSaved('feedback-saved', null, true)
    navigate('/journey')
    if (!shapes) {
      void analyseJourney(journey).then(street => {
        if (street) setTrip(before => before.journey === journey ? { ...before, shapes: street.shortestShapes } : before)
      }).catch(() => undefined)
    }
  }

  function handleConfirmDraftAndOpenPass(draft: BookingDraft) {
    const store = loadOnePassStore()
    const { pass } = confirmDemoBooking(draft, store.passes)
    upsertOnePass(pass, true)
    setActivePass(pass)
    setBookingDraft(null)
    navigate('/pass', true)
  }

  function openBookingForCustomRoute() {
    if (!currentCustomRoute) return
    chooseCustom()
    const draft = prepareBookingDraft({
      customRoute: currentCustomRoute,
      originId: currentCustomRoute.originId,
      destinationId: currentCustomRoute.destinationId,
      originName: currentCustomRoute.originName,
      destinationName: currentCustomRoute.destinationName,
      passengerName: account?.fullName,
    })
    setBookingDraft(draft)
    navigate('/book')
  }

  function handleSelectAutoProvider(provider: AutoProviderId) {
    setBookingDraft(prev => prev ? updateDraftAutoProvider(prev, provider) : prev)
  }

  function handleConfirmBooking() {
    if (!bookingDraft) return
    const store = loadOnePassStore()
    const { pass } = confirmDemoBooking(bookingDraft, store.passes)
    upsertOnePass(pass, true)
    setActivePass(pass)
    setBookingDraft(null)
    navigate('/pass', true)
  }

  function handleUpdateActivePass(nextPass: OnePassJourneyPass) {
    upsertOnePass(nextPass, true)
    setActivePass(nextPass)
  }

  function handleCancelActivePass() {
    if (!activePass) return
    const cancelled = cancelDemoPass(activePass)
    upsertOnePass(cancelled, true)
    setActivePass(cancelled)
  }

  function startFromPass() {
    if (!activePass || activePass.status === 'CANCELLED') return
    if (trip && !trip.arrived && trip.onePassId === activePass.passId) {
      navigate('/journey')
      return
    }
    const journey = activePass.journey
    const matchingChoice = snapshot?.options.find(opt => {
      const derived = deriveRoute(opt, variant)
      return derived.journey.kind === journey.kind
        && derived.journey.busRoute === journey.busRoute
        && derived.journey.departMin === journey.departMin
    })
    const shapes = matchingChoice ? deriveRoute(matchingChoice, variant).shapes : undefined
    const destinationId = activePass.destinationId ?? input.destinationId ?? corridor.destinations[0].id
    const synced = syncPassWithTripProgress(activePass, journey, journey.departMin, false)
    upsertOnePass(synced, true)
    setActivePass(synced)
    setActiveTrip({
      original: journey,
      journey,
      shapes,
      destinationId,
      preferences: snapshot?.preferences ?? preferences,
      minute: journey.departMin,
      confirmed: [],
      arrived: false,
      paused: false,
      speed: 2,
      paidBefore: synced.previouslyIncurredFare,
      ridesBefore: 0,
      reroutes: 0,
      onePassId: synced.passId,
    })
    setSavedFeedback(false)
    writeSaved('feedback-saved', null, true)
    navigate('/journey')
    if (!shapes) {
      void analyseJourney(journey).then(street => {
        if (street) setTrip(before => before.journey === journey ? { ...before, shapes: street.shortestShapes } : before)
      }).catch(() => undefined)
    }
  }

  function start() {
    if (!selectedChoice || !displayChoice || !input.destinationId || !snapshot) return
    const { journey, shapes } = deriveRoute(displayChoice, variant)
    const matchingPass = activePass && activePass.status !== 'CANCELLED' && activePass.journey.departMin === journey.departMin && activePass.journey.kind === journey.kind
      ? activePass
      : undefined
    setActiveTrip({
      original: journey, journey, shapes, destinationId: input.destinationId, preferences: snapshot.preferences,
      minute: journey.departMin, confirmed: [], arrived: false, paused: false, speed: 2, paidBefore: 0,
      ridesBefore: 0, reroutes: 0, onePassId: matchingPass?.passId,
    })
    setSavedFeedback(false)
    writeSaved('feedback-saved', null, true)
    navigate('/journey')
    if (!shapes) {
      void analyseJourney(journey).then(street => {
        if (street) setTrip(before => before.journey === journey ? { ...before, shapes: street.shortestShapes } : before)
      }).catch(() => undefined)
    }
  }

  function writeFeedback(log: FeedbackLog) {
    if (!writeSaved('feedback-log', log)) return false
    setFeedback(log)
    return true
  }

  const demoBar = currentDemo ? (
    <ActiveDemoBar
      scenario={currentDemo}
      onRestart={() => void launchDemo(currentDemo.id)}
      onSwitch={() => setDemoModalOpen(true)}
      onExit={exitDemo}
    />
  ) : undefined

  let content
  switch (page) {
    case '/welcome': content = <WelcomeAuth onAuthenticated={handleAuthenticated} />; break
    case '/':
      content = <Planner input={input} change={changeInput} navigate={next => next === '/reports' ? showReports('/') : next === '/preferences' ? openPreferences() : navigate(next)}
        signOut={signOut} reset={reset} openDemos={() => setDemoModalOpen(true)}
        resume={trip && !trip.arrived ? () => navigate('/journey') : undefined}
        openActivePass={activePass && activePass.status !== 'CANCELLED' ? () => navigate('/pass') : undefined}
        simulateOfflineTiles={simulateOfflineTiles}
        accountName={account?.fullName}
        isDemoAccount={account?.isDemoAccount} />
      break
    case '/search/from':
    case '/search/to':
      content = <PlaceSearch field={page.endsWith('from') ? 'from' : 'to'} input={input} change={changeInput} back={() => navigate('/')} />
      break
    case '/preferences':
      content = <TravelPreferences input={input} value={preferences} saved={Boolean(storedPreferences && !draftPreferences)}
        update={setDraftPreferences} back={() => navigate('/')} submit={findRoutes} />
      break
    case '/checks':
      content = <RouteChecks input={input} snapshot={snapshot ?? undefined} preferences={snapshot?.preferences ?? preferences} busy={checking}
        error={checkError} evidence={evidence} pending={pending} back={openPreferences}
        retry={() => setAttempt(count => count + 1)} compare={() => navigate('/compare', true)} />
      break
    case '/compare':
      if (snapshot) {
        content = <CompareRoutes input={input} snapshot={snapshot} selected={selectedIndex} mappedChoice={displayChoice}
          choose={choose} variant={variant} evidence={evidence} back={() => currentDemo ? navigate('/') : openPreferences()}
          edit={openPreferences} details={() => navigate('/details')} openSafety={() => navigate('/safety')} demoBar={demoBar} simulateOfflineTiles={simulateOfflineTiles}
          customRoute={currentCustomRoute}
          customSelected={customSelected && Boolean(currentCustomRoute)}
          onSelectCustom={chooseCustom}
          onDrawCustomRoute={() => navigate('/custom-route')}
          onViewRoute={viewRoute}
          onBookRoute={openBookingForRoute}
          onStartRoute={startRouteDirectly}
          onBookCustomRoute={openBookingForCustomRoute}
          activeBookingDraft={assistantDraft}
          activePass={activePass}
          autoDemoBookingEnabled={autoDemoBookingEnabled}
          onToggleAutoDemoBooking={handleToggleAutoDemoBooking}
          onSelectDraftAutoProvider={setAssistantAutoProvider}
          onConfirmAssistantBooking={handleConfirmDraftAndOpenPass}
          onViewPass={() => navigate('/pass')} />
      }
      break
    case '/custom-route': {
      const customOrigin = corridor.origins.find(o => o.id === input.originId)
      const customDestination = corridor.destinations.find(d => d.id === input.destinationId)
      if (customOrigin && customDestination) {
        const baselineOptions = snapshot?.options ?? []
        const compareBaseline = baselineOptions.length > 0 ? {
          fastestMin: Math.min(...baselineOptions.map(o => deriveRoute(o, variant).journey.totalMin)),
          cheapestFare: Math.min(...baselineOptions.map(o => deriveRoute(o, variant).journey.fare)),
          lowestConcernScore: null as number | null,
          balancedMin: deriveRoute(baselineOptions[0], variant).journey.totalMin,
        } : undefined
        content = <CustomRouteDrawer
          origin={customOrigin}
          destination={customDestination}
          departMin={snapshot?.departure ?? input.departAt ?? puneMinute()}
          concerns={publicConcerns}
          existingRoute={currentCustomRoute}
          compareBaseline={compareBaseline}
          simulateOfflineTiles={simulateOfflineTiles}
          onSave={saveCustomRoute}
          onBook={assessed => {
            const key = `${assessed.originId}:${assessed.destinationId}`
            const next = { ...customRoutes, [key]: assessed }
            setCustomRoutes(next)
            writeSaved('custom-routes', next, true)
            setCustomSelected(true)
            writeSaved('custom-selected', true, true)
            const draft = prepareBookingDraft({
              customRoute: assessed,
              originId: assessed.originId,
              destinationId: assessed.destinationId,
              originName: assessed.originName,
              destinationName: assessed.destinationName,
              passengerName: account?.fullName,
            })
            setBookingDraft(draft)
            navigate('/book')
          }}
          onCancel={() => navigate('/compare')}
        />
      }
      break
    }
    case '/details':
      if (snapshot && displayChoice) {
        content = <JourneyDetails choice={displayChoice} reference={snapshot.options[selectedIndex === 0 ? 1 : 0]}
          variant={variant} update={chooseVariant} evidence={evidence} safetyAware={snapshot.preferences.safetyAware}
          back={() => navigate('/compare')} start={start} onBook={() => openBookingForRoute(selectedIndex)} demoBar={demoBar} simulateOfflineTiles={simulateOfflineTiles} />
      }
      break
    case '/book':
      if (bookingDraft) {
        content = <BookingSummary
          draft={bookingDraft}
          autoDemoBookingEnabled={autoDemoBookingEnabled}
          onToggleAutoDemoBooking={handleToggleAutoDemoBooking}
          onSelectAutoProvider={handleSelectAutoProvider}
          onConfirm={handleConfirmBooking}
          onBack={() => navigate('/compare')}
          onInspectCustomRoute={bookingDraft.isCustomWithoutSupportedLegs ? () => navigate('/custom-route') : undefined}
        />
      }
      break
    case '/pass':
      if (activePass) {
        const activeLegIdx = trip && trip.onePassId === activePass.passId
          ? Math.max(0, activePass.bookings.findIndex(b => b.status === 'ACTIVE' || b.status === 'DEMO_CONFIRMED'))
          : 0
        const isJourneyActive = Boolean(trip && !trip.arrived && trip.onePassId === activePass.passId)
        content = <JourneyPass
          pass={activePass}
          activeLegIndex={activeLegIdx}
          isJourneyActive={isJourneyActive}
          onStartJourney={startFromPass}
          onCancelPass={handleCancelActivePass}
          onBack={() => navigate('/')}
        />
      }
      break
    case '/journey':
      if (trip) content = <ActiveJourney trip={trip} setTrip={setTrip} evidence={evidence} end={endTrip}
        demoBar={demoBar} suggestedProblem={currentDemo?.suggestedProblem} suggestedActionLabel={currentDemo?.suggestedActionLabel}
        simulateOfflineTiles={simulateOfflineTiles} onReportConcern={() => navigate('/community/report')}
        account={account} onlineMode={onlineMode && !simulateOfflineTiles} isDemo={Boolean(currentDemo)}
        onOpenProfileSettings={() => navigate('/settings')}
        activePass={activePass}
        onUpdatePass={handleUpdateActivePass}
        onOpenPass={() => navigate('/pass')} />
      break
    case '/feedback':
      if (trip) {
        content = <Feedback journey={trip.journey} original={trip.original} fare={trip.paidBefore + trip.journey.fare}
          changes={Math.max(0, trip.ridesBefore + trip.journey.legs.filter(leg => leg.mode !== 'WALK').length - 1)}
          saved={savedFeedback} reports={() => showReports('/feedback')}
          save={(entry, reports) => {
            if (!writeFeedback({ reports: [...feedback.reports, ...reports], feedback: [...feedback.feedback, entry] })) return false
            if (entry.confidenceScore) {
              const nextConfidence = [
                ...confidenceFeedback,
                {
                  id: `conf-${Date.now()}`,
                  journey: trip.journey.kind,
                  rating: entry.rating,
                  confidenceScore: entry.confidenceScore,
                  createdAt: Date.now(),
                },
              ]
              setConfidenceFeedback(nextConfidence)
              saveConfidenceFeedback(nextConfidence)
            }
            setSavedFeedback(true)
            writeSaved('feedback-saved', true, true)
            return true
          }}
          another={() => { clearDemo(); changeInput({ ...input, destinationId: undefined }); endTrip() }} />
      }
      break
    case '/reports':
      content = <Reports log={feedback} back={() => navigate(reportReturn)} review={(id, status) =>
        writeFeedback({ ...feedback, reports: feedback.reports.map(report => report.id === id ? { ...report, status } : report) })} />
      break
    case '/safety':
      content = <SafetyIntelligenceHub
        concerns={publicConcerns}
        evidence={evidence}
        simulateOfflineTiles={simulateOfflineTiles}
        onUpdateConcerns={updatePublicConcerns}
        onOpenRouteInPlanner={(originId, destinationId, departAt) => {
          const nextInput = { originId, destinationId, departAt }
          const nextPrefs = { ...preferences, safetyAware: true }
          setInput(nextInput)
          writeSaved('input', nextInput, true)
          setStoredPreferences(nextPrefs)
          writeSaved('preferences', nextPrefs)
          clearPlan()
          chooseVariant('safest')
          navigate('/checks')
        }}
        onOpenInsights={() => navigate('/insights')}
      />
      break
    case '/community':
      content = <Community concerns={publicConcerns} onUpdate={updatePublicConcerns} onReport={() => navigate('/community/report')} onOpenInsights={() => navigate('/insights')} />
      break
    case '/community/report':
      content = <ReportConcernPage concerns={publicConcerns} onlineMode={onlineMode && !simulateOfflineTiles} onSubmitted={next => updatePublicConcerns(next)} back={() => navigate('/community')} />
      break
    case '/assist':
      content = <AssistPage trip={trip} originId={input.originId} destinationId={input.destinationId} shares={trustedShares} privateNotes={privateNotes}
        onSaveShares={next => { setTrustedShares(next); saveTrustedShares(next) }}
        onSavePrivateNotes={next => { setPrivateNotes(next); savePrivateIncidents(next) }}
        account={account} onlineMode={onlineMode && !simulateOfflineTiles} isDemo={Boolean(currentDemo)}
        onOpenProfileSettings={() => navigate('/settings')} />
      break
    case '/settings':
      content = <SettingsPage
        langCounts={{ concerns: publicConcerns.length, privateNotes: privateNotes.length, shares: trustedShares.length }}
        providerStatus={{
          mode: isSupabaseConfigured() ? 'connected_supabase' : 'local_demo',
          configured: isSupabaseConfigured(),
          pendingSyncCount: publicConcerns.filter(c => c.syncState === 'pending_sync').length,
        }}
        onSync={async () => {
          await syncPendingConcerns()
          setPublicConcerns(loadPublicConcerns(true))
        }}
        onClearPrivate={() => { setPrivateNotes([]); savePrivateIncidents([]); setTrustedShares([]); saveTrustedShares([]) }}
        onResetDemo={reset}
        onOpenInsights={() => navigate('/insights')}
        account={account}
        onAccountUpdated={updated => setAccount(updated)}
        onAccountDeleted={() => {
          setAccount(null)
          navigate('/welcome', true)
        }}
        onSignOut={signOut}
      />
      break
    case '/insights':
      content = <InsightsDashboard
        concerns={publicConcerns}
        confidenceFeedback={confidenceFeedback}
        configuredBackend={isSupabaseConfigured()}
        onUpdateConcerns={updatePublicConcerns}
        onBackToApp={() => navigate(signedIn ? '/' : '/welcome')}
      />
      break
    default: content = <MissingPage home={() => navigate('/', true)} />
  }

  const showBottomNav = signedIn && ['/', '/safety', '/community', '/community/report', '/assist', '/settings', '/reports'].includes(page)

  return <div className="app" key="raasta">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <div key={page} className="screen">{content}</div>
    {showBottomNav && (
      <nav className="bottom-nav" aria-label="Primary sections">
        <button type="button" className="bottom-nav-item" aria-current={page === '/' || page === '/reports' ? 'page' : undefined} onClick={() => navigate('/')}>
          <Compass size={19} aria-hidden />
          <span>{t('nav.journey')}</span>
        </button>
        <button type="button" className="bottom-nav-item" aria-current={page === '/safety' ? 'page' : undefined} onClick={() => navigate('/safety')}>
          <ShieldCheck size={19} aria-hidden />
          <span>{t('nav.safety')}</span>
        </button>
        <button type="button" className="bottom-nav-item" aria-current={page.startsWith('/community') ? 'page' : undefined} onClick={() => navigate('/community')}>
          <Users size={19} aria-hidden />
          <span>{t('nav.community')}</span>
        </button>
        <button type="button" className="bottom-nav-item" aria-current={page === '/assist' ? 'page' : undefined} onClick={() => navigate('/assist')}>
          <HandHelping size={19} aria-hidden />
          <span>{t('nav.assist')}</span>
        </button>
        <button type="button" className="bottom-nav-item" aria-current={page === '/settings' ? 'page' : undefined} onClick={() => navigate('/settings')}>
          <SettingsIcon size={19} aria-hidden />
          <span>{t('nav.settings')}</span>
        </button>
      </nav>
    )}
    {demoModalOpen && (
      <DemoSelector
        activeId={currentDemo?.id}
        busyId={demoBusyId}
        error={demoError}
        onSelect={id => void launchDemo(id)}
        onClose={() => setDemoModalOpen(false)}
      />
    )}
  </div>
}
