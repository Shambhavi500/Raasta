import { applyReportExpirations, seedDemoConcerns } from './lifecycle'
import type { ConfidenceFeedbackEntry, PrivateIncidentNote, PublicConcernReport, TrustedShareRecord } from './types'

export type ProviderMode = 'local_demo' | 'connected_supabase'

export interface ProviderStatus {
  mode: ProviderMode
  configured: boolean
  pendingSyncCount: number
  lastSyncError?: string
}

const CONCERNS_KEY = 'raasta:v2:public-concerns'
const PRIVATE_NOTES_KEY = 'raasta:v2:private-incidents'
const SHARES_KEY = 'raasta:v2:trusted-shares'
const CONFIDENCE_KEY = 'raasta:v2:confidence-feedback'

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  return Boolean(url && key && /^https:\/\//u.test(url))
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function loadPublicConcerns(seedIfMissing = true): PublicConcernReport[] {
  const stored = readJson<PublicConcernReport[] | null>(CONCERNS_KEY, null)
  if (!stored) {
    if (!seedIfMissing) return []
    const seeded = seedDemoConcerns()
    writeJson(CONCERNS_KEY, seeded)
    return seeded
  }
  return applyReportExpirations(stored)
}

export function savePublicConcerns(reports: PublicConcernReport[]): boolean {
  return writeJson(CONCERNS_KEY, reports)
}

export function loadPrivateIncidents(): PrivateIncidentNote[] {
  return readJson<PrivateIncidentNote[]>(PRIVATE_NOTES_KEY, [])
}

export function savePrivateIncidents(notes: PrivateIncidentNote[]): boolean {
  return writeJson(PRIVATE_NOTES_KEY, notes)
}

export function loadTrustedShares(): TrustedShareRecord[] {
  return readJson<TrustedShareRecord[]>(SHARES_KEY, [])
}

export function saveTrustedShares(shares: TrustedShareRecord[]): boolean {
  return writeJson(SHARES_KEY, shares)
}

export function loadConfidenceFeedback(): ConfidenceFeedbackEntry[] {
  return readJson<ConfidenceFeedbackEntry[]>(CONFIDENCE_KEY, [])
}

export function saveConfidenceFeedback(entries: ConfidenceFeedbackEntry[]): boolean {
  return writeJson(CONFIDENCE_KEY, entries)
}

export function resetSafetyPlatformStorage(): void {
  writeJson(CONCERNS_KEY, null)
  writeJson(PRIVATE_NOTES_KEY, null)
  writeJson(SHARES_KEY, null)
  writeJson(CONFIDENCE_KEY, null)
}

export async function syncPendingConcerns(): Promise<ProviderStatus> {
  const configured = isSupabaseConfigured()
  const concerns = loadPublicConcerns(false)
  const pending = concerns.filter(item => item.syncState === 'pending_sync')
  if (!configured) {
    return { mode: 'local_demo', configured: false, pendingSyncCount: pending.length }
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  try {
    for (const item of pending) {
      const response = await fetch(`${url}/rest/v1/public_infrastructure_reports`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          id: item.id,
          category: item.category,
          area_id: item.areaId,
          area_label: item.areaLabel,
          place_name: item.placeName,
          bus_route: item.busRoute ?? null,
          description: item.description,
          status: item.status,
          created_at: new Date(item.createdAt).toISOString(),
          expires_at: new Date(item.expiresAt).toISOString(),
          corroborations: item.corroborations,
        }),
      })
      if (!response.ok) throw new Error(`Sync failed (${response.status})`)
      item.syncState = 'synced'
    }
    savePublicConcerns(concerns)
    return { mode: 'connected_supabase', configured: true, pendingSyncCount: 0 }
  } catch (err) {
    return {
      mode: 'connected_supabase',
      configured: true,
      pendingSyncCount: pending.length,
      lastSyncError: err instanceof Error ? err.message : 'Sync unavailable',
    }
  }
}
