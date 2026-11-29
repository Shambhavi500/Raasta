/**
 * Raasta Explainable Safety Intelligence Core (shared between Node backend and Web SPA).
 *
 * All calculations are deterministic. Missing datasets (e.g. street-level NCRB crime
 * or incomplete OSM streetlight tags) are explicitly marked UNAVAILABLE and never
 * fabricated or treated as proof of safety.
 */

export const DEFAULT_SAFETY_WEIGHTS = Object.freeze({
  historicalCrime: 0.30,
  streetLighting: 0.20,
  pedestrianInfra: 0.15,
  communityReports: 0.15,
  emergencyAccess: 0.10,
  contextualFactors: 0.10,
})

export const ASSESSMENT_BANDS = [
  { max: 32, label: 'Lower observed concern', color: '#10B981', tier: 'LOWER' },
  { max: 52, label: 'Moderate observed concern', color: '#EAB308', tier: 'MODERATE' },
  { max: 70, label: 'Elevated observed concern', color: '#F59E0B', tier: 'ELEVATED' },
  { max: 100, label: 'Higher observed concern', color: '#DC2626', tier: 'HIGHER' },
]

export function clamp(min, max, value) {
  return Math.max(min, Math.min(max, value))
}

export function haversineMetres(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
}

const SEVERITY_BY_CATEGORY = {
  HARASSMENT_CONCERN: 82,
  ISOLATED_WAIT_AREA: 74,
  POOR_LIGHTING: 66,
  BROKEN_STREETLIGHT: 68,
  UNSAFE_CROSSING: 64,
  BROKEN_FOOTPATH: 54,
  OBSTRUCTED_PATH: 50,
  INACCESSIBLE_STOP: 52,
  TRANSIT_INFRASTRUCTURE: 48,
  OTHER: 55,
}

const ACTIVE_MODERATION_STATUSES = new Set(['MODERATED', 'ASSIGNED', 'IN_PROGRESS', 'OFFICIAL_DOCUMENTED'])

/**
 * Assess a single geographical segment deterministically.
 */
export function assessSegment(segment, options = {}) {
  const weights = { ...DEFAULT_SAFETY_WEIGHTS, ...(options.weights || {}) }
  const timeBucket = options.timeBucket || 'ALL_DAY'
  const nowMs = options.nowMs ?? Date.now()
  const communityReports = Array.isArray(options.communityReports) ? options.communityReports : []
  const localCrimeRecords = Array.isArray(options.localCrimeRecords) ? options.localCrimeRecords : []

  const m = segment.metrics
  const factors = {}
  const indicators = []
  let weightedSum = 0
  let availableWeight = 0
  const totalWeight = Object.values(weights).reduce((s, w) => s + (Number.isFinite(w) ? Math.max(0, w) : 0), 0) || 1

  // A. Historical crime indicators (only non-synthetic area-matched records; never city-level disaggregation)
  const matchedCrime = localCrimeRecords.filter(
    r => !r.isDevelopmentFixture
      && (r.segmentId === segment.id || (r.areaId && r.areaId === segment.areaId))
      && r.reportedCases !== null
      && r.reportedCases !== undefined,
  )
  if (matchedCrime.length > 0) {
    const totalCases = matchedCrime.reduce((sum, r) => sum + Number(r.reportedCases || 0), 0)
    const crimeScore = Math.round(clamp(10, 95, 25 + 65 * (1 - Math.exp(-totalCases / 20))))
    factors.historicalCrime = {
      status: 'AVAILABLE',
      score: crimeScore,
      weight: weights.historicalCrime,
      detail: `${totalCases} historically documented cases across ${matchedCrime.length} local record(s).`,
    }
    weightedSum += crimeScore * weights.historicalCrime
    availableWeight += weights.historicalCrime
    if (crimeScore >= 60) {
      indicators.push(`Elevated historical incident count (${totalCases} documented cases) in available local records.`)
    }
  } else {
    factors.historicalCrime = {
      status: 'UNAVAILABLE',
      score: null,
      weight: weights.historicalCrime,
      detail: 'No street- or segment-level official crime dataset available (city-level NCRB totals are never disaggregated to streets).',
    }
  }

  // B. Street lighting & infrastructure (never assume missing tags = unlit)
  if (m.lightingDataStatus === 'AVAILABLE' && m.litTagCoveragePct !== null && m.litTagCoveragePct >= 15) {
    const litRatio = clamp(0, 1, (m.litYesPct ?? 50) / 100)
    const lampBoost = clamp(0, 0.3, (m.streetLampCount ?? 0) / 40)
    const lightingScore = Math.round(clamp(5, 95, 100 * (1 - Math.min(1, litRatio + lampBoost))))
    factors.streetLighting = {
      status: 'AVAILABLE',
      score: lightingScore,
      weight: weights.streetLighting,
      detail: `OSM lit tag coverage ${m.litTagCoveragePct}% (${m.streetLampCount ?? 0} mapped lamps).`,
    }
    weightedSum += lightingScore * weights.streetLighting
    availableWeight += weights.streetLighting
    if (lightingScore >= 60) {
      indicators.push('Limited mapped street lighting coverage on tagged stretches.')
    } else if (lightingScore <= 30) {
      indicators.push('Mapped street lighting tags indicate lit major stretches.')
    }
  } else {
    factors.streetLighting = {
      status: 'UNAVAILABLE',
      score: null,
      weight: weights.streetLighting,
      detail: 'Streetlight tags are not sufficiently mapped in the OSM snapshot; unmapped roads are not assumed unlit.',
    }
  }

  // C. Pedestrian accessibility and road conditions (real OSM street network)
  const pedComposite = 0.65 * clamp(0, 1, m.pedestrianInfraRatio) + 0.35 * clamp(0, 1, m.walkableShare)
  const pedScore = Math.round(clamp(10, 92, 100 * (1 - pedComposite)))
  factors.pedestrianInfra = {
    status: 'AVAILABLE',
    score: pedScore,
    weight: weights.pedestrianInfra,
    detail: `Walkable road share ${Math.round(m.walkableShare * 100)}%, pedestrian/arterial coverage index ${Math.round(m.pedestrianInfraRatio * 100)}%.`,
  }
  weightedSum += pedScore * weights.pedestrianInfra
  availableWeight += weights.pedestrianInfra
  if (pedScore >= 60) {
    indicators.push('Lower dedicated footpath and walkable street coverage in OSM network.')
  } else if (pedScore <= 35) {
    indicators.push('Strong walkable street and pedestrian pathway connectivity.')
  }

  // D. Community-reported observations (strictly bounded, moderated/verified only)
  const matchingReports = communityReports.filter(r => {
    if (!ACTIVE_MODERATION_STATUSES.has(r.status) || r.duplicateOfId) return false
    if (r.expiresAt && nowMs >= r.expiresAt) return false
    if (r.areaId === segment.areaId) return true
    if (typeof r.approxLat === 'number' && typeof r.approxLon === 'number') {
      return haversineMetres(segment.center.lat, segment.center.lon, r.approxLat, r.approxLon) <= 900
    }
    return false
  })
  const unverifiedNearbyCount = communityReports.filter(
    r => (r.status === 'AWAITING_REVIEW' || r.status === 'UNVERIFIED' || r.status === 'CORROBORATION_REQUESTED')
      && r.areaId === segment.areaId,
  ).length

  if (matchingReports.length > 0) {
    let impact = 0
    for (const report of matchingReports) {
      const baseSeverity = SEVERITY_BY_CATEGORY[report.category] ?? 55
      const ageDays = Math.max(0, (nowMs - (report.createdAt || nowMs)) / 86_400_000)
      const timeDecay = Math.exp(-ageDays / 14)
      const corrBoost = Math.min(1.5, 1 + 0.15 * Math.max(0, (report.corroborations || 1) - 1))
      const statusWeight = report.status === 'OFFICIAL_DOCUMENTED' ? 1.15 : 1.0
      impact += baseSeverity * timeDecay * corrBoost * statusWeight
    }
    const communityScore = Math.round(clamp(25, 95, impact / matchingReports.length))
    factors.communityReports = {
      status: 'AVAILABLE',
      score: communityScore,
      weight: weights.communityReports,
      detail: `${matchingReports.length} active moderated observation(s) in this area (${unverifiedNearbyCount} unverified awaiting review).`,
    }
    weightedSum += communityScore * weights.communityReports
    availableWeight += weights.communityReports
    indicators.push(`${matchingReports.length} active moderated community concern(s) reported nearby.`)
  } else {
    factors.communityReports = {
      status: 'NO_ACTIVE_REPORTS',
      score: null,
      weight: weights.communityReports,
      detail: `No active moderated reports in this area (${unverifiedNearbyCount} awaiting review). Absence of reports does not prove safety.`,
    }
  }

  // E. Public safety infrastructure & emergency access (real OSM police, hospitals, clinics)
  const policeScore = m.nearestPoliceM === null ? 78 : clamp(5, 95, (m.nearestPoliceM / 2500) * 100)
  const medScore = m.nearestMedicalM === null ? 72 : clamp(5, 95, (m.nearestMedicalM / 2000) * 100)
  const densityBonus = Math.min(30, (m.emergencyFacilitiesWithin1200m || 0) * 4)
  const emergencyScore = Math.round(clamp(8, 95, 0.55 * policeScore + 0.45 * medScore - densityBonus))
  factors.emergencyAccess = {
    status: 'AVAILABLE',
    score: emergencyScore,
    weight: weights.emergencyAccess,
    detail: `Nearest mapped police ${m.nearestPoliceM ?? 'N/A'} m · medical ${m.nearestMedicalM ?? 'N/A'} m · ${m.emergencyFacilitiesWithin1200m} facilities within 1.2 km.`,
  }
  weightedSum += emergencyScore * weights.emergencyAccess
  availableWeight += weights.emergencyAccess
  if (emergencyScore <= 32) {
    indicators.push(`Close to mapped emergency services (police within ${m.nearestPoliceM} m, ${m.emergencyFacilitiesWithin1200m} facilities nearby).`)
  } else if (emergencyScore >= 65) {
    indicators.push(`Longer distance to nearest mapped police (${m.nearestPoliceM ?? 'unknown'} m) or medical facility.`)
  }

  // F. Contextual indicators (time-aware mapped POI activity, transit stops, cameras)
  const activity = timeBucket === 'NIGHT'
    ? m.avgNightActivity
    : timeBucket === 'DAY'
      ? m.avgDayActivity
      : (m.avgDayActivity + m.avgNightActivity) / 2
  const openPois = timeBucket === 'NIGHT' ? m.nightOpenPois : timeBucket === 'DAY' ? m.dayOpenPois : m.mappedPois
  const activityStrength = clamp(0, 1, 1 - Math.exp(-activity / 1.8))
  const supportBoost = clamp(0, 0.35, (m.transitSegments * 0.04) + (m.mappedCameras * 0.08) + (m.lateHelpSegments * 0.05))
  const contextScore = Math.round(clamp(10, 92, 100 * (1 - clamp(0, 0.9, 0.72 * activityStrength + supportBoost))))
  factors.contextualFactors = {
    status: 'AVAILABLE',
    score: contextScore,
    weight: weights.contextualFactors,
    detail: `${timeBucket === 'NIGHT' ? 'Nighttime' : timeBucket === 'DAY' ? 'Daytime' : 'All-day'} estimated open places: ${openPois} · ${m.transitSegments} transit segments · ${m.mappedCameras} mapped cameras.`,
  }
  weightedSum += contextScore * weights.contextualFactors
  availableWeight += weights.contextualFactors
  if (contextScore >= 65) {
    indicators.push(`Low mapped ${timeBucket === 'NIGHT' ? 'nighttime' : 'ambient'} place activity and fewer nearby transit nodes.`)
  } else if (contextScore <= 35) {
    indicators.push(`Active commercial/transit corridor with ${openPois} mapped ${timeBucket === 'NIGHT' ? 'late-evening' : 'open'} places.`)
  }

  // Confidence calculation based on evidence coverage & OSM richness
  const weightCoverage = availableWeight / totalWeight
  const segmentRichness = clamp(0, 1, m.streetSegments / 35)
  const confidenceScore = Math.round(clamp(10, 95, 100 * (0.65 * weightCoverage + 0.35 * segmentRichness)))
  const confidenceLabel = confidenceScore >= 75
    ? 'HIGH'
    : confidenceScore >= 50
      ? 'MODERATE'
      : confidenceScore >= 30
        ? 'LOW'
        : 'INSUFFICIENT'

  // Require at least 30% available evidence weight & minimum OSM street segments to emit a band score
  const hasEnoughEvidence = availableWeight >= totalWeight * 0.30 && m.streetSegments >= 8
  const indicatorScore = hasEnoughEvidence ? Math.round(weightedSum / availableWeight) : null
  const band = indicatorScore === null
    ? { label: 'Insufficient data', color: '#6B7280', tier: 'INSUFFICIENT' }
    : (ASSESSMENT_BANDS.find(b => indicatorScore <= b.max) || ASSESSMENT_BANDS[ASSESSMENT_BANDS.length - 1])

  if (!hasEnoughEvidence) {
    indicators.unshift('Insufficient mapped data in this sector to compute a reliable safety indicator score.')
  }

  return {
    segmentId: segment.id,
    areaId: segment.areaId,
    name: segment.name,
    timeBucket,
    indicatorScore,
    assessmentLabel: band.label,
    tier: band.tier,
    color: band.color,
    confidenceScore,
    confidenceLabel,
    availableWeightPct: Math.round(weightCoverage * 100),
    factors,
    contributingIndicators: indicators,
    unverifiedNearbyCount,
    activeModeratedCount: matchingReports.length,
    weightsUsed: weights,
    disclaimer: 'Indicative assessment from incomplete public/OSM data and moderated observations. Never guarantees safety or predicts crime.',
  }
}

/**
 * Assess a polyline route against assessed spatial segments & emergency facilities.
 */
export function assessRoutePath(points, assessedSegments, facilities = []) {
  if (!Array.isArray(points) || points.length === 0) {
    return {
      segmentCount: 0,
      avgConcernScore: null,
      maxConcernScore: null,
      elevatedSegments: 0,
      confidenceScore: 0,
      confidenceLabel: 'INSUFFICIENT',
      nearbyPoliceCount: 0,
      nearbyEmergencyCount: 0,
      nearestPoliceM: null,
      matchedAreas: [],
    }
  }

  const matched = new Map()
  // Sample points along route every ~150m or vertex
  for (const pt of points) {
    for (const seg of assessedSegments) {
      const [[s, w], [n, e]] = seg.bounds
      if (pt.lat >= s && pt.lat <= n && pt.lon >= w && pt.lon <= e) {
        matched.set(seg.id, seg)
      }
    }
  }

  const segList = [...matched.values()]
  const scored = segList.filter(s => s.assessment.indicatorScore !== null)
  const avgConcernScore = scored.length
    ? Math.round(scored.reduce((sum, s) => sum + s.assessment.indicatorScore, 0) / scored.length)
    : null
  const maxConcernScore = scored.length
    ? Math.max(...scored.map(s => s.assessment.indicatorScore))
    : null
  const elevatedSegments = scored.filter(s => s.assessment.indicatorScore >= 53).length
  const avgConfidence = segList.length
    ? Math.round(segList.reduce((sum, s) => sum + s.assessment.confidenceScore, 0) / segList.length)
    : 0

  let nearestPoliceM = null
  const nearbyPolice = new Set()
  const nearbyEmergency = new Set()
  // Subsample route vertices for fast POI proximity scan
  const step = Math.max(1, Math.floor(points.length / 45))
  for (let i = 0; i < points.length; i += step) {
    const pt = points[i]
    for (const fac of facilities) {
      const d = haversineMetres(pt.lat, pt.lon, fac.lat, fac.lon)
      if (fac.kind === 'police') {
        if (nearestPoliceM === null || d < nearestPoliceM) nearestPoliceM = Math.round(d)
        if (d <= 800) nearbyPolice.add(fac.id)
      }
      if (d <= 600 && (fac.kind === 'police' || fac.kind === 'hospital' || fac.kind === 'clinic')) {
        nearbyEmergency.add(fac.id)
      }
    }
  }

  return {
    segmentCount: segList.length,
    avgConcernScore,
    maxConcernScore,
    elevatedSegments,
    confidenceScore: avgConfidence,
    confidenceLabel: avgConfidence >= 75 ? 'HIGH' : avgConfidence >= 50 ? 'MODERATE' : avgConfidence >= 30 ? 'LOW' : 'INSUFFICIENT',
    nearbyPoliceCount: nearbyPolice.size,
    nearbyEmergencyCount: nearbyEmergency.size,
    nearestPoliceM,
    matchedAreas: [...new Set(segList.map(s => s.name))].slice(0, 5),
  }
}
