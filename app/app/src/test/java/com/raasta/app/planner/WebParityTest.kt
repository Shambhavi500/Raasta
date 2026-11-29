package com.raasta.app.planner

import com.raasta.app.map.PlaceIndex
import com.raasta.app.safety.CrimeLayer
import com.raasta.app.safety.JourneySafety
import com.raasta.app.safety.SafeRouter
import com.raasta.app.safety.SafetyModel
import com.raasta.app.safety.StreetGraph
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** Emits reference results from Android's production planner for the browser parity suite. */
class WebParityTest {
    private val assets = File("src/main/assets")
    private val corridor = Corridor.parse(assets.resolve("corridor.json").readText())
    private val planner = JourneyPlanner(corridor)

    @Test
    fun sharedReferenceMatchesKotlin() {
        val fixture = File("../../docs/web/algorithm-parity.tsv")
        val actual = buildList {
            add("# Kotlin reference. Query columns: operation, point, destination, minute, goals, modifier, expected.")
            for (origin in corridor.origins) {
                for (destination in corridor.destinations) {
                    add(planRow(origin.id, destination.id, 540, setOf(Goal.TIME)))
                    add(planRow(origin.id, destination.id, 1275, setOf(Goal.TIME, Goal.ACCESSIBILITY), "walk"))
                    add(planRow(origin.id, destination.id, 1410, emptySet()))
                }
            }
            add(planRow("wtc", "vanaj", 540, emptySet()))
            add(planRow("wtc", "vanaj", 540, setOf(Goal.COST)))
            add(planRow("wtc", "vanaj", 540, setOf(Goal.COST), "report"))
            add(planRow("wtc", "vanaj", 540, setOf(Goal.CONVENIENCE)))
            add(planRow("wtc", "vanaj", 1439, setOf(Goal.COST)))
            add(planRow("wtc", "vanaj", 1510, setOf(Goal.COST)))
            add(stopRow(560, setOf(Goal.COST)))
            add(stopRow(561, setOf(Goal.COST)))
            add(stopRow(1310, emptySet()))
            for (destination in corridor.destinations) {
                val goals = setOf(Goal.TIME, Goal.COST)
                for (unavailable in listOf(false, true)) {
                    val result = planner.recoverAtTransfer(destination.id, 1260, unavailable, TravelPreferences(goals))
                    add(row("transfer", "-", destination.id, 1260, goals, unavailable.toString(), snapshot(result)))
                }
            }
            val graph = assets.resolve("street_graph.bin").inputStream().use(StreetGraph::read)
            val crime = CrimeLayer.parse(assets.resolve("crime_zones.json").readText())
            val model = SafetyModel(graph, crime)
            val street = JourneySafety(SafeRouter(model), PlaceIndex(corridor), corridor.fares.autoFare)
            for (minute in listOf(540, 1275)) {
                val goals = setOf(Goal.COST)
                val result = planner.plan("wtc", "vanaj", minute, TravelPreferences(goals))
                val analysed = result.ranked.map { option ->
                    val routes = street.compare(option.journey)
                    val exposure = routes?.safestExposure
                    val shortest = routes?.shortestExposure
                    fields(
                        option.journey.kind, option.journey.busRoute, routes?.changedLegs,
                        shortest?.score, exposure?.score, exposure?.longestGapM?.toInt(), exposure?.openPlaces,
                        routes?.safest?.totalMin, routes?.safest?.fare, routes?.safest?.walkM,
                        routes?.safest?.legs?.map { routes.shapes[it]?.size ?: 0 }?.joinToString(":"),
                    )
                }
                add(row("street", "wtc", "vanaj", minute, goals, "-", analysed.joinToString(";")))
                val cells = model.activity(minute / 60)
                val sample = cells.take(3).joinToString(";") { fields(it.center.lat, it.center.lon, it.openPlaces) }
                val check = fields(cells.size, cells.sumOf { it.openPlaces }, cells.maxOf { it.openPlaces })
                add(row("activity", "-", "-", minute, emptySet(), "-", "$check|$sample"))
            }
        }.joinToString(separator = "\n", postfix = "\n")
        if (System.getenv("RAASTA_REGENERATE_PARITY") == "1") fixture.writeText(actual)
        assertEquals(fixture.readText().replace("\r\n", "\n"), actual)
    }

    private fun planRow(from: String, to: String, minute: Int, goals: Set<Goal>, modifier: String = "-"): String {
        val evidence = if (modifier == "report") {
            listOf(Evidence(Condition.BUS_LATE_OR_MISSING, "Kharadi Gaon", "235"))
        } else {
            emptyList()
        }
        val result = planner.plan(from, to, minute, TravelPreferences(goals, avoidLongWalks = modifier == "walk"), evidence)
        return row("plan", from, to, minute, goals, modifier, snapshot(result, evidence))
    }

    private fun stopRow(minute: Int, goals: Set<Goal>): String {
        val result = planner.recover("kharadi_gaon", "vanaj", minute, "235", TravelPreferences(goals))
        return row("stop", "kharadi_gaon", "vanaj", minute, goals, "235", snapshot(result))
    }

    private fun row(operation: String, from: String, to: String, minute: Int, goals: Set<Goal>, modifier: String, result: String) =
        listOf(operation, from, to, minute, goals.joinToString(","), modifier, result).joinToString("\t")

    private fun snapshot(result: PlanResult, evidence: List<Evidence> = emptyList()): String {
        val best = result.ranked.firstOrNull()?.journey
        val ranked = result.ranked.mapIndexed { index, option ->
            val journey = option.journey
            val reference = if (index == 0) result.ranked.getOrNull(1)?.journey else best
            val tradeoffs = Compare.tradeoffs(journey, reference, evidence)
            fields(
                journey.kind, journey.busRoute, journey.totalMin, journey.fare, journey.waitMin, journey.walkM,
                journey.transfers, journey.confidence, option.score, journey.retriesFailedRoute,
                option.highlights.joinToString(":"),
                journey.legs.joinToString("/") { leg ->
                    fields(leg.mode, leg.startMin, leg.waitMin, leg.moveMin, leg.distanceM, leg.fare, leg.timeBasis, leg.fareBasis)
                        .replace(",", ":")
                },
                tradeoffs.pros.size, tradeoffs.cons.size,
            )
        }.joinToString(";")
        val unavailable = result.unavailable.joinToString(";") { fields(it.kind, it.busRoute, it.metroOpensAt, it.metroClosesBy) }
        val waiting = result.versusWaiting()?.let { fields(it.failedRoute, it.minutesSooner, it.extraFare) }.orEmpty()
        return listOf(ranked, unavailable, waiting).joinToString("|")
    }

    private fun fields(vararg values: Any?) = values.joinToString(",") { it?.toString() ?: "-" }
}
