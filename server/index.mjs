/**
 * Raasta Urban Safety Intelligence Backend API Server
 *
 * Lightweight Node.js standard-library HTTP API providing:
 *   - Viewport-bounded map queries (/api/safety/map)
 *   - Area search & explainable safety assessments (/api/safety/areas, /api/safety/areas/:id)
 *   - Nearby emergency facilities (/api/safety/emergency)
 *   - Route path safety evaluation (/api/safety/routes/assess)
 *   - Community reporting with validation, duplicate detection, sensitive masking, pagination (/api/safety/reports)
 *   - Moderation workflow (/api/safety/moderation/:id)
 *   - AI-assisted unstructured report extraction & explanation (/api/safety/ai/extract)
 *
 * Includes in-memory TTL caching, per-IP rate limiting, CORS headers, and zero external dependencies.
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assessRoutePath, assessSegment, haversineMetres } from '../shared/safetyCore.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../web/src/data/safety')

const SAFETY_SEGMENTS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'safety_segments.json'), 'utf8'))
const EMERGENCY_DATA = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'emergency_facilities.json'), 'utf8'))
const CRIME_STATS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'crime_statistics.json'), 'utf8'))
const PEDESTRIAN_DATA = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'pedestrian_corridors.json'), 'utf8'))

const SENSITIVE_CATEGORIES = new Set(['HARASSMENT_CONCERN', 'ISOLATED_WAIT_AREA'])
const ALLOWED_CATEGORIES = new Set([
  'POOR_LIGHTING', 'BROKEN_STREETLIGHT', 'HARASSMENT_CONCERN', 'BROKEN_FOOTPATH',
  'OBSTRUCTED_PATH', 'INACCESSIBLE_STOP', 'ISOLATED_WAIT_AREA', 'UNSAFE_CROSSING',
  'TRANSIT_INFRASTRUCTURE', 'OTHER',
])

const CACHE_TTL_MS = 30_000
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQ = Number(process.env.SAFETY_API_RATE_LIMIT || 180)

export function createSafetyServerState() {
  return {
    reports: [],
    moderationLog: [],
    cache: new Map(),
    rateBuckets: new Map(),
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': process.env.SAFETY_CORS_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    ...extraHeaders,
  })
  res.end(body)
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', chunk => {
      size += chunk.length
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim()
        resolve(text ? JSON.parse(text) : {})
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function checkRateLimit(state, ip) {
  const now = Date.now()
  const entry = state.rateBuckets.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS }
  if (now > entry.resetAt) {
    entry.count = 0
    entry.resetAt = now + RATE_LIMIT_WINDOW_MS
  }
  entry.count += 1
  state.rateBuckets.set(ip, entry)
  return { allowed: entry.count <= RATE_LIMIT_MAX_REQ, remaining: Math.max(0, RATE_LIMIT_MAX_REQ - entry.count) }
}

function parseBbox(raw) {
  if (!raw) return null
  const parts = raw.split(',').map(Number)
  if (parts.length !== 4 || parts.some(n => !Number.isFinite(n))) return null
  const [south, west, north, east] = parts
  if (south > north || west > east) return null
  return { south, west, north, east }
}

function maskSensitiveReport(report) {
  if (!SENSITIVE_CATEGORIES.has(report.category)) return report
  return {
    ...report,
    approxLat: null,
    approxLon: null,
    hasPhotoAttachment: false,
    locationMasked: true,
  }
}

function deterministicAiExtract(text) {
  const low = String(text || '').toLowerCase()
  const category = low.includes('harass') || low.includes('stalk') ? 'HARASSMENT_CONCERN'
    : low.includes('streetlight') || low.includes('dark') || low.includes('unlit') ? 'POOR_LIGHTING'
      : low.includes('footpath') || low.includes('sidewalk') ? 'BROKEN_FOOTPATH'
        : low.includes('crossing') ? 'UNSAFE_CROSSING'
          : low.includes('isolated') ? 'ISOLATED_WAIT_AREA'
            : 'OTHER'
  const area = SAFETY_SEGMENTS.city.corridorAreas.find(a => low.includes(a.label.toLowerCase().split(' ')[0])) || null
  return {
    category,
    suggestedAreaId: area?.id || null,
    suggestedAreaLabel: area?.label || null,
    coordinatesManufactured: false,
    needsReview: area === null,
    confidence: area ? 0.72 : 0.45,
    provider: 'deterministic_fallback',
  }
}

async function aiExtractWithOptionalLlm(text) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  const openaiKey = process.env.OPENAI_API_KEY?.trim()
  const fallback = deterministicAiExtract(text)
  if (!geminiKey && !openaiKey) return fallback

  const prompt = `Extract safety report fields from this text as JSON with keys category (one of ${[...ALLOWED_CATEGORIES].join(',')}), summary (max 140 chars), and needsReview (boolean). Never invent coordinates. Text: ${String(text).slice(0, 1000)}`
  try {
    if (openaiKey) {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (resp.ok) {
        const data = await resp.json()
        const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}')
        return { ...fallback, ...parsed, provider: 'openai' }
      }
    } else if (geminiKey) {
      const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash'
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (resp.ok) {
        const data = await resp.json()
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}'
        const parsed = JSON.parse(raw)
        return { ...fallback, ...parsed, provider: 'gemini' }
      }
    }
  } catch {
    // Graceful fallback
  }
  return fallback
}

export function createSafetyHttpHandler(state = createSafetyServerState()) {
  return async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': process.env.SAFETY_CORS_ORIGIN || '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      })
      res.end()
      return
    }

    const ip = req.socket?.remoteAddress || 'unknown'
    const rate = checkRateLimit(state, ip)
    if (!rate.allowed) {
      sendJson(res, 429, { error: 'Rate limit exceeded. Please retry shortly.' }, { 'Retry-After': '60' })
      return
    }

    const url = new URL(req.url || '/', 'http://localhost')
    const pathname = url.pathname

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          city: SAFETY_SEGMENTS.city.cityId,
          segments: SAFETY_SEGMENTS.segmentCount,
          emergencyFacilities: EMERGENCY_DATA.facilities.length,
          crimeDatasetStatus: CRIME_STATS.status,
          generatedOn: SAFETY_SEGMENTS.generatedOn,
        })
        return
      }

      if (req.method === 'GET' && pathname === '/api/safety/map') {
        const bbox = parseBbox(url.searchParams.get('bbox'))
        const timeBucket = ['DAY', 'NIGHT', 'ALL_DAY'].includes(url.searchParams.get('time') || '')
          ? url.searchParams.get('time')
          : 'ALL_DAY'
        const cacheKey = `map:${url.searchParams.get('bbox') || 'all'}:${timeBucket}:${state.reports.length}`
        const cached = state.cache.get(cacheKey)
        if (cached && Date.now() < cached.expiresAt) {
          sendJson(res, 200, cached.payload, { 'X-Cache': 'HIT' })
          return
        }

        const filteredSegments = SAFETY_SEGMENTS.segments.filter(seg => {
          if (!bbox) return true
          return seg.center.lat >= bbox.south && seg.center.lat <= bbox.north
            && seg.center.lon >= bbox.west && seg.center.lon <= bbox.east
        })
        const assessed = filteredSegments.map(seg => ({
          ...seg,
          assessment: assessSegment(seg, { timeBucket, communityReports: state.reports }),
        }))
        const facilities = EMERGENCY_DATA.facilities.filter(fac => {
          if (!bbox) return true
          return fac.lat >= bbox.south && fac.lat <= bbox.north && fac.lon >= bbox.west && fac.lon <= bbox.east
        })
        const payload = {
          city: SAFETY_SEGMENTS.city,
          generatedOn: SAFETY_SEGMENTS.generatedOn,
          timeBucket,
          sources: SAFETY_SEGMENTS.sources,
          crimeContext: CRIME_STATS,
          segmentCount: assessed.length,
          segments: assessed,
          facilities,
          pedestrianSegments: PEDESTRIAN_DATA.segments.slice(0, 400),
          observations: state.reports.filter(r => r.status !== 'REJECTED').map(maskSensitiveReport),
        }
        state.cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload })
        sendJson(res, 200, payload, { 'X-Cache': 'MISS' })
        return
      }

      if (req.method === 'GET' && pathname === '/api/safety/areas') {
        const q = (url.searchParams.get('q') || '').trim().toLowerCase()
        const timeBucket = ['DAY', 'NIGHT', 'ALL_DAY'].includes(url.searchParams.get('time') || '')
          ? url.searchParams.get('time')
          : 'ALL_DAY'
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 25)))
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))

        const matches = SAFETY_SEGMENTS.segments.filter(seg =>
          !q || seg.name.toLowerCase().includes(q) || seg.areaId.toLowerCase().includes(q) || seg.id.toLowerCase().includes(q),
        )
        const paged = matches.slice(offset, offset + limit).map(seg => ({
          ...seg,
          assessment: assessSegment(seg, { timeBucket, communityReports: state.reports }),
        }))
        sendJson(res, 200, { total: matches.length, limit, offset, items: paged })
        return
      }

      if (req.method === 'GET' && pathname.startsWith('/api/safety/areas/')) {
        const id = decodeURIComponent(pathname.slice('/api/safety/areas/'.length))
        const timeBucket = ['DAY', 'NIGHT', 'ALL_DAY'].includes(url.searchParams.get('time') || '')
          ? url.searchParams.get('time')
          : 'ALL_DAY'
        const seg = SAFETY_SEGMENTS.segments.find(s => s.id === id || s.areaId === id)
        if (!seg) {
          sendJson(res, 404, { error: 'Geographical segment not found' })
          return
        }
        const assessment = assessSegment(seg, { timeBucket, communityReports: state.reports })
        const nearbyFacilities = EMERGENCY_DATA.facilities
          .map(f => ({ ...f, distanceM: Math.round(haversineMetres(seg.center.lat, seg.center.lon, f.lat, f.lon)) }))
          .sort((a, b) => a.distanceM - b.distanceM)
          .slice(0, 8)
        sendJson(res, 200, {
          segment: seg,
          assessment,
          nearbyFacilities,
          crimeContext: CRIME_STATS,
          sources: SAFETY_SEGMENTS.sources,
        })
        return
      }

      if (req.method === 'GET' && pathname === '/api/safety/emergency') {
        const lat = Number(url.searchParams.get('lat'))
        const lon = Number(url.searchParams.get('lon'))
        const radiusM = Math.min(10_000, Math.max(100, Number(url.searchParams.get('radiusM') || 2000)))
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          sendJson(res, 400, { error: 'Valid lat and lon query parameters are required.' })
          return
        }
        const items = EMERGENCY_DATA.facilities
          .map(f => ({ ...f, distanceM: Math.round(haversineMetres(lat, lon, f.lat, f.lon)) }))
          .filter(f => f.distanceM <= radiusM)
          .sort((a, b) => a.distanceM - b.distanceM)
          .slice(0, 25)
        sendJson(res, 200, {
          center: { lat, lon },
          radiusM,
          emergencyContacts: SAFETY_SEGMENTS.city.emergencyContacts,
          items,
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/safety/routes/assess') {
        const body = await readJsonBody(req)
        const routes = Array.isArray(body.routes) ? body.routes : []
        if (!routes.length || routes.length > 10) {
          sendJson(res, 400, { error: 'Provide between 1 and 10 route geometries in routes[].' })
          return
        }
        const timeBucket = ['DAY', 'NIGHT', 'ALL_DAY'].includes(body.timeBucket) ? body.timeBucket : 'ALL_DAY'
        const assessedSegments = SAFETY_SEGMENTS.segments.map(seg => ({
          ...seg,
          assessment: assessSegment(seg, { timeBucket, communityReports: state.reports }),
        }))
        const results = routes.map((route, idx) => ({
          id: route.id || `route-${idx}`,
          summary: assessRoutePath(route.points || [], assessedSegments, EMERGENCY_DATA.facilities),
        }))
        sendJson(res, 200, { timeBucket, results })
        return
      }

      if (req.method === 'GET' && pathname === '/api/safety/reports') {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 30)))
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0))
        const statusFilter = url.searchParams.get('status')
        const visible = state.reports.filter(r =>
          r.status !== 'REJECTED' && (!statusFilter || r.status === statusFilter),
        )
        sendJson(res, 200, {
          total: visible.length,
          limit,
          offset,
          items: visible.slice(offset, offset + limit).map(maskSensitiveReport),
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/safety/reports') {
        const body = await readJsonBody(req)
        if (!ALLOWED_CATEGORIES.has(body.category)) {
          sendJson(res, 400, { error: 'Invalid safety observation category.' })
          return
        }
        const area = SAFETY_SEGMENTS.city.corridorAreas.find(a => a.id === body.areaId)
        if (!area) {
          sendJson(res, 400, { error: 'Invalid areaId for configured city.' })
          return
        }
        const description = String(body.description || '').trim().slice(0, 400)
        const sensitive = SENSITIVE_CATEGORIES.has(body.category)
        const existingDup = state.reports.find(
          r => r.category === body.category && r.areaId === area.id && r.status !== 'REJECTED' && r.status !== 'RESOLVED',
        )
        if (existingDup) existingDup.corroborations += 1

        const now = Date.now()
        const report = {
          id: `obs-${crypto.randomUUID().slice(0, 8)}`,
          category: body.category,
          areaId: area.id,
          areaLabel: area.label,
          approxLat: sensitive ? null : (typeof body.approxLat === 'number' ? body.approxLat : area.lat),
          approxLon: sensitive ? null : (typeof body.approxLon === 'number' ? body.approxLon : area.lon),
          observedAt: body.observedAt || new Date(now).toISOString(),
          isAnonymous: body.isAnonymous !== false,
          hasPhotoAttachment: sensitive ? false : Boolean(body.hasPhotoAttachment),
          description,
          status: existingDup ? 'CORROBORATION_REQUESTED' : 'AWAITING_REVIEW',
          verificationTier: 'UNVERIFIED_COMMUNITY',
          corroborations: 1,
          duplicateOfId: existingDup?.id,
          createdAt: now,
          expiresAt: now + 14 * 86_400_000,
        }
        state.reports.unshift(report)
        state.cache.clear()
        sendJson(res, 201, { report: maskSensitiveReport(report), duplicateOf: existingDup?.id || null })
        return
      }

      if (req.method === 'POST' && pathname.startsWith('/api/safety/moderation/')) {
        const id = decodeURIComponent(pathname.slice('/api/safety/moderation/'.length))
        const body = await readJsonBody(req)
        const target = state.reports.find(r => r.id === id)
        if (!target) {
          sendJson(res, 404, { error: 'Report not found' })
          return
        }
        if (!['MODERATED', 'REJECTED', 'RESOLVED', 'OFFICIAL_DOCUMENTED'].includes(body.status)) {
          sendJson(res, 400, { error: 'Invalid moderation transition status.' })
          return
        }
        target.status = body.status
        target.verificationTier = body.status === 'OFFICIAL_DOCUMENTED' ? 'OFFICIAL_DOCUMENTED' : 'MODERATED_COMMUNITY'
        state.moderationLog.push({ id: crypto.randomUUID(), reportId: id, toStatus: body.status, note: String(body.note || ''), at: Date.now() })
        state.cache.clear()
        sendJson(res, 200, { report: maskSensitiveReport(target) })
        return
      }

      if (req.method === 'POST' && pathname === '/api/safety/ai/extract') {
        const body = await readJsonBody(req)
        if (!body.text || typeof body.text !== 'string') {
          sendJson(res, 400, { error: 'text string is required.' })
          return
        }
        const extracted = await aiExtractWithOptionalLlm(body.text)
        sendJson(res, 200, extracted)
        return
      }

      sendJson(res, 404, { error: 'Endpoint not found' })
    } catch (err) {
      const status = err?.status || 500
      sendJson(res, status, { error: err?.message || 'Internal server error' })
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.SAFETY_API_PORT || 8787)
  const server = http.createServer(createSafetyHttpHandler())
  server.listen(port, () => {
    console.log(`Raasta Safety Intelligence API listening on http://127.0.0.1:${port}`)
  })
}
