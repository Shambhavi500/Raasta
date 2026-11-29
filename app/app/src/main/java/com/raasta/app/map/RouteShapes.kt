package com.raasta.app.map

import android.content.Context
import com.raasta.app.planner.Leg
import com.raasta.app.planner.Mode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.HttpURLConnection
import java.net.URL

enum class GeometryClassification {
    SOURCE_PROVIDED,
    NETWORK_RECONSTRUCTED,
    APPROXIMATE,
    SCHEMATIC,
    UNAVAILABLE,
}

data class BundledSegment(
    val points: List<LatLon>,
    val classification: GeometryClassification,
    val sourceId: String,
)

/**
 * Offline-bundled route geometry built from OSM railway tracks, PMPML GTFS stop sequences, and
 * OpenStreetMap pedestrian/road networks. Shared with the web application via assets/route_geometry.json.
 */
class BundledGeometry(private val segments: Map<String, BundledSegment>) {
    fun segment(leg: Leg): BundledSegment? {
        val key = "${leg.mode.name}|${leg.route.orEmpty()}|${leg.from}|${leg.to}"
        return segments[key]
    }

    companion object {
        fun load(context: Context): BundledGeometry = runCatching {
            val raw = context.assets.open("route_geometry.json").bufferedReader().use { it.readText() }
            val root = Json.parseToJsonElement(raw).jsonObject
            val segObj = root["segments"]?.jsonObject ?: return BundledGeometry(emptyMap())
            val parsed = buildMap {
                for ((key, value) in segObj) {
                    val obj = value.jsonObject
                    val pts = obj["points"]?.jsonArray?.mapNotNull { pt ->
                        val arr = pt.jsonArray
                        if (arr.size >= 2) LatLon(arr[0].jsonPrimitive.double, arr[1].jsonPrimitive.double) else null
                    }.orEmpty()
                    if (pts.size < 2) continue
                    val clsName = obj["classification"]?.jsonPrimitive?.content ?: "SCHEMATIC"
                    val cls = runCatching { GeometryClassification.valueOf(clsName) }
                        .getOrDefault(GeometryClassification.SCHEMATIC)
                    val src = obj["sourceId"]?.jsonPrimitive?.content.orEmpty()
                    put(key, BundledSegment(pts, cls, src))
                }
            }
            BundledGeometry(parsed)
        }.getOrElse { BundledGeometry(emptyMap()) }
    }
}

/**
 * Road, bus, and track shapes for legs. Prefers offline-bundled geometry in assets/route_geometry.json,
 * falling back to OSRM or straight-line schematic shapes when unavailable.
 */
class RouteShapes(
    private val places: PlaceIndex,
    private val bundled: BundledGeometry = BundledGeometry(emptyMap()),
) {
    private val cache = mutableMapOf<String, List<LatLon>>()
    private val lock = Mutex()

    fun bundledShape(leg: Leg): List<LatLon>? = bundled.segment(leg)?.points

    suspend fun shape(leg: Leg): List<LatLon> {
        bundled.segment(leg)?.let { return it.points }
        val fallback = places.fallbackPath(leg)
        // Metro runs on its own track; if bundled OSM track is missing, station-to-station line is the honest shape.
        if (leg.mode == Mode.METRO || fallback.size < 2) return fallback
        val profile = if (leg.mode == Mode.WALK) "foot" else "car"
        val from = fallback.first()
        val to = fallback.last()
        if (distanceM(from, to) < 30) return fallback
        val key = "$profile:${from.lat},${from.lon};${to.lat},${to.lon}"
        lock.withLock { cache[key] }?.let { return it }
        val fetched = runCatching { fetch(profile, from, to) }.getOrNull()
        if (fetched.isNullOrEmpty()) return fallback
        lock.withLock { cache[key] = fetched }
        return fetched
    }

    private suspend fun fetch(profile: String, from: LatLon, to: LatLon): List<LatLon> = withContext(Dispatchers.IO) {
        val url = URL(
            "https://routing.openstreetmap.de/routed-$profile/route/v1/driving/" +
                "${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson",
        )
        val connection = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 8_000
            readTimeout = 8_000
            setRequestProperty("User-Agent", USER_AGENT)
        }
        try {
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val coordinates = Json.parseToJsonElement(body).jsonObject["routes"]!!.jsonArray[0]
                .jsonObject["geometry"]!!.jsonObject["coordinates"]!!.jsonArray
            // GeoJSON order is [lon, lat]. Pin the ends to the exact places.
            listOf(from) + coordinates.map {
                val pair = it.jsonArray
                LatLon(pair[1].jsonPrimitive.double, pair[0].jsonPrimitive.double)
            } + to
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val USER_AGENT = "Raasta-demo/1.0 (Android)"
    }
}
