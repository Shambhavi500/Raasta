# Raasta V3 System Architecture

Raasta V3 spans an Android application (`app/`, Kotlin + Jetpack Compose + OSMDroid) and a responsive web platform (`web/`, React 19 + TypeScript + Vite + Leaflet) sharing one deterministic corridor dataset, street graph, route-geometry bundle, and cross-platform parity fixture (`docs/web/algorithm-parity.tsv`).

## 1. Platform Overview

| Layer | Web (`web/src/`) | Android (`app/app/src/main/java/com/raasta/app/`) | Shared Assets (`app/app/src/main/assets/`) |
|---|---|---|---|
| Entry & routing | `App.tsx` (History API SPA, 4-tab passenger nav + `/insights`) | `MainActivity.kt`, `RaastaApp.kt` | — |
| Multimodal planner | `engine/planner.ts`, `engine/model.ts` | `planner/JourneyPlanner.kt`, `Corridor.kt`, `FareRules.kt` | `corridor.json` |
| Deterministic ranking | `engine/ranking.ts` | `planner/Ranking.kt`, `Tradeoffs.kt` | `docs/web/algorithm-parity.tsv` |
| Disruption recovery | `engine/journey.ts` (`recover`, `stepJourney`, `paidFare`) | `planner/JourneyPlanner.kt`, `ui/TripViewModel.kt` | `corridor.json` |
| Street routing | `engine/street-graph.ts`, `street-routing.ts`, `street-worker.ts` (Web Worker) | `safety/StreetGraph.kt`, `Router.kt`, `SafetyModel.kt`, `NightActivity.kt` | `street_graph.bin` (`RSG2`) |
| Map & geometry | `LeafletMap.tsx`, `mapGeometry.ts`, `engine/route-geometry.ts` | `map/RaastaMap.kt`, `RouteShapes.kt`, `Geo.kt` | `route_geometry.json`, `geometry_sources.json`, `crime_zones.json` |
| Community & Assist | `Community.tsx`, `Assist.tsx`, `Insights.tsx`, `safety-platform/` | Local `ReportStore.kt` (Android parity baseline) | Optional `supabase/migrations/001_saferoute_schema.sql` |
| Localization | `i18n/translations.ts` (`en`, `mr`, `hi`) | `res/values/strings.xml` | — |

## 2. Deterministic Planning, Ranking, and Recovery Engine

### Candidate Generation (`planner.ts`)
- **Corridor scope:** 2 origins (`wtc`, `eon`), 3 destinations (`vanaj`, `anand`, `deccan`), 5 recovery points (`wtc`, `kharadi_gaon`, `wtc_3`, `eon`, `common_zone`), and the Ramwadi transfer hub on the Pune Metro Aqua Line.
- **Itinerary classes:** `BUS_METRO` (PMPML routes `234`, `235`, `METRO SHUTTLE 20`), `AUTO_METRO`, `AUTO_DIRECT`, and `METRO` (during Ramwadi transfer recovery).
- **Service-window & wait checks:** Metro runs between `firstTrain` and `lastTrainLatest` with peak (`headwayPeakMin`) vs. off-peak (`headwayOffPeakMin`) half-headway waits; arrivals at or after `lastTrainEarliest` attach `METRO_LAST_TRAIN_UNCERTAIN` (`+0.5` uncertainty). When a bus departure exceeds the static GTFS snapshot, `TIMETABLE_ENDS` (`+0.4` uncertainty) falls back to `medianHeadwayMin / 2` (or full headway when retrying a failed route).
- **Fare calculation:** PMPML uses 5 km slabs (`<=5: ₹10`, `<=10: ₹20`, `<=15: ₹30`, `<=20: ₹40`); Pune Metro uses official station-to-station fares from Ramwadi; Auto-rickshaw computes `round((30 + max(0, km - 1.5) * 20) * nightMultiplier)` with a 25% surcharge between `00:00` and `05:00`.

### Weighted Scoring (`ranking.ts`)
Normalized vector over `[totalMin / 60, fare / 100, waitMin / 15, walkM / 1000, transfers / 2, uncertainty / 1]`:
- Balanced weights (no goals selected): `[1, 0.6, 0.8, 0.3, 0.3, 0.8]`
- Goal weights: `TIME` `[2, 0.4, 1, 0.3, 0.3, 1]`, `COST` `[0.4, 2, 0.4, 0.2, 0.2, 0.5]`, `CONVENIENCE` `[0.7, 0.4, 1.6, 0.4, 1.6, 1]`, `ACCESSIBILITY` `[0.6, 0.5, 0.6, 2, 1.6, 0.6]`.
- `avoidLongWalks` adds `+1` to the walking weight.
- Eligible moderated evidence (`affects(evidence, journey)`) adds bounded penalties (`+0.1` to `+0.4` per matching report).
- When `safetyAware` is enabled, `applyStreetRanking()` adds `1.5 * (100 - safestExposure.score) / 100`.

### Disruption Recovery (`journey.ts`)
- `recover()` handles four user-reported problems (`BUS_DID_NOT_COME`, `MISSED_CONNECTION`, `SERVICE_UNAVAILABLE`, `RUNNING_LATE`).
- If the passenger is already aboard a moving `BUS` or `AUTO` (`!waiting`), recovery returns `{ type: 'none', reason: 'ON_BOARD' }`.
- Before Ramwadi transfer (`index < metro - 1`), `recoverFromStop()` finds the matching recovery stop (exact name or nearest stop within `800 m`), skips `failedRoute` except at its origin stop, and warns `FAILED_ROUTE_MAY_REPEAT` (`+0.3` uncertainty) on the next departure of that route.
- At Ramwadi (`index === metro && waiting` or `index === metro - 1`), `recoverAtTransfer()` compares waiting for the next Metro against a direct Auto (`distanceM * 1.35` road factor) unless Metro is unavailable.
- `paidFare()` tracks cumulative fares paid across completed/boarded legs (`paidBefore`) so `versusOriginal()` and `versusWaiting()` display exact total cost and arrival-time deltas.

## 3. Street-Context Routing (`street-routing.ts`, `street-worker.ts`)

Walking and auto legs >= `60 m` are routed on the binary `RSG2` graph (`street_graph.bin`) off the main thread in a dedicated Web Worker:
- **Street activity (`streetActivity`):** `min(1, roadActivity[roadClass] * timeOfDayFactor(hour) + 0.7 * (1 - exp(-openByHour[hour] / 4)))`.
- **Oversight (`oversight`):** `1 - exp(-(lateHelp + 0.5 * allDay + 0.6 * cameras + 0.2 * transit) / 1.5)`.
- **Segment risk (`streetRisk`):** `(1 - crowd) * (1 - 0.35 * supervision * (isNight ? 1 : 0.4))`.
- **Quiet/dark stretch penalty:** Non-arterial streets (`roadClass > 2`) with zero open places, zero cameras, and zero transit stops accumulate into contiguous runs; runs `>= 150 m` add `darkM * (0.5 walk | 0.25 drive)` to `riskM`.
- **Safety route constraint:** Dijkstra runs at strengths `[1, 0.5, 0.25]`, accepting a detour only if `length <= shortest * 1.4 + 150`, `score(safest) >= score(shortest) + 2`, and it does not miss a scheduled bus transfer (`retime()`).
- **Synthetic crime layer exclusion:** `crime_zones.json` is explicitly omitted from all route scoring and shown only as a labelled synthetic overlay.

## 4. SafeRoute V3 Community, Assist & Institutional Architecture

### Store Isolation & Trust Boundaries (`safety-platform/storageProvider.ts`, `lifecycle.ts`)
1. **Public concern reports (`raasta:v2:public-concerns`):** 10 categories (`POOR_LIGHTING`, `BROKEN_STREETLIGHT`, `HARASSMENT_CONCERN`, `BROKEN_FOOTPATH`, `OBSTRUCTED_PATH`, `INACCESSIBLE_STOP`, `ISOLATED_WAIT_AREA`, `UNSAFE_CROSSING`, `TRANSIT_INFRASTRUCTURE`, `OTHER`) mapped to 6 coarse `corridorAreas` with category expiry (`7`, `14`, `21`, or `30` days).
2. **Sensitive-category masking:** `HARASSMENT_CONCERN` and `ISOLATED_WAIT_AREA` set `sensitive: true`, forcing `placeName` to the coarse `area.label` and never collecting coordinates or photos.
3. **Bounded planner feedback (`toPlannerEvidence`):** Only `MODERATED`, `ASSIGNED`, and `IN_PROGRESS` non-duplicate, non-expired concerns generate `Evidence` items. `AWAITING_REVIEW`, `CORROBORATION_REQUESTED`, `REJECTED`, `RESOLVED`, and `EXPIRED` reports never influence route ranking.
4. **Private incident documentation (`raasta:v2:private-incidents`):** Strictly isolated local browser records on `/assist` with explicit unencrypted-`localStorage` notice, JSON export, and one-click delete. Never synchronized to Supabase or exposed in `/insights`.
5. **Trusted-contact sharing (`raasta:v2:trusted-shares`):** Selective opt-in toggles (origin, destination, ETA, simulated trip point) generating 2-hour revocable 24-hex-char tokens (`crypto.getRandomValues`) shared via Web Share API or clipboard.
6. **Optional Supabase RLS backend (`supabase/migrations/001_saferoute_schema.sql`):** PostgreSQL schema with Row-Level Security separating `public_infrastructure_reports`, `report_corroborations`, `moderation_and_resolution_events`, `institutional_organizations`, `institutional_memberships`, `journey_confidence_feedback`, and `trusted_trip_shares`. When `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are absent, the app runs 100% offline-first in Local Demonstration Mode.
