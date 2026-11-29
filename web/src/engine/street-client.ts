import type { Journey, LatLon } from './model'
import type { ActivityHeatSpot, CustomPathResult, JourneyRoutes, NearbyPlace, StreetRequest, StreetResponse } from './street-types'

type Result = StreetResponse['result']
interface PendingRequest {
  resolve: (result: Result) => void
  timeout: ReturnType<typeof setTimeout>
}

let worker: Worker | undefined
let nextId = 0
const pending = new Map<number, PendingRequest>()
const comparisons = new WeakMap<Journey, Map<boolean, Promise<JourneyRoutes | null>>>()

function finish(id: number, result: Result) {
  const request = pending.get(id)
  if (!request) return
  pending.delete(id)
  clearTimeout(request.timeout)
  request.resolve(result)
}

function getWorker(): Worker {
  if (worker) return worker
  const nextWorker = new Worker(new URL('./street-worker.ts', import.meta.url), { type: 'module' })
  nextWorker.addEventListener('message', (event: MessageEvent<StreetResponse>) => finish(event.data.id, event.data.result))
  function handleFailure(event: Event) {
    event.preventDefault()
    if (worker !== nextWorker) return
    nextWorker.terminate()
    worker = undefined
    for (const id of pending.keys()) finish(id, null)
  }
  nextWorker.addEventListener('error', handleFailure)
  nextWorker.addEventListener('messageerror', handleFailure)
  worker = nextWorker
  return nextWorker
}

function ask(request: StreetRequest): Promise<Result> {
  return new Promise(resolve => {
    const id = nextId++
    pending.set(id, { resolve, timeout: setTimeout(() => finish(id, null), 15_000) })
    try {
      getWorker().postMessage({ ...request, id })
    } catch {
      finish(id, null)
    }
  })
}

export function analyseJourney(journey: Journey, compare = false): Promise<JourneyRoutes | null> {
  let byVariant = comparisons.get(journey)
  if (!byVariant) {
    byVariant = new Map()
    comparisons.set(journey, byVariant)
  }
  const cached = byVariant.get(compare) ?? (compare ? undefined : byVariant.get(true))
  if (cached) return cached
  const request = ask({ type: 'journey', journey, compare }).then(result => {
    if (!result || Array.isArray(result) || 'spots' in result || 'totalDistanceM' in result) {
      byVariant.delete(compare)
      return null
    }
    return result
  })
  byVariant.set(compare, request)
  return request
}

export async function nearbyPlaces(at: LatLon, minute: number): Promise<NearbyPlace[]> {
  const result = await ask({ type: 'places', at, minute })
  if (!Array.isArray(result)) throw new Error('Street place data unavailable')
  return result
}

export async function activityHeatSpots(minute: number): Promise<ActivityHeatSpot[]> {
  const result = await ask({ type: 'activity', minute })
  if (!result || !('spots' in result)) throw new Error('Street activity data unavailable')
  return result.spots
}

export async function snapCustomPath(
  waypoints: LatLon[],
  minute: number,
  mode: 'WALK' | 'DRIVE' = 'WALK',
  anchorLastToPoint = true,
): Promise<CustomPathResult | null> {
  if (waypoints.length < 2) return null
  const result = await ask({ type: 'custom-path', waypoints, minute, mode, anchorLastToPoint })
  if (!result || Array.isArray(result) || !('totalDistanceM' in result)) return null
  return result
}
