import type { OnePassJourneyPass, OnePassStoreSnapshot } from './types'

export const ONEPASS_STORAGE_KEY = 'raasta:v1:onepass'

const emptyStore: OnePassStoreSnapshot = {
  passes: [],
  activePassId: null,
}

function getLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function isValidPass(value: unknown): value is OnePassJourneyPass {
  const item = value as OnePassJourneyPass | null
  return Boolean(
    item
    && typeof item.passId === 'string'
    && typeof item.passRef === 'string'
    && typeof item.parentJourneyId === 'string'
    && typeof item.passengerName === 'string'
    && Array.isArray(item.bookings)
    && item.journey
    && Array.isArray(item.journey.legs)
    && item.isDemo === true,
  )
}

export function loadOnePassStore(): OnePassStoreSnapshot {
  const storage = getLocalStorage()
  if (!storage) return emptyStore
  try {
    const raw = storage.getItem(ONEPASS_STORAGE_KEY)
    if (!raw) return emptyStore
    const parsed = JSON.parse(raw) as Partial<OnePassStoreSnapshot> | null
    if (!parsed || !Array.isArray(parsed.passes)) return emptyStore
    const passes = parsed.passes.filter(isValidPass)
    const activePassId = typeof parsed.activePassId === 'string' && passes.some(p => p.passId === parsed.activePassId)
      ? parsed.activePassId
      : null
    return { passes, activePassId }
  } catch {
    return emptyStore
  }
}

export function saveOnePassStore(snapshot: OnePassStoreSnapshot): boolean {
  const storage = getLocalStorage()
  if (!storage) return false
  try {
    storage.setItem(ONEPASS_STORAGE_KEY, JSON.stringify(snapshot))
    return true
  } catch {
    return false
  }
}

export function upsertOnePass(pass: OnePassJourneyPass, setActive = true): OnePassStoreSnapshot {
  const current = loadOnePassStore()
  const idx = current.passes.findIndex(item => item.passId === pass.passId)
  const nextPasses = idx >= 0
    ? current.passes.map((item, i) => (i === idx ? pass : item))
    : [pass, ...current.passes]

  const nextStore: OnePassStoreSnapshot = {
    passes: nextPasses.slice(0, 20),
    activePassId: setActive ? pass.passId : current.activePassId,
  }
  saveOnePassStore(nextStore)
  return nextStore
}

export function getOnePassById(passId: string | null | undefined): OnePassJourneyPass | null {
  if (!passId) return null
  const store = loadOnePassStore()
  return store.passes.find(item => item.passId === passId) ?? null
}

export function getActiveOnePass(): OnePassJourneyPass | null {
  const store = loadOnePassStore()
  return getOnePassById(store.activePassId)
}

export function setActiveOnePassId(passId: string | null): OnePassStoreSnapshot {
  const current = loadOnePassStore()
  const nextStore: OnePassStoreSnapshot = {
    passes: current.passes,
    activePassId: passId && current.passes.some(p => p.passId === passId) ? passId : null,
  }
  saveOnePassStore(nextStore)
  return nextStore
}

export function clearOnePassStorage(): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.removeItem(ONEPASS_STORAGE_KEY)
  } catch {
    // Ignore storage removal errors
  }
}
