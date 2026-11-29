import { distanceM, locatePlace } from './geo'
import { corridor, journeyWithLegs } from './model'
import type { Journey, LatLon, Leg } from './model'
import { autoFare, minuteOfDay } from './planner'
import { route } from './street-graph'
import type { Street, StreetGraph, StreetPath, TravelMode } from './street-graph'
import type { ActivityHeatSpot, CustomPathResult, Exposure, JourneyRoutes, NearbyPlace } from './street-types'

type ExposureTotals = Omit<Exposure, 'score'>
interface StreetRoute { points: LatLon[]; lengthM: number; exposure: ExposureTotals }
interface RoutePair { shortest: StreetRoute; safest: StreetRoute }

const roadActivity = [0.55, 0.5, 0.4, 0.3, 0.2, 0.15, 0.15, 0.08, 0.3, 0.1]
const isNight = (hour: number) => hour >= 20 || hour < 6
const quiet = (street: Street, hour: number) =>
  street.roadClass > 2 && street.openByHour[hour] === 0 && street.cameras === 0 && street.transit === 0

function timeOfDayFactor(hour: number): number {
  if (hour < 5) return 0.25
  if (hour < 7) return 0.5
  if (hour < 10) return 0.9
  if (hour < 20) return 1
  return hour < 22 ? 0.8 : 0.5
}

function streetActivity(street: Street, hour: number): number {
  return Math.min(1, roadActivity[street.roadClass] * timeOfDayFactor(hour) + 0.7 * (1 - Math.exp(-street.openByHour[hour] / 4)))
}

function oversight(street: Street): number {
  const weighted = street.lateHelp + 0.5 * street.allDay + 0.6 * street.cameras + 0.2 * street.transit
  return 1 - Math.exp(-weighted / 1.5)
}

// The bundled crime-zone layer is synthetic and is omitted from route analysis.
function streetRisk(crowd: number, supervision: number, hour: number): number {
  return (1 - crowd) * (1 - 0.35 * supervision * (isNight(hour) ? 1 : 0.4))
}

function totals(): ExposureTotals {
  return { lengthM: 0, riskM: 0, busyM: 0, darkM: 0, longestGapM: 0, openPlaces: 0, helpPoints: 0, cameras: 0 }
}

function score({ lengthM, riskM }: ExposureTotals): number {
  return lengthM <= 0 ? 100 : Math.max(0, Math.min(100, Math.round(100 * (1 - riskM / lengthM))))
}

function accumulate(total: ExposureTotals, add: ExposureTotals, referenceLength = add.lengthM) {
  const ratio = add.lengthM > 0 ? referenceLength / add.lengthM : 1
  total.lengthM += add.lengthM * ratio
  total.riskM += add.riskM * ratio
  total.busyM += add.busyM * ratio
  total.darkM += add.darkM * ratio
  total.longestGapM = Math.max(total.longestGapM, add.longestGapM)
  total.openPlaces += add.openPlaces
  total.helpPoints += add.helpPoints
  total.cameras += add.cameras
}

function buildStreetRoute(
  graph: StreetGraph, path: StreetPath, from: LatLon, to: LatLon, hour: number, mode: TravelMode,
): StreetRoute {
  const points = [from, graph.nodes[path.nodes[0]]]
  const exposure = totals()
  let run = 0
  function finishGap() {
    if (run >= 150) exposure.darkM += run
    exposure.longestGapM = Math.max(exposure.longestGapM, run)
    run = 0
  }
  for (const [i, edge] of path.streets.entries()) {
    const street = graph.streets[edge]
    const fromNode = path.nodes[i]
    const via = fromNode === street.a ? street.via : [...street.via].reverse()
    points.push(...via, graph.nodes[path.nodes[i + 1]])
    const length = street.lengthM
    const crowd = streetActivity(street, hour)
    exposure.lengthM += length
    exposure.riskM += length * streetRisk(crowd, oversight(street), hour)
    if (crowd >= 0.5) exposure.busyM += length
    exposure.openPlaces += street.openByHour[hour]
    exposure.helpPoints += street.lateHelp
    exposure.cameras += street.cameras
    if (quiet(street, hour)) run += length
    else finishGap()
  }
  finishGap()
  exposure.riskM += exposure.darkM * (mode === 'WALK' ? 0.5 : 0.25)
  points.push(to)
  const connectors = distanceM(from, points[1]) + distanceM(points[points.length - 2], to)
  return { points, lengthM: exposure.lengthM + connectors, exposure }
}

function retime(legs: Leg[], pairs: (RoutePair | null)[], useDetour: boolean[]): Leg[] | null {
  let shift = 0
  const result: Leg[] = []
  for (const [i, leg] of legs.entries()) {
    const pair = pairs[i]
    const startMin = leg.startMin + shift
    let { distanceM, moveMin, fare, waitMin } = leg
    if (useDetour[i] && pair) {
      const ratio = pair.safest.lengthM / pair.shortest.lengthM
      distanceM = Math.round((distanceM ?? Math.round(pair.shortest.lengthM)) * ratio)
      moveMin = Math.max(moveMin, Math.round(moveMin * ratio))
      if (leg.mode === 'AUTO') fare = autoFare(corridor.fares.autoFare, distanceM / 1000, startMin + waitMin)
    }
    if (shift && leg.mode === 'BUS' && leg.timeBasis === 'TIMETABLE') {
      waitMin -= shift
      if (waitMin < 0) return null
    }
    const endMin = startMin + moveMin + waitMin
    result.push({ ...leg, distanceM, moveMin, fare, waitMin, startMin, endMin })
    shift = endMin - leg.endMin
  }
  return result
}

function pushDedupPoint(target: LatLon[], pt: LatLon) {
  const prev = target.at(-1)
  if (prev && Math.abs(prev.lat - pt.lat) < 1e-6 && Math.abs(prev.lon - pt.lon) < 1e-6) return
  target.push({ lat: pt.lat, lon: pt.lon })
}

function polylineLengthM(points: LatLon[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += distanceM(points[i - 1], points[i])
  }
  return total
}

function buildConnectedStreetSegment(
  graph: StreetGraph,
  path: StreetPath,
  from: LatLon,
  to: LatLon,
  includeFromCurb: boolean,
  includeToCurb: boolean,
  hour: number,
  mode: TravelMode,
): StreetRoute {
  const points: LatLon[] = []
  if (includeFromCurb && distanceM(from, graph.nodes[path.nodes[0]]) > 8) {
    pushDedupPoint(points, from)
  }
  pushDedupPoint(points, graph.nodes[path.nodes[0]])
  const exposure = totals()
  let run = 0
  function finishGap() {
    if (run >= 150) exposure.darkM += run
    exposure.longestGapM = Math.max(exposure.longestGapM, run)
    run = 0
  }
  for (const [i, edge] of path.streets.entries()) {
    const street = graph.streets[edge]
    const fromNode = path.nodes[i]
    const via = fromNode === street.a ? street.via : [...street.via].reverse()
    for (const pt of via) pushDedupPoint(points, pt)
    pushDedupPoint(points, graph.nodes[path.nodes[i + 1]])
    const length = street.lengthM
    const crowd = streetActivity(street, hour)
    exposure.lengthM += length
    exposure.riskM += length * streetRisk(crowd, oversight(street), hour)
    if (crowd >= 0.5) exposure.busyM += length
    exposure.openPlaces += street.openByHour[hour]
    exposure.helpPoints += street.lateHelp
    exposure.cameras += street.cameras
    if (quiet(street, hour)) run += length
    else finishGap()
  }
  finishGap()
  exposure.riskM += exposure.darkM * (mode === 'WALK' ? 0.5 : 0.25)
  if (includeToCurb && distanceM(graph.nodes[path.nodes[path.nodes.length - 1]], to) > 8) {
    pushDedupPoint(points, to)
  }
  return { points, lengthM: polylineLengthM(points), exposure }
}

export class StreetRouting {
  private readonly cache = new Map<string, RoutePair | null>()
  private readonly activityByHour = new Map<number, ActivityHeatSpot[]>()

  constructor(private readonly graph: StreetGraph) {}

  private routesFor(leg: Leg, compare: boolean): RoutePair | null {
    if (leg.mode !== 'WALK' && leg.mode !== 'AUTO') return null
    const graph = this.graph
    const mode = leg.mode === 'WALK' ? 'WALK' : 'DRIVE'
    const from = locatePlace(leg.from)
    const to = locatePlace(leg.to)
    if (!from || !to || distanceM(from, to) < 60) return null
    const hour = Math.floor(minuteOfDay(leg.startMin + leg.waitMin) / 60)
    const key = JSON.stringify([leg.from, leg.to, mode, hour, compare])
    const cached = this.cache.get(key)
    if (cached !== undefined) return cached
    const a = graph.nearestNode(from, mode)
    const b = graph.nearestNode(to, mode)
    if (a === undefined || b === undefined || a === b) return null
    const shortestPath = route(graph, a, b, mode, street => street.lengthM)
    if (!shortestPath) return null
    const shortest = buildStreetRoute(graph, shortestPath, from, to, hour, mode)
    let safest = shortest
    if (compare) {
      const nighttime = isNight(hour)
      for (const strength of [1, 0.5, 0.25]) {
        const preferredPath = route(graph, a, b, mode, street => {
          const empty = (nighttime ? 2.5 : 1.5) * streetRisk(streetActivity(street, hour), oversight(street), hour)
          const dark = quiet(street, hour) ? (nighttime ? 1.5 : 0.5) : 0
          return street.lengthM * (1 + strength * (empty + dark))
        })
        if (!preferredPath) break
        const preferred = buildStreetRoute(graph, preferredPath, from, to, hour, mode)
        if (preferred.lengthM <= shortest.lengthM * 1.4 + 150) {
          if (score(preferred.exposure) >= score(shortest.exposure) + 2) safest = preferred
          break
        }
      }
    }
    const pair = { shortest, safest }
    if (this.cache.size >= 120) this.cache.delete(this.cache.keys().next().value!)
    this.cache.set(key, pair)
    return pair
  }

  analyse(journey: Journey, compare: boolean): JourneyRoutes | null {
    const pairs = journey.legs.map(leg => this.routesFor(leg, compare))
    if (pairs.every(pair => !pair)) return null
    const bus = journey.legs.findIndex(leg => leg.mode === 'BUS')
    let applied = pairs.map(pair => pair !== null && pair.shortest !== pair.safest)
    let safeLegs = retime(journey.legs, pairs, applied)
    if (!safeLegs) {
      applied = applied.map((use, i) => use && i > bus)
      safeLegs = retime(journey.legs, pairs, applied)
    }
    if (!safeLegs) return null
    const changedLegs = applied.filter(Boolean).length
    const shortest = totals()
    const safest = totals()
    for (const [i, pair] of pairs.entries()) {
      if (!pair) continue
      accumulate(shortest, pair.shortest.exposure)
      accumulate(safest, (applied[i] ? pair.safest : pair.shortest).exposure, pair.shortest.exposure.lengthM)
    }
    return {
      shortest: journey,
      safest: changedLegs ? journeyWithLegs(journey, safeLegs) : journey,
      shortestExposure: { ...shortest, score: score(shortest) },
      safestExposure: { ...safest, score: score(safest) },
      shortestShapes: pairs.map(pair => pair?.shortest.points ?? null),
      safestShapes: pairs.map((pair, i) => pair ? (applied[i] ? pair.safest : pair.shortest).points : null),
      changedLegs,
    }
  }

  nearby(at: LatLon, minute: number): NearbyPlace[] {
    const hour = Math.floor(minuteOfDay(minute) / 60)
    const help = new Set(['PHARMACY', 'HOSPITAL', 'FUEL', 'POLICE'])
    return this.graph.places
      .filter(place => (place.hourMask & (1 << hour)) !== 0 && place.kind !== 'ATM' && place.kind !== 'TRANSIT')
      .map(place => ({ kind: place.kind, at: place.at, distanceM: distanceM(at, place.at) }))
      .sort((a, b) => {
        const aHelp = a.distanceM <= 800 && help.has(a.kind)
        const bHelp = b.distanceM <= 800 && help.has(b.kind)
        return Number(bHelp) - Number(aHelp) || a.distanceM - b.distanceM
      })
      .slice(0, 5)
      .map(place => ({ ...place, distanceM: Math.round(place.distanceM) }))
  }

  activity(minute: number): ActivityHeatSpot[] {
    const hour = Math.floor(minuteOfDay(minute) / 60)
    const cached = this.activityByHour.get(hour)
    if (cached) return cached
    const cellMetres = 250
    const latitude = this.graph.nodes[0]?.lat ?? 18.5
    const latStep = cellMetres / 111_320
    const lonStep = latStep / Math.cos(latitude * Math.PI / 180)
    const cells = new Map<string, { latSum: number; lonSum: number; count: number }>()
    for (const { at, hourMask } of this.graph.places) {
      if ((hourMask & (1 << hour)) === 0) continue
      const key = [Math.floor(at.lat / latStep), Math.floor(at.lon / lonStep)].join(',')
      const cell = cells.get(key) ?? { latSum: 0, lonSum: 0, count: 0 }
      cell.latSum += at.lat
      cell.lonSum += at.lon
      cell.count++
      cells.set(key, cell)
    }
    const spots = [...cells.values()].map(({ latSum, lonSum, count }) => ({
      at: { lat: latSum / count, lon: lonSum / count },
      radiusM: 230,
      intensity: 0.12 + 0.5 * (1 - Math.exp(-count / 6)),
      openPlaces: count,
    }))
    this.activityByHour.set(hour, spots)
    return spots
  }

  snapCustomPath(
    waypoints: LatLon[],
    minute: number,
    mode: TravelMode = 'WALK',
    anchorLastToPoint = true,
  ): CustomPathResult {
    const hour = Math.floor(minuteOfDay(minute) / 60)
    const segments: CustomPathResult['segments'] = []
    const allPoints: LatLon[] = []
    const snappedWaypoints: LatLon[] = waypoints.length ? [{ ...waypoints[0] }] : []
    let totalDistanceM = 0
    let snappedSegmentCount = 0
    const agg = totals()
    let prevNode: number | undefined
    let prevAnchor: LatLon | undefined = waypoints[0]

    for (let i = 0; i < waypoints.length - 1; i++) {
      const rawFrom = prevAnchor ?? waypoints[i]
      const rawTo = waypoints[i + 1]
      const fromCandidates = prevNode !== undefined
        ? [prevNode]
        : this.graph.nearestNodes(rawFrom, mode, 600, 4)
      const toCandidates = this.graph.nearestNodes(rawTo, mode, 600, 4)

      let segPoints: LatLon[] = [rawFrom, rawTo]
      let segLength = distanceM(rawFrom, rawTo)
      let snapped = false
      let matchedA: number | undefined
      let matchedB: number | undefined
      let matchedPath: StreetPath | null = null

      for (const a of fromCandidates) {
        for (const b of toCandidates) {
          if (a === b) {
            matchedA = a
            matchedB = b
            snapped = true
            break
          }
          const streetPath = route(this.graph, a, b, mode, street => street.lengthM)
          if (streetPath) {
            matchedA = a
            matchedB = b
            matchedPath = streetPath
            snapped = true
            break
          }
        }
        if (snapped) break
      }

      const isFirst = i === 0
      const isLast = anchorLastToPoint && i === waypoints.length - 2
      if (snapped && matchedA !== undefined && matchedB !== undefined) {
        if (matchedPath) {
          const built = buildConnectedStreetSegment(
            this.graph,
            matchedPath,
            rawFrom,
            rawTo,
            isFirst,
            isLast,
            hour,
            mode,
          )
          segPoints = built.points
          segLength = built.lengthM
          accumulate(agg, built.exposure)
        } else {
          const nodePt = this.graph.nodes[matchedB]
          segPoints = []
          if (isFirst) pushDedupPoint(segPoints, rawFrom)
          pushDedupPoint(segPoints, nodePt)
          if (isLast) pushDedupPoint(segPoints, rawTo)
          if (segPoints.length < 2) segPoints = [rawFrom, nodePt]
          segLength = polylineLengthM(segPoints)
        }
        const snappedEnd = isLast ? rawTo : this.graph.nodes[matchedB]
        prevNode = matchedB
        prevAnchor = snappedEnd
        snappedWaypoints.push({ ...snappedEnd })
      } else {
        prevNode = undefined
        prevAnchor = rawTo
        snappedWaypoints.push({ ...rawTo })
      }

      if (snapped) snappedSegmentCount++
      totalDistanceM += segLength
      segments.push({
        from: rawFrom,
        to: rawTo,
        points: segPoints,
        lengthM: Math.round(segLength),
        snapped,
      })
      for (const pt of segPoints) {
        pushDedupPoint(allPoints, pt)
      }
    }

    const totalSegmentCount = segments.length
    return {
      points: allPoints,
      snappedWaypoints,
      segments,
      totalDistanceM: Math.round(totalDistanceM),
      isRoadNetworkValidated: totalSegmentCount > 0 && snappedSegmentCount === totalSegmentCount,
      snappedSegmentCount,
      totalSegmentCount,
      streetIndicators: {
        openPlaces: agg.openPlaces,
        helpPoints: agg.helpPoints,
        cameras: agg.cameras,
        darkM: Math.round(agg.darkM),
        longestGapM: Math.round(agg.longestGapM),
      },
    }
  }
}
