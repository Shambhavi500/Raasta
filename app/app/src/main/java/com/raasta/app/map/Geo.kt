package com.raasta.app.map

import com.raasta.app.planner.BusAccess
import com.raasta.app.planner.Corridor
import com.raasta.app.planner.Journey
import com.raasta.app.planner.Leg
import com.raasta.app.planner.Mode
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class LatLon(val lat: Double, val lon: Double)

enum class PlaceRole { STATION, DESTINATION }

/** Looks up coordinates for every place name the planner can put on a leg. */
class PlaceIndex(private val corridor: Corridor) {
    private val stations: Map<String, LatLon> =
        corridor.metro.stations.associate { it.name to LatLon(it.lat, it.lon) }

    private val destinations: Map<String, LatLon> =
        corridor.destinations.associate { it.name to LatLon(it.lat, it.lon) }

    private val nonStationOriginsAndStops: Set<String> = buildSet {
        corridor.origins.forEach { add(it.name) }
        corridor.recoveryPoints.forEach { add(it.name) }
    }

    private val byName: Map<String, LatLon> = buildMap {
        putAll(stations)
        val transfer = corridor.station(corridor.metro.transferStation)
        put("${transfer.name} Metro", LatLon(transfer.lat, transfer.lon))
        put("${transfer.name} Metro platform", LatLon(transfer.lat, transfer.lon))
        corridor.origins.forEach { origin ->
            put(origin.name, LatLon(origin.lat, origin.lon))
            origin.accessToMetro.filterIsInstance<BusAccess>().forEach { bus ->
                put(bus.boardStop.name, LatLon(bus.boardStop.lat, bus.boardStop.lon))
                put(bus.alightStop.name, LatLon(bus.alightStop.lat, bus.alightStop.lon))
            }
        }
        corridor.recoveryPoints.forEach { put(it.name, LatLon(it.lat, it.lon)) }
        putAll(destinations)
    }

    fun locate(name: String, role: PlaceRole? = null): LatLon? = when (role) {
        PlaceRole.STATION -> stations[name] ?: byName[name]
        PlaceRole.DESTINATION -> destinations[name] ?: byName[name]
        null -> byName[name]
    }

    /** Straight-line shape of a leg; metro legs follow the stations in between. */
    fun fallbackPath(leg: Leg): List<LatLon> {
        val fromRole = if (leg.mode == Mode.METRO || (leg.mode == Mode.WALK && leg.from in stations && leg.from !in nonStationOriginsAndStops && leg.to in destinations)) {
            PlaceRole.STATION
        } else null
        val toRole = when {
            leg.mode == Mode.METRO -> PlaceRole.STATION
            (leg.mode == Mode.WALK || leg.mode == Mode.AUTO) && leg.to in destinations -> PlaceRole.DESTINATION
            else -> null
        }
        val from = locate(leg.from, fromRole) ?: return emptyList()
        val to = locate(leg.to, toRole) ?: return emptyList()
        if (leg.mode != Mode.METRO) return listOf(from, to)
        val lineStations = corridor.metro.stations
        val a = lineStations.indexOfFirst { it.name == leg.from }
        val b = lineStations.indexOfFirst { it.name == leg.to }
        if (a < 0 || b < 0) return listOf(from, to)
        val range = if (a <= b) a..b else b..a
        val path = lineStations.slice(range).map { LatLon(it.lat, it.lon) }
        return if (a <= b) path else path.reversed()
    }

    fun journeyEnds(journey: Journey): Pair<LatLon?, LatLon?> {
        val last = journey.legs.last()
        val endRole = if (last.mode == Mode.WALK || last.mode == Mode.AUTO) PlaceRole.DESTINATION else null
        return locate(journey.legs.first().from) to locate(last.to, endRole)
    }
}

/** Great-circle distance in metres. */
fun distanceM(a: LatLon, b: LatLon): Double {
    val r = 6_371_000.0
    val dLat = Math.toRadians(b.lat - a.lat)
    val dLon = Math.toRadians(b.lon - a.lon)
    val h = sin(dLat / 2) * sin(dLat / 2) +
        cos(Math.toRadians(a.lat)) * cos(Math.toRadians(b.lat)) * sin(dLon / 2) * sin(dLon / 2)
    return 2 * r * atan2(sqrt(h), sqrt(1 - h))
}

fun distanceLabel(metres: Double): String =
    if (metres < 1000) "${metres.roundToInt()} m" else "%.1f km".format(metres / 1000)

/** The point [fraction] (0..1) of the way along [path], measured by distance. */
fun pointAlong(path: List<LatLon>, fraction: Double): LatLon? {
    if (path.isEmpty()) return null
    if (path.size == 1 || fraction <= 0) return path.first()
    if (fraction >= 1) return path.last()
    val segments = path.zipWithNext { a, b -> distanceM(a, b) }
    var remaining = segments.sum() * fraction
    for ((i, length) in segments.withIndex()) {
        if (remaining <= length && length > 0) {
            val t = remaining / length
            val a = path[i]
            val b = path[i + 1]
            return LatLon(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t)
        }
        remaining -= length
    }
    return path.last()
}
