import {
  Accessibility, Armchair, Check, ChevronDown, CircleHelp, Clock3, Compass, Flag, Footprints, IndianRupee,
  Info, LogOut, MapPin, RotateCcw, Search, Shield, Timer, UserRound, X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { corridor, formatClock, parseClock, puneMinute, type Preferences } from './engine'
import { useI18n } from './i18n'
import { Action, Button, Dialog, Header, MapLayout, crowDistance, distanceLabel } from './ui'
import MapPanel from './MapPanel'

const logo = '/brand/raasta-logo.png'
export const goals = [
  { id: 'TIME', label: 'Time', description: 'Arrive as early as possible.', icon: Timer },
  { id: 'COST', label: 'Cost', description: 'Spend as little as possible.', icon: IndianRupee },
  { id: 'CONVENIENCE', label: 'Convenience', description: 'Less waiting, fewer changes and more reliable times.', icon: Armchair },
  { id: 'ACCESSIBILITY', label: 'Accessibility', description: 'Less walking and fewer changes. Step-free access at stations is unknown.', icon: Accessibility },
] as const

export type TripInput = { originId: string; destinationId?: string; departAt?: number }
export type Navigate = (path: string, replace?: boolean) => void

export function PreferencesSummary({ preferences }: { preferences: Preferences }) {
  const priorities = goals.filter(goal => preferences.goals.includes(goal.id)).map(goal => goal.label).join(', ')
  return <p className="preferences-summary">Priorities: {priorities || 'balanced'}{preferences.safetyAware && ' · Safety-aware'}{preferences.avoidLongWalks && ' · Avoid long walks'}</p>
}

export function TripLabel({ input, departure }: { input: TripInput; departure?: number }) {
  const origin = corridor.origins.find(place => place.id === input.originId)
  const destination = corridor.destinations.find(place => place.id === input.destinationId)
  const time = departure ?? input.departAt
  return <p className="muted trip-label">{origin?.name} → {destination?.name} · {time === undefined ? 'Now' : formatClock(time)}</p>
}

export function Welcome({ signIn }: { signIn: () => void }) {
  const { t } = useI18n()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  return <main className="welcome" id="main-content">
    <div className="welcome-brand">
      <img src={logo} width="56" height="56" alt="" />
      <h1>Raasta</h1>
    </div>
    <p className="welcome-tagline muted">{t('welcome.tagline')}</p>
    <div className="demo-banner">
      <Info size={22} aria-hidden />
      <p>{t('welcome.demoBanner')}</p>
    </div>
    <form className="stage-stack" onSubmit={event => {
      event.preventDefault()
      if (code === '123456') signIn()
      else setError(code.length !== 6 ? 'Enter the 6-digit demo code.' : 'That code is incorrect. Try 123456.')
    }}>
      <label className="form-field">
        <span>{t('welcome.codeLabel')}</span>
        <input value={code} onChange={event => { setCode(event.target.value.replace(/\D/g, '').slice(0, 6)); setError('') }}
          autoComplete="off" inputMode="numeric" maxLength={6} aria-invalid={Boolean(error)} aria-describedby={error ? 'demo-error' : undefined} />
      </label>
      {error && <p className="error" id="demo-error" role="alert">{error}</p>}
      <Button type="submit">{t('welcome.submit')}</Button>
    </form>
  </main>
}

export function Sources() {
  return <details className="sources">
    <summary>Where these numbers come from</summary>
    <p className="muted">Demo corridor: {corridor.corridor}. Data built on {corridor.generatedOn}.</p>
    <ul>{corridor.sources.map(source => <li key={source.id}>
      {/^https:\/\//u.test(source.url)
        ? <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
        : <strong>{source.title}</strong>}
      <p className="muted">Retrieved {source.retrieved}. {source.note}</p>
    </li>)}</ul>
  </details>
}

function PlaceRow({ name, subtitle, action, selected = false }: {
  name: string; subtitle: string; action: () => void; selected?: boolean
}) {
  return <button type="button" className="place-row" onClick={action}>
    <span className="round-icon"><MapPin size={22} aria-hidden /></span>
    <span><strong>{name}</strong><span className="muted">{subtitle}</span></span>
    {selected && <Check className="lime" size={20} aria-label="Selected" />}
  </button>
}

export function Planner({
  input, change, navigate, signOut, reset, openDemos, resume, simulateOfflineTiles = false,
}: {
  input: TripInput; change: (input: TripInput) => void; navigate: Navigate; signOut: () => void
  reset: () => void; openDemos: () => void; resume?: () => void; simulateOfflineTiles?: boolean
}) {
  const { t } = useI18n()
  const [modal, setModal] = useState<'account' | 'time' | 'reset'>()
  const [time, setTime] = useState('')
  const origin = corridor.origins.find(place => place.id === input.originId) ?? corridor.origins[0]
  const destination = corridor.destinations.find(place => place.id === input.destinationId)
  const pins = [
    { point: origin, label: origin.name, kind: 'origin' as const },
    ...corridor.recoveryPoints.map(place => ({ point: place, label: place.name, kind: 'stop' as const })),
    ...corridor.metro.stations.map(place => ({ point: place, label: `${place.name} Metro`, kind: 'stop' as const, color: '#38bdf8' })),
    ...(destination ? [{ point: destination, label: destination.name, kind: 'destination' as const }] : []),
  ]

  function showTime() {
    const minute = input.departAt ?? puneMinute()
    setTime(`${Math.floor(minute / 60).toString().padStart(2, '0')}:${(minute % 60).toString().padStart(2, '0')}`)
    setModal('time')
  }

  return <>
    <MapLayout kind="planner"
      map={<MapPanel pins={pins} focusPoints={destination ? [origin, destination] : [origin]} simulateOfflineTiles={simulateOfflineTiles} />}
      overlay={
        <div className="map-top">
          <button type="button" className="map-button icon-button" aria-label="Account" onClick={() => setModal('account')}><UserRound size={21} aria-hidden /></button>
          <div className="map-brand"><img src={logo} alt="" width="26" height="26" /> Raasta</div>
        </div>
      }
      action={<Button onClick={() => navigate('/preferences')} disabled={!destination}>{destination ? t('planner.continue') : t('planner.selectDestination')}</Button>}>
      <div className="inline-between planner-head">
        <h1>{t('planner.title')}</h1>
        <button type="button" className="explore-demos-pill" onClick={openDemos}>
          <Compass size={16} aria-hidden /> {t('planner.exploreDemos')}
        </button>
      </div>
      {resume && <Button variant="outline" onClick={resume}>{t('planner.resume')}</Button>}
      <div className="trip-fields">
        <button type="button" onClick={() => navigate('/search/from')}><i className="field-dot" /><span><small>{t('planner.from')}</small><strong>{origin.name}</strong></span></button>
        <button type="button" onClick={() => navigate('/search/to')}><i className="field-dot field-dot-to" /><span><small>{t('planner.to')}</small><strong className={!destination ? 'muted' : ''}>{destination?.name ?? t('planner.chooseDestination')}</strong></span></button>
      </div>
      <div className="inline-between">
        <strong>{t('planner.when')}</strong>
        <button type="button" className="time-pill"
          aria-label={input.departAt === undefined ? 'Departure time: Now' : `Departure time: Depart ${formatClock(input.departAt)}`} onClick={showTime}>
          <Clock3 size={17} aria-hidden />{input.departAt === undefined ? t('planner.now') : `Depart ${formatClock(input.departAt)}`}<ChevronDown size={16} aria-hidden />
        </button>
      </div>
      <section className="places-section">
        <h2>{t('planner.supportedDestinations')}</h2>
        {corridor.destinations.map(place => <PlaceRow key={place.id} name={place.name}
          subtitle={`Near ${place.metroStation} Metro · ${distanceLabel(crowDistance(place, origin))}`}
          selected={destination?.id === place.id} action={() => change({ ...input, destinationId: place.id })} />)}
      </section>
    </MapLayout>
    {modal === 'time' && <Dialog title="When do you want to leave?" close={() => setModal(undefined)} className="center-dialog">
      <form className="stage-stack" onSubmit={event => {
        event.preventDefault()
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return
        change({ ...input, departAt: parseClock(time) })
        setModal(undefined)
      }}>
        <label className="form-field"><span>Departure time (Pune)</span><input type="time" value={time} onChange={event => setTime(event.target.value)} required /></label>
        <Button type="submit">Set time</Button>
        <Button variant="text" onClick={() => { change({ ...input, departAt: undefined }); setModal(undefined) }}>Leave now</Button>
      </form>
    </Dialog>}
    {modal === 'account' && <Dialog title="Account" close={() => setModal(undefined)}>
      <p className="muted">Signed in with local demo access.</p>
      <Button variant="outline" onClick={() => navigate('/reports')}><Flag size={18} aria-hidden /> Your reports</Button>
      <Button variant="outline" onClick={() => setModal('reset')}><RotateCcw size={18} aria-hidden /> Reset demo</Button>
      <Button variant="outline" onClick={signOut}><LogOut size={18} aria-hidden /> Sign out</Button>
      <Sources />
    </Dialog>}
    {modal === 'reset' && <Dialog title="Reset demo?" close={() => setModal(undefined)} className="center-dialog">
      <p>This clears the trip, preferences, reports and feedback stored by Raasta on this browser.</p>
      <Button variant="danger" onClick={reset}>Reset demo</Button>
      <Button variant="text" onClick={() => setModal(undefined)}>Cancel</Button>
    </Dialog>}
  </>
}

export function PlaceSearch({ field, input, change, back }: {
  field: 'from' | 'to'; input: TripInput; change: (input: TripInput) => void; back: () => void
}) {
  const [query, setQuery] = useState('')
  const from = field === 'from'
  const label = from ? 'Choose a starting point' : 'Choose a destination'
  const places = from ? corridor.origins : corridor.destinations
  const results = places.filter(place => place.name.toLowerCase().includes(query.trim().toLowerCase()))

  return <main className="stage" id="main-content">
    <Header title="Plan a journey" back={back} />
    <div className="stage-content stage-stack">
      <label className="form-field">
        <span>{label}</span>
        <div className="search-field">
          <Search size={20} aria-hidden />
          <input value={query} onChange={event => setQuery(event.target.value)} type="search" placeholder={label} />
          {query && <button className="icon-button" type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={18} aria-hidden /></button>}
        </div>
      </label>
      <div aria-live="polite">
        {!results.length && <p className="muted">No matches. This demo covers {corridor.corridor}.</p>}
        {results.map(place => <PlaceRow key={place.id} name={place.name}
          subtitle={'metroStation' in place ? `Near ${place.metroStation} Metro` : 'Kharadi, Pune'}
          selected={place.id === (from ? input.originId : input.destinationId)}
          action={() => { change(from ? { ...input, originId: place.id } : { ...input, destinationId: place.id }); back() }} />)}
      </div>
    </div>
  </main>
}

function PreferenceSwitch({ name, description, icon, value, toggle }: {
  name: string; description: string; icon: ReactNode; value: boolean; toggle: () => void
}) {
  return <label className="preference-switch">
    {icon}
    <span><strong>{name}</strong><span className="muted">{description}</span></span>
    <input type="checkbox" role="switch" checked={value} onChange={toggle} aria-label={name} />
  </label>
}

export function TravelPreferences({ input, value, saved, update, back, submit }: {
  input: TripInput; value: Preferences; saved: boolean; update: (next: Preferences) => void
  back: () => void; submit: () => void
}) {
  const { t } = useI18n()
  return <main className="stage" id="main-content">
    <Header title={t('prefs.title')} back={back} />
    <div className="stage-content stage-stack">
      <TripLabel input={input} />
      {saved && <p className="lime">Your preferences from last time. Change them or keep them.</p>}
      <h2>{t('prefs.whatMatters')}</h2>
      <p className="muted">Pick one or more. With none picked, Raasta balances all of them.</p>
      <div className="preference-goals" role="group" aria-label="Travel priorities">
        {goals.map(({ id, label, description, icon: Icon }) => {
          const selected = value.goals.includes(id)
          return <button key={id} type="button" aria-pressed={selected} className="preference-goal"
            onClick={() => update({ ...value, goals: selected ? value.goals.filter(goal => goal !== id) : [...value.goals, id] })}>
            <span className="round-icon"><Icon size={23} aria-hidden /></span>
            <span><strong>{label}</strong><span className="muted">{description}</span></span>
            {selected && <span className="goal-check"><Check size={14} strokeWidth={3} aria-hidden /></span>}
          </button>
        })}
      </div>
      <div className="preference-switches">
        <PreferenceSwitch name="Safety-aware routing" description={t('prefs.safetyAwareDesc')}
          icon={<Shield size={23} aria-hidden />} value={value.safetyAware} toggle={() => update({ ...value, safetyAware: !value.safetyAware })} />
        <PreferenceSwitch name="Avoid long walks" description={t('prefs.avoidLongWalksDesc')}
          icon={<Footprints size={23} aria-hidden />} value={value.avoidLongWalks} toggle={() => update({ ...value, avoidLongWalks: !value.avoidLongWalks })} />
        <PreferenceSwitch name={t('prefs.considerReports')} description={t('prefs.considerReportsDesc')}
          icon={<Flag size={23} aria-hidden />} value={value.considerReports !== false} toggle={() => update({ ...value, considerReports: value.considerReports === false })} />
      </div>
    </div>
    <Action><Button onClick={submit}>{t('prefs.findRoutes')}</Button></Action>
  </main>
}

export function MissingPage({ home }: { home: () => void }) {
  return <main className="stage" id="main-content">
    <Header title="Page unavailable" />
    <div className="stage-content stage-stack"><p><CircleHelp size={20} aria-hidden /> Return to the planner to choose a trip.</p><Button onClick={home}>Plan a journey</Button></div>
  </main>
}
