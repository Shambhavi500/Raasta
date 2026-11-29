<p align="center">
  <img src="docs/brand/banner.png" alt="Raasta: Safer Journeys. Stronger Communities. Banner showing the Raasta logo, route comparison card for World Trade Center Kharadi to Deccan Gymkhana via Bus 235 and Aqua Line Metro, and missed-bus disruption recovery card over a Pune OpenStreetMap corridor map." width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/corridor-Kharadi_to_Aqua_Line-151618?style=flat-square" alt="Kharadi to Aqua Line corridor, Pune">
  <img src="https://img.shields.io/badge/data-OSM_%C2%B7_GTFS_%C2%B7_Fare_Snapshots-1F2124?style=flat-square" alt="OSM, GTFS, and fare snapshots">
  <img src="https://img.shields.io/badge/geometry-67%2F67_segments_validated-10B981?style=flat-square" alt="67 of 67 geometry segments validated">
  <img src="https://img.shields.io/badge/tests-75_unit_%2B_29_E2E_passing-065f2c?style=flat-square" alt="75 unit and 29 end-to-end tests passing">
  <img src="https://img.shields.io/badge/React_%C2%B7_TypeScript-Vite_%2B_Leaflet-2A2C30?style=flat-square&logo=react&logoColor=D4F639" alt="React, TypeScript, Vite, and Leaflet">
  <img src="https://img.shields.io/badge/Android-Kotlin_%C2%B7_Compose-2A2C30?style=flat-square&logo=kotlin&logoColor=D4F639" alt="Android Kotlin and Jetpack Compose">
  <img src="https://img.shields.io/badge/offline-Service_Worker_%2B_RSG2-38BDF8?style=flat-square" alt="Offline Service Worker and RSG2 street graph">
</p>

<p align="center">
  <a href="#740-pm-kharadi-pune">The problem</a> ·
  <a href="#what-raasta-does">What Raasta does</a> ·
  <a href="#a-walk-through-the-app">Screens</a> ·
  <a href="#how-raasta-works">How it works</a> ·
  <a href="#community-and-institutional-accountability">Community</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#privacy-and-responsible-design">Privacy</a> ·
  <a href="#run-it">Run it</a>
</p>

---

## 7:40 PM, Kharadi, Pune

A commuter finishes work at World Trade Center, Kharadi and needs to reach Deccan Gymkhana, about 15.5 km across Pune.

At this hour, every route carries a different trade-off. Bus 235 to Ramwadi Metro plus the Aqua Line is the cheapest option at ₹35, but the static PMPML schedule snapshot lists its last Bus 235 trip at 16:00, so evening waits are estimated and the walk to Kharadi Gaon is 626 m. Taking an auto-rickshaw to Ramwadi saves waiting and reaches Deccan in 55 minutes, at ₹149. A direct auto costs ₹311 and skips transfers, though auto availability itself is unknown.

Then the bus does not arrive at the stop.

At that moment, the problem is no longer finding directions from A to B. It is knowing what remains feasible at 7:40 PM, how much fare has already been spent, what active street or footpath concerns affect the walk, and whether waiting or switching saves time before the last Metro service window closes.

**Raasta was built for that moment.**

<sub>This scene is illustrative. All route durations, fares, distances, and timetable boundaries above are computed by Raasta's deterministic planner on the bundled Kharadi to Vanaz corridor snapshot.</sub>

### Why everyday travel breaks down in the gap between stops

| Problem gap | What happens in practice | How Raasta addresses it |
|---|---|---|
| **Opaque trade-offs** | Standard map apps show one fastest path without exposing transfer waits, late-evening service uncertainty, or what is estimated versus published. | Scores multimodal combinations across time, cost, convenience, and walking distance, attaching explicit `TIMETABLE`, `OFFICIAL_FARE`, `REPORTED`, `ESTIMATE`, or `MAP_ROUTE` tags. |
| **Brittle disruption handling** | Restarting a search after a missed bus recommends the same failed bus again or ignores fares already paid on earlier legs. | Replans from five bundled Kharadi stops or Ramwadi Metro while skipping the failed departure and accounting for `paidBefore` fares. |
| **Binary panic tools** | Emergency-only apps do nothing before an incident occurs and provide no feedback loop for broken lighting or footpaths. | Separates proactive street-context comparison, selective trusted sharing, discreet local incident notes, and moderated civic concern reporting. |
| **Weak accountability** | Unmoderated reports either pollute maps with rumors or vanish without institutional tracking. | Isolates private notes from public feeds, enforces category expiry (`7` to `30` days), and feeds only moderated concerns into route scoring until resolved in Raasta Insights. |

## What Raasta does

Raasta is a cross-platform multimodal journey planner and civic accountability prototype for Pune's Kharadi to Ramwadi to Aqua Line corridor (serving Deccan Gymkhana, Anand Nagar, and Vanaj Corner). It brings together three connected stages:

1. **Plan and compare before leaving:** Generates feasible `Bus + Metro`, `Auto + Metro`, and `Auto all the way` itineraries, runs data freshness and source checks, and compares shortest street paths against busier, better-supported mapped streets.
2. **Simulate and recover mid-journey:** Runs an honest trip simulation that asks the commuter to confirm bus boarding (because no live vehicle feed exists) and replans remaining legs immediately when a bus fails to arrive or a Metro connection is missed.
3. **Report, protect, and resolve:** Lets commuters log coarse-area infrastructure or safety concerns, share selective trip summaries with expiring tokens, keep personal incident notes strictly on-device, and track municipal or facility resolution in Raasta Insights.
4. **Explore Urban Safety Intelligence (`/safety`):** Inspects an 8-layer Leaflet safety map over `501` OSM corridor sectors and `731` mapped emergency/support POIs, checks area-level day vs. night context with explainable 6-factor scoring and confidence scores, compares **Fastest**, **Lower Observed Concern**, and **Balanced** routes, and surfaces NCRB/data.gov.in granularity limits honestly without fabricating street-level crime or streetlight counts.
5. **Book and travel with Raasta OnePass (`/book`, `/pass`):** Prepares unified demonstration tickets and simulated ride reservations directly from any selected route (`Bus + Metro`, `Auto + Metro`, `Direct Auto`), binds passenger details from the local profile, persists a consolidated **Raasta OnePass** with synthetic QR references (`DEMO — NOT VALID FOR TRAVEL`), tracks leg states (`Demo Confirmed` → `Active` → `Used`) during active journeys, and proposes intelligent disruption rebooking that retains unaffected legs and preserves prior incurred fares.
5. **PIN Onboarding, Enhanced & Silent SOS, and Custom Route Drawing (V4):** Supports full user onboarding with salted 6-digit PIN login (`PBKDF2` / `SHA-256`, 5-attempt throttling), trusted family contacts & Settings profile management alongside an explicit Judge Demo Mode; an enhanced SOS & no-speech **Silent SOS — I cannot speak** workflow using consent-based Browser Geolocation and verified helplines (`112`, `1091`, `108`); and a 6th **Draw My Own Route** interactive Leaflet waypoint editor assessed with `shared/safetyCore.mjs`.

<p align="center">
  <img src="docs/brand/workflow.png" alt="Raasta V3 connected three-stage workflow: Stage 1 Plan and Compare using deterministic corridor ranking and Web Worker street routing, Stage 2 Simulate and Recover with boarding confirmation and stop or transfer replanning, and Stage 3 Community and Insights with coarse reporting, private note isolation, and bounded planner feedback." width="100%">
</p>

### Three core commitments

- **Distinguishes evidence from assumptions.** Every fare, wait time, and map line surfaces whether it comes from a static schedule, an official fare chart, road-network reconstruction, an estimate, or an unknown live state.
- **Never claims a route is guaranteed safe.** Street scores (`0` to `100`) reflect incomplete OpenStreetMap road classes, estimated opening hours, and mapped help points. Synthetic crime zones are explicitly excluded from scoring.
- **Keeps private records strictly on-device.** Personal incident notes saved under Assist never mix with public community reports, route ranking, or the institutional Insights dashboard.

## A walk through the app

Every screen below is captured directly from the running Raasta V3 production Vite build with live OpenStreetMap tiles (desktop `1440 x 900`, mobile `390 x 844` at `2x` pixel ratio).

<p align="center">
  <img src="docs/screenshots/web/03-route-comparison.png" alt="Raasta V3 desktop route comparison for World Trade Center Kharadi to Deccan Gymkhana at 19:30 showing Bus 235 plus Metro recommended at 67 minutes and 35 rupees, with Leaflet OpenStreetMap corridor geometry and expanded Why this route trade-off reasoning." width="100%">
  <br><sub><b>Route comparison (Flagship evening commute, 19:30).</b> Bus 235 + Aqua Line Metro (`67 min`, `₹35`) alongside real OSM road and rail geometry, explicit timetable end cautions, street-context score (`50/100`), and expanded trade-offs including an active moderated footpath report.</sub>
</p>

### Desktop web experience

<table>
<tr>
<td width="50%"><img src="docs/screenshots/web/01-journey-planner.png" alt="Desktop journey planner showing World Trade Center Kharadi origin, Deccan Gymkhana destination, and Aqua Line corridor pins"><br><b>Journey planner.</b> Choose between Kharadi origins (`WTC`, `EON Phase 2`), set departure time, pick a corridor destination, or launch any of 11 interactive SafeRoute demos.</td>
<td width="50%"><img src="docs/screenshots/web/02-travel-preferences.png" alt="Travel preferences screen with Time, Cost, Convenience, and Accessibility goals plus safety-aware and community concern switches"><br><b>Travel preferences.</b> Weight Time, Cost, Convenience, and Accessibility (walking/transfer reduction), toggle safety-aware street context, and include or exclude moderated community reports.</td>
</tr>
<tr>
<td><img src="docs/screenshots/web/04-journey-details.png" alt="Journey details screen comparing Shortest vs Safety route street scores and per-leg provenance"><br><b>Journey details and provenance.</b> Inspect Shortest vs. Safety route comparisons (`open places`, `longest quiet stretch`) and per-leg time, fare, and geometry classification tags.</td>
<td><img src="docs/screenshots/web/05-active-journey.png" alt="Active journey simulation with Bus 235 arrival confirmation prompt, SOS button, and Report problem button"><br><b>Active journey simulation.</b> Advances along bundled geometry without claiming live GPS, pausing at boarding (`Has bus 235 arrived?`) with direct SOS and problem reporting.</td>
</tr>
<tr>
<td><img src="docs/screenshots/web/06-missed-connection-recovery.png" alt="Missed bus recovery modal from Kharadi Gaon at 16:18 comparing waiting vs alternatives with map preview"><br><b>Disruption recovery.</b> Triggering "It didn't come" replans from Kharadi Gaon, comparing waiting for the next Bus 235 (`17:26`, `₹35`) against Bus 234, Auto + Metro, and Direct Auto with already-paid fare tracking.</td>
<td><img src="docs/screenshots/web/07-community-reports.png" alt="Community safety feed showing corridor concerns, corroboration counts, status badges, and expiry dates"><br><b>Community safety feed.</b> Browse corridor concerns filtered by status or area, view full audit histories and expiry dates, and confirm active issues once per session.</td>
</tr>
<tr>
<td><img src="docs/screenshots/web/08-report-concern.png" alt="Four-step concern submission form with coarse corridor area selector and privacy consent"><br><b>4-step concern submission.</b> Select category, coarse corridor area, optional note, and explicit consent before entering moderation. Sensitive categories mask exact place names automatically.</td>
<td><img src="docs/screenshots/web/09-assist-privacy.png" alt="Assist and privacy tools screen with selective trusted-contact sharing and local-only private incident documentation"><br><b>Assist and private incident log.</b> Generate 2-hour revocable sharing tokens with selective fields, access confirmed `112` / `1091` dialer links, and store unexported private notes locally.</td>
</tr>
<tr>
<td><img src="docs/screenshots/web/10-settings-multilingual.png" alt="Settings screen with English, Marathi, and Hindi switcher, local demo sync status, and data deletion controls"><br><b>Multilingual and storage controls.</b> Switch live between English, Marathi, and Hindi, inspect Local Demo vs. Supabase sync queues, or delete private records cleanly.</td>
<td><img src="docs/screenshots/insights/01-overview.png" alt="Raasta Insights institutional dashboard showing live impact metrics, coarse corridor map, and action queue"><br><b>Raasta Insights (Overview).</b> Separate institutional accountability dashboard surfacing live impact metrics, recurring hazard clusters, and a coarse corridor pin map.</td>
</tr>
</table>

<p align="center">
  <img src="docs/screenshots/insights/02-resolution-workflow.png" alt="Raasta Insights action management workflow after approving and assigning a lighting concern" width="88%">
  <br><sub><b>Raasta Insights (Action management).</b> Moderators and partner operators approve (`MODERATED`), assign to municipal or facility cells, mark `IN_PROGRESS`, or resolve concerns, automatically updating impact metrics and removing resolved items from planner penalties.</sub>
</p>

### Mobile web and Android companion

<p align="center">
  <img src="docs/screenshots/mobile/01-planner.png" alt="Mobile planner with bottom sheet and 4-tab navigation" width="230">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile/02-demo-selector.png" alt="Mobile Explore demos sheet listing SafeRoute scenarios" width="230">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile/03-comparison.png" alt="Mobile route comparison for Bus 235 plus Metro" width="230">
</p>
<p align="center">
  <img src="docs/screenshots/mobile/04-active-journey.png" alt="Mobile active journey boarding prompt" width="230">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile/05-community.png" alt="Mobile community safety concern feed" width="230">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile/07-settings-marathi.png" alt="Mobile settings interface in Marathi" width="230">
</p>
<p align="center">
  <sub>Mobile web (`390 x 844`) preserves single-handed bottom sheets, four-tab passenger navigation (`Journey`, `Community`, `Assist`, `Settings`), and Devanagari (`मराठी` / `हिन्दी`) rendering without horizontal overflow. Native Android Compose reference captures live in <a href="docs/screenshots/android/reference/README.md">docs/screenshots/android/</a>, alongside a short demonstration reel in <a href="video/raasta_reel.mp4">video/raasta_reel.mp4</a>.</sub>
</p>

### Raasta OnePass — Unified Multimodal Booking (Demo)

Selecting **Book Entire Journey** on any route recommendation dynamically inspects each transport leg (`WALK` excluded from ticketing, `BUS` via PMPML, `METRO` via Pune Metro, and `AUTO` via Uber Auto, Ola Auto, or Local auto-rickshaw), prepares a single checkout summary using the local registered passenger profile, and generates a persistent local **Raasta OnePass** (`Plan → Select → Book → Board → Travel → Arrive`).

<p align="center">
  <img src="docs/screenshots/onepass/01-booking-summary-mobile.png" alt="Raasta OnePass Unified Booking Summary showing registered passenger, 2 tickets, ₹35 estimated fare, ₹0 demo charge, and Confirm Demo Booking button" width="210">
  &nbsp;&nbsp;
  <img src="docs/screenshots/onepass/02-journey-pass-mobile.png" alt="Raasta OnePass consolidated pass with Journey Reference ID, passenger name, combined fare, and next transport leg" width="210">
  &nbsp;&nbsp;
  <img src="docs/screenshots/onepass/02b-journey-pass-ticket-mobile.png" alt="Raasta OnePass Bus 235 demonstration ticket card with DEMO NOT VALID FOR TRAVEL banner and synthetic QR code" width="210">
  &nbsp;&nbsp;
  <img src="docs/screenshots/onepass/03-disruption-rebooking-mobile.png" alt="Raasta OnePass missed-bus intelligent rebooking proposal retaining Pune Metro, marking Bus 235 for cancellation, preserving ₹35 prior incurred fare, and calculating +₹111 additional cost" width="210">
</p>

- **Dynamic per-route orchestration (`web/src/booking/`):** `Bus + Metro` prepares two demonstration tickets + boarding/transfer steps; `Auto + Metro` prepares a simulated ride reservation (labelled simulated pickup time) + Pune Metro ticket; `Direct Auto` lets the commuter switch between Uber Auto, Ola Auto, or Local auto-rickshaw using Raasta's meter estimate; manually drawn Custom Routes with unknown services are assessed without inventing tickets or fares.
- **Intelligent disruption rebooking:** When a bus fails to arrive or a Metro connection is missed mid-journey, OnePass identifies affected unused bookings (`REBOOKING_REQUIRED`), retains unaffected bookings where applicable (such as an existing Pune Metro leg when switching from `Bus + Metro` to `Auto + Metro`), preserves `previouslyIncurredFare`, computes `estimatedAdditionalCost`, and requests explicit user confirmation before issuing a revised pass (`Rev 2`).
- **Explicit demo & integration boundaries:** Every ticket displays **DEMO — NOT VALID FOR TRAVEL** and uses a synthetic QR reference (`RAASTA-DEMO|...|NOT-VALID-FOR-TRAVEL`). Provider adapters explicitly separate `SIMULATED_BOOKING`, `EXTERNAL_HANDOFF` (opening an external app does not confirm a booking), and `REAL_CONFIRMED` (unavailable without authorized operator APIs). No real payments, live vehicle availability, driver details, or official transit partnerships are claimed.

## How Raasta works

### Passenger journey and recovery flow

```mermaid
flowchart LR
    A[Demo gate 123456] --> B[Pick origin, destination, departure]
    B --> C[Set goals and safety preferences]
    C --> D[Inspect data checks and freshness]
    D --> E[Compare ranked routes and trade-offs]
    E --> F[Review leg geometry and start simulation]
    F --> G[Follow simulated trip and confirm boarding]
    G --> H{Connection failed?}
    H -- No --> I[Arrive, rate confidence, optional feedback]
    H -- Yes --> J[Replan from stop or Ramwadi Metro]
    J --> G
    G -. Anytime .-> K[Assist: share token, 112/1091, private log]
```

### 1. Candidate generation and fare rules (`web/src/engine/planner.ts`)

For a requested `(originId, destinationId, departMin)`, `plan()` builds feasible leg chains across every configured access option (`BUS_METRO` via PMPML routes `234`, `235`, `METRO SHUTTLE 20`; `AUTO_METRO`; and `AUTO_DIRECT`):

- **Bus wait estimation:** Looks up the next departure in the bundled static GTFS array at or after `chain.minute` (strictly `>` when retrying a failed route). If `departMin` is after the snapshot's last departure (such as after `16:00` for Bus `235`), it attaches `TIMETABLE_ENDS` (`+0.4` uncertainty) and estimates wait as `medianHeadwayMin / 2` (or full `medianHeadwayMin` when retrying).
- **Metro service window:** Checks `firstTrain` to `lastTrainLatest` (`06:00` to `23:00`). Arriving at Ramwadi at or after `lastTrainEarliest` (`22:00`) adds `METRO_LAST_TRAIN_UNCERTAIN` (`+0.5` uncertainty). Wait is half the peak (`7.5 min`) or off-peak (`10 min`) headway; travel time uses `rideKm / 30 km/h * 60` plus `stationEntryMin`.
- **Fare calculation:**
  - **PMPML bus:** `5 km` distance slabs (`<=5 km: ₹10`, `<=10 km: ₹20`, `<=15 km: ₹30`, `<=20 km: ₹40`).
  - **Pune Metro:** Station-to-station official fare chart from Ramwadi (`₹10` to `₹30`; Deccan Gymkhana is `₹25`, Vanaz is `₹30`).
  - **Auto-rickshaw:** `round((30 + max(0, km - 1.5) * 20) * nightMultiplier)`, where `nightMultiplier = 1.25` between `00:00` and `05:00`.

### 2. Deterministic weighted ranking (`web/src/engine/ranking.ts`)

Each candidate itinerary is scored deterministically over six normalized metrics:

```
score = sum(w[i] * metric[i] / scale[i]) + sum(reportPenalties) + streetPenalty
```

Where:
- `metric = [totalMin, fare, waitMin, walkM, transfers, uncertainty]`
- `scale  = [60, 100, 15, 1000, 2, 1]`
- Goal weight vectors `w` are averaged across selected goals (with `[1, 0.6, 0.8, 0.3, 0.3, 0.8]` as the balanced default when none are picked, and `+1.0` added to walking weight when `avoidLongWalks` is enabled):

| Goal | Time | Cost | Wait | Walk | Transfers | Uncertainty |
|---|---:|---:|---:|---:|---:|---:|
| `TIME` | `2.0` | `0.4` | `1.0` | `0.3` | `0.3` | `1.0` |
| `COST` | `0.4` | `2.0` | `0.4` | `0.2` | `0.2` | `0.5` |
| `CONVENIENCE` | `0.7` | `0.4` | `1.6` | `0.4` | `1.6` | `1.0` |
| `ACCESSIBILITY` | `0.6` | `0.5` | `0.6` | `2.0` | `1.6` | `0.6` |

- **Community report penalty:** Active moderated reports matching a leg's route or stop add `+0.3` (`BUS_LATE_OR_MISSING`, `MISSED_CONNECTION`), `+0.1` to `+0.3` (`CROWDED`), or `+0.1` to `+0.4` (`POOR_LIGHTING`, `FELT_UNSAFE`, `FOOTPATH_PROBLEM` depending on preferences).
- **Street-context adjustment:** When `safetyAware` is active, `applyStreetRanking()` adds `1.5 * (100 - safestExposure.score) / 100`.

**Measured output example (`World Trade Center, Kharadi -> Deccan Gymkhana` at `19:30`, priorities `Cost, Convenience`, `safetyAware: true`):**

| Option | Total time | Fare | Wait | Walk | Transfers | Confidence | Score |
|---|---:|---:|---:|---:|---:|---|---:|
| **Bus 235 + Metro** *(recommended)* | `67 min` | `₹35` | `15 min` | `999 m` | `1` | `Medium` | `3.159` |
| **Auto + Metro** | `55 min` | `₹149` | `9 min` | `306 m` | `1` | `Medium` | `3.734` |
| **Bus 234 + Metro** | `75 min` | `₹45` | `28 min` | `398 m` | `1` | `Medium` | `4.039` |
| **Auto all the way** | `52 min` | `₹311` | `5 min` | `0 m` | `0` | `Medium` | `4.767` |
| **Metro Shuttle 20 + Metro** | `95 min` | `₹45` | `41 min` | `761 m` | `1` | `High` | `4.897` |

### 3. Disruption recovery and fare accounting (`web/src/engine/journey.ts`)

Simply restarting an origin-to-destination search when a bus fails to arrive loses context: it forgets where the commuter is standing, ignores money already paid on completed legs, and recommends the same missed departure again.

Raasta's `recover()` handles four user-reported disruptions (`BUS_DID_NOT_COME`, `MISSED_CONNECTION`, `SERVICE_UNAVAILABLE`, `RUNNING_LATE`):
- **Aboard-vehicle guard:** If the passenger is already aboard a moving bus or auto, recovery returns `ON_BOARD` and prompts them to trigger recovery at the next stop.
- **Stop-level recovery (`recoverFromStop`):** Resolves the nearest of five bundled Kharadi recovery stops (exact match or within `800 m`), skips departures on `failedRoute` except at the passenger's current stop, attaches `FAILED_ROUTE_MAY_REPEAT` (`+0.3` uncertainty) on retries, and computes remaining options.
- **Transfer-level recovery (`recoverAtTransfer`):** At Ramwadi Metro, compares waiting a full headway for the next Aqua Line train against a direct auto (`straight-line * 1.35` road factor) unless Metro service is reported unavailable.
- **Fare & time deltas:** `paidFare()` sums fares on boarded/completed legs (`paidBefore`), allowing `versusOriginal()` and `versusWaiting()` to show exact added minutes and total trip cost.

**Measured recovery output (`Kharadi Gaon` at `16:18` after Bus `235` fails to arrive, priority `Cost`):**
- `Keep waiting for bus 235`: `68 min` (arrives `17:26`, `₹35`, `24 min` wait, `373 m` walk, flagged `FAILED_ROUTE_MAY_REPEAT`).
- `Bus 234 + Metro`: `82 min` (arrives `17:40`, `₹45`, `27 min` wait, `1,024 m` walk).
- `Auto + Metro`: `53 min` (arrives `17:11`, `₹136`, `9 min` wait, `306 m` walk).
- `Auto all the way`: `50 min` (arrives `17:08`, `₹298`, `5 min` wait, `0 m` walk).
- (`Metro Shuttle 20 + Metro` requires a `91 min` wait and is filtered out by the `90 min` `journeyOptions()` cap.)

### 4. Street-context routing and route geometry (`street-routing.ts`, `route-geometry.ts`)

```mermaid
flowchart TB
    Input[Trip request + preferences] --> Planner[Deterministic planner]
    Corridor[corridor.json<br/>timetables, fares, stops] --> Planner
    Evidence[Moderated community concerns<br/>+ verified local reports] --> Planner
    Planner --> Candidates[Feasible multimodal itineraries]
    Candidates --> Worker[Web Worker Dijkstra<br/>street_graph.bin RSG2]
    Worker --> Exposure[Street score 0-100<br/>activity, help points, dark gaps >= 150m]
    Candidates --> Rank[Weighted ranking + trade-offs]
    Exposure --> Rank
    Geometry[route_geometry.json<br/>67 validated corridor segments] --> Map[Leaflet polylines + provenance tags]
    Rank --> Map
```

- **Street-context scoring:** Walking and auto legs `>= 60 m` run off the main thread in `street-worker.ts` against `street_graph.bin` (`~33,000` OSM road segments, `~3,400` mapped places). For each segment at departure hour `h`:
  - `crowd = min(1, roadActivity[roadClass] * timeOfDayFactor(h) + 0.7 * (1 - exp(-openByHour[h] / 4)))`
  - `oversight = 1 - exp(-(lateHelp + 0.5 * allDay + 0.6 * cameras + 0.2 * transit) / 1.5)`
  - `risk = (1 - crowd) * (1 - 0.35 * oversight * (isNight ? 1 : 0.4))`
  - Contiguous quiet non-arterial stretches (`roadClass > 2`, zero open places/cameras/transit) of `150 m` or more add extra dark-gap risk (`0.5/m` walking, `0.25/m` driving).
  - A safety detour is offered only when its length stays within `1.4 * shortest + 150 m`, its street score improves by at least `+2` points, and retiming does not miss a scheduled bus transfer.
- **Route geometry classification:** Every leg carries an explicit provenance tag from `route_geometry.json` (`SOURCE_PROVIDED` for OSM Aqua Line `railway=subway` relation `13916704`, `NETWORK_RECONSTRUCTED` for OSRM `car`/`foot` paths constrained by GTFS stop sequences, `APPROXIMATE` for intra-station connectors, and `SCHEMATIC` for runtime straight-line fallbacks).

## Community and institutional accountability

Raasta V3 closes the loop between everyday commuter observations and institutional infrastructure maintenance without letting unverified claims distort route recommendations:

```mermaid
stateDiagram-v2
    [*] --> AWAITING_REVIEW: Passenger submits 4-step coarse report
    [*] --> CORROBORATION_REQUESTED: Matches active category + area
    AWAITING_REVIEW --> MODERATED: Moderator approves (enters planner evidence)
    CORROBORATION_REQUESTED --> MODERATED: Moderator approves
    AWAITING_REVIEW --> REJECTED: Moderator rejects
    MODERATED --> ASSIGNED: Assigned to municipal or facility cell
    ASSIGNED --> IN_PROGRESS: Crew action noted
    IN_PROGRESS --> RESOLVED: Verified resolved (leaves planner evidence)
    MODERATED --> EXPIRED: Category window elapses (7-30 days)
    ASSIGNED --> EXPIRED: Category window elapses
```

- **Coarse reporting and deduplication (`web/src/safety-platform/lifecycle.ts`):** Passengers pick from 10 infrastructure/safety categories across 6 corridor areas, attach an optional note (`<= 400` chars), and confirm consent. Duplicate active reports in the same `(category, areaId)` automatically link as corroborations (`+1`), while session-deduplicated corroboration prevents repeated clicks from inflating counts.
- **Bounded planner integration (`toPlannerEvidence`):** Only `MODERATED`, `ASSIGNED`, and `IN_PROGRESS` non-duplicate, non-expired concerns generate planner penalties and cautions. `AWAITING_REVIEW`, `REJECTED`, `RESOLVED`, and `EXPIRED` reports are excluded.
- **Raasta Insights (`/insights`):** Separate from the passenger bottom bar, Insights computes live impact metrics (`activeConcerns`, `reviewedConcerns`, `verifiedResolved`, `resolutionRatePct`, `medianTimeToActionHours`, `medianTimeToResolutionHours`, `recurringHazardLocations`, and post-trip `avgConfidenceScore`), clearly labelling seeded demo records when present.
- **Local Demo vs. Connected Supabase Mode:** Without Supabase credentials, all workflows run offline-first on browser storage with three seeded fictional Pune examples (`demo-concern-1..3`). Supplying `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` switches persistence to PostgreSQL with Row-Level Security (`supabase/migrations/001_saferoute_schema.sql`).

## Architecture

```mermaid
flowchart TB
    subgraph ASSETS["Shared Bundled Assets (app/app/src/main/assets)"]
        direction LR
        C["corridor.json<br/>timetables, fares, stops"]
        G["street_graph.bin<br/>RSG2 roads &amp; places"]
        RG["route_geometry.json<br/>67 validated segments"]
        CZ["crime_zones.json<br/>synthetic overlay only"]
    end

    subgraph WEB["Web App (web/src)"]
        UI["React 19 SPA<br/>Planner, Community, Assist, Settings, Insights"]
        ENG["Deterministic Engine<br/>planner.ts, ranking.ts, journey.ts"]
        WRK["Web Worker<br/>street-worker.ts + street-routing.ts"]
        SP["Safety Platform<br/>lifecycle.ts, storageProvider.ts"]
        UI --> ENG
        UI --> WRK
        UI --> SP
    end

    subgraph ANDROID["Android App (app/app/src)"]
        KUI["Jetpack Compose + OSMDroid"]
        KENG["Kotlin Planner, SafetyModel, DataStore"]
        KUI --> KENG
    end

    ASSETS --> WEB
    ASSETS --> ANDROID
    WEB -. "Optional sync &amp; org RLS" .-> SB["Supabase PostgreSQL<br/>001_saferoute_schema.sql"]
    UI -. "Visible viewport tiles only" .-> OSM["OpenStreetMap Tile Server"]
```

| Layer | Technology | Main Locations |
|---|---|---|
| **Web frontend** | React `19.3.1`, TypeScript `6.0.3`, Vite `8.4.0`, Leaflet `1.9.4`, Lucide icons, Roboto Variable | [`web/src/App.tsx`](web/src/App.tsx), [`web/src/Planner.tsx`](web/src/Planner.tsx), [`web/src/Routes.tsx`](web/src/Routes.tsx), [`web/src/ActiveJourney.tsx`](web/src/ActiveJourney.tsx), [`web/src/LeafletMap.tsx`](web/src/LeafletMap.tsx) |
| **Raasta OnePass** | Multimodal booking orchestration, provider adapters, local persistence, synthetic QR tickets, & disruption rebooking | [`web/src/booking/bookingEngine.ts`](web/src/booking/bookingEngine.ts), [`web/src/booking/providers.ts`](web/src/booking/providers.ts), [`web/src/booking/BookingSummary.tsx`](web/src/booking/BookingSummary.tsx), [`web/src/booking/JourneyPass.tsx`](web/src/booking/JourneyPass.tsx) |
| **SafeRoute & i18n** | Consensual concern lifecycle, Assist isolation, Raasta Insights, `en`/`mr`/`hi` dictionary | [`web/src/safety-platform/`](web/src/safety-platform/lifecycle.ts), [`web/src/Community.tsx`](web/src/Community.tsx), [`web/src/Assist.tsx`](web/src/Assist.tsx), [`web/src/Insights.tsx`](web/src/Insights.tsx), [`web/src/i18n/translations.ts`](web/src/i18n/translations.ts) |
| **Safety Intelligence** | 8-layer geospatial map, explainable 6-factor scoring, 3-way safe route comparison | [`shared/safetyCore.mjs`](shared/safetyCore.mjs), [`web/src/safety-intelligence/`](web/src/safety-intelligence/SafetyIntelligenceHub.tsx), [`web/src/data/safety/`](web/src/data/safety/safety_segments.json) |
| **Safety API server** | Optional Node.js HTTP API (rate limiting, TTL cache, viewport map, AI NLP extraction) | [`server/index.mjs`](server/index.mjs), [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) |
| **Deterministic engine** | Shared corridor planner, weighted ranker, recovery, Web Worker Dijkstra, geometry loader | [`web/src/engine/`](web/src/engine/planner.ts) |
| **Android app** | Kotlin, Jetpack Compose Material 3, OSMDroid, DataStore, Kotlinx Serialization | [`app/app/src/main/java/com/raasta/app/`](app/app/src/main/java/com/raasta/app/RaastaApp.kt) |
| **Offline shell** | Revision-hashed Service Worker precaching same-origin assets (no tile caching) | [`web/scripts/build-service-worker.mjs`](web/scripts/build-service-worker.mjs) |
| **Optional backend** | PostgreSQL schema with Row-Level Security & conditional PostGIS spatial columns | [`supabase/migrations/001_saferoute_schema.sql`](supabase/migrations/001_saferoute_schema.sql), [`002_safety_intelligence_schema.sql`](supabase/migrations/002_safety_intelligence_schema.sql) |
| **Asset builders** | Standard-library Python 3 pipelines, OSM/NCRB/news ingestion, & geometry validator | [`tools/corridor/`](tools/corridor/build_corridor.py), [`tools/safety/`](tools/safety/build_safety.py), [`tools/safety_intelligence/`](tools/safety_intelligence/build_safety_grid.py), [`tools/geometry/`](tools/geometry/build_route_geometry.py) |

Detailed technical specs live in [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) and [`docs/architecture/DATA_AND_GEOMETRY.md`](docs/architecture/DATA_AND_GEOMETRY.md).

## Data sources and provenance

Raasta separates sourced static snapshots, reconstructed geometry, calculated estimates, simulated runtime state, synthetic demo data, and unknown real-time conditions.

| Data | Source (with retrieval date) | How Raasta uses it | Limitation |
|---|---|---|---|
| **Metro fares** | Pune Metro published fare chart (`punemetrorail.org`, retrieved `2026-10-23`) | Official station-to-station fares (`₹10` to `₹30` from Ramwadi) | Source chart image is undated |
| **Metro service** | Secondary timing summary (`housing.com`) + Wikipedia line length (`14.66 km`, `2026-10-23`) | `06:00`–`23:00` window, `7.5`/`10 min` headways, `30 km/h` speed | Not an official timetable; flags uncertainty after `22:00` |
| **Bus departures** | Community static GTFS (`blrtransit.com`, valid `20260819`–`20270215`, `2026-10-23`) | Departure times and stop sequences for `234`, `235`, `METRO SHUTTLE 20` | Unofficial snapshot with sparse trips after `16:00` |
| **Bus & auto fares** | Reported 1 June 2025 PMPML slabs; Pune RTA 1 Sep 2026 auto rates (`2026-10-23`) | Bus `5 km` slabs; Auto `₹30 / 1.5 km + ₹20/km` (`+25%` `00:00`–`05:00`) | PMPML Marathi notice unverified; auto availability unknown |
| **Street graph & POIs** | OpenStreetMap via Overpass API (`street_graph.bin` `RSG2`, ODbL) | `~33,000` road segments, `~3,400` places, help points, and `18` mapped cameras | ~10% of POIs have `opening_hours`; `lit` tags (~2%) unused |
| **Route geometry** | OSM Aqua Line relation `13916704` + OSRM `car`/`foot` (`2026-11-29`) | `67 / 67` validated corridor segments (`route_geometry.json`) | Road reconstructions are not live GPS traces |
| **Map basemap** | OpenStreetMap raster tiles (`tile.openstreetmap.org`, ODbL) | Visual context beneath route polylines when online | Requires network; app keeps vector routes usable offline |
| **Crime zones** | Fixed-seed synthetic generator (`crime_zones.json`, `2026-10-24`) | Optional explicitly labelled Android/Web overlay | **Synthetic demo data; excluded from all route scoring** |
| **Safety Intelligence grid & crime context** | OSM `street_graph.bin` (`2026-10-24`) + NCRB / `data.gov.in` / SCRB schema (`web/src/data/safety/`) | `501` corridor sectors, `731` emergency POIs, `1,200` pedestrian ways, & explainable 6-factor scoring | City-level NCRB CSVs & live Overpass `lit` tags require external input (`UNAVAILABLE` when absent; never fabricated) |
| **Community concerns** | Seeded fictional examples (`demo-concern-1..3`) or local/Supabase entries | Only moderated non-expired active concerns affect ranking | Demo mode uses simulated moderation on the local browser |
| **Live state & step-free** | None | Surfaces boarding confirmation prompts and preference weights | Live bus GPS, delays, and wheelchair access are **unknown** |

## Privacy and responsible design

```mermaid
flowchart LR
    subgraph LOCAL["Device-Only Browser Storage (Never Shared)"]
        P1["Private incident notes<br/>raasta:v2:private-incidents"]
        P2["Demo preferences &amp; active trip"]
        P3["Trusted share tokens<br/>2h expiry, revocable"]
    end
    subgraph PUBLIC["Public &amp; Institutional Boundary"]
        C1["4-step coarse concern<br/>category + corridor area"]
        C2["Sensitive categories<br/>force coarse area label only"]
        C3["Insights dashboard<br/>aggregated metrics + audit log"]
    end
    P1 -. "Strictly isolated<br/>JSON export &amp; delete" .-x C3
    C1 --> C2 --> C3
```

- **Minimal collection and zero tracking:** Raasta never requests GPS, camera, microphone, or SMS/OTP verification; profiles and salted 6-digit PIN hashes stay strictly on-device.
- **Sensitive-category protection:** `HARASSMENT_CONCERN` and `ISOLATED_WAIT_AREA` mask exact stop names to the coarse corridor area (`area.label`) and never collect photos or coordinates.
- **Explicit browser-storage notice:** Private incident documentation on `/assist` warns visibly that browser `localStorage` is unencrypted against physical access to an unlocked device, and provides one-click JSON export and deletion.
- **Confirmed emergency actions:** `112` and `1091` actions require explicit two-step confirmation before opening the device dialer (`tel:`).
- **Security headers:** `web/vercel.json` sets `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## SafeRoute alignment and impact

Raasta is built around the **SafeRoute: Safer Journeys, Stronger Communities** focus on women's everyday travel choices and public-space accountability:

- **Informed travel choices:** Explains multimodal trade-offs, confidence, and street context without falsely promising safety.
- **Community reporting with guardrails:** Category expiry (`7`–`30` days), duplicate merging, session-deduplicated corroboration, and moderation gating.
- **Discreet incident notes and selective sharing:** Strict separation of private records from public/institutional data, plus opt-in expiring trip shares.
- **Institutional accountability:** Separate `/insights` dashboard tracking **verified reports resolved**, **median time to action / resolution**, **recurring hazard clusters**, and **user-reported decision confidence** (`1`–`5`). Seeded demonstration metrics are explicitly flagged as demo figures rather than live municipal adoption statistics.
- **Accessibility and sustainability:** English, Marathi, and Hindi UI; offline-capable PWA shell + precomputed geometry; free core commuter experience paired with a proposed institutional SaaS model for campuses, IT parks, employers, transit operators, and civic bodies.

## Current scope and limitations

- **Fixed corridor:** Covers two Kharadi origins (`WTC`, `EON Phase 2`), five Kharadi recovery stops, Ramwadi Metro transfer, and three Aqua Line destinations (`Deccan Gymkhana`, `Anand Nagar`, `Vanaj Corner`).
- **No live transit telemetry:** Cannot detect actual bus arrivals, delays, cancellations, or auto-rickshaw availability.
- **Static schedule and OSM gaps:** Community GTFS bus data thins sharply after `16:00`; OSM opening-hour and street-lighting coverage is incomplete.
- **Local demo mode by default:** Cross-device community reporting and organization-scoped moderation require configuring an external Supabase instance (`supabase/migrations/001_saferoute_schema.sql`).
- **External crime, lighting, and LLM inputs:** Machine-readable NCRB / `data.gov.in` CSVs (`--crime-csv`), live Overpass streetlight queries (`--live-overpass`), and `GEMINI_API_KEY` / `OPENAI_API_KEY` for LLM report extraction are optional; when absent, Safety Intelligence runs offline with deterministic NLP fallback and explicit `UNAVAILABLE` data-confidence markers.
- **Android build environment:** The Android app (`app/`) was not rebuilt or device-tested on this Windows host because `ANDROID_HOME` and an Android SDK installation are absent here.

### Future direction

- Integrate official PMPML/MahaMetro GTFS-RT feeds and station step-free/elevator accessibility datasets.
- Expand corridor and city coverage via `tools/safety_intelligence/cities/` configs, official NCRB/SCRB tabular ingestion, and fluent-speaker review of Marathi and Hindi translations.
- Deploy verified institutional pilot instances with Supabase authentication and encrypted-at-rest client storage options for private notes.

## Run it

### Web application (`web/`)

Requires Node.js `22.12+`, `24+`, or `26+`. Runs completely offline-first in Local Demonstration Mode with no API keys required.

```bash
git clone https://github.com/Shambhavi500/Raasta.git
cd Raasta/web
npm ci
npm run dev
```

Open the URL printed by Vite, enter demo code `123456`, and click **Explore demos** (or select a Kharadi-to-Aqua-Line trip manually). To verify the production build and offline Service Worker shell:

```bash
npm run build
npm run preview
```

### V4 Judge Feedback Enhancements (Onboarding, Enhanced & Silent SOS, Custom Route Drawing)

Every V4 screen below was captured directly from the running production Vite build during automated Playwright verification (`390 x 844` mobile viewport):

<table>
<tr>
<td width="33%"><img src="docs/v4/screenshots/v4-register-mobile.png" alt="V4 user registration with mobile validation, trusted family contact, consent, and 6-digit PIN" width="100%"><br><b>Onboarding registration.</b> Collects full name, personal mobile with country code, trusted family contact(s), SOS consent, and 6-digit PIN.</td>
<td width="33%"><img src="docs/v4/screenshots/v4-pin-login-mobile.png" alt="V4 returning user PIN login screen with Raasta logo, personalized welcome, and show/hide PIN" width="100%"><br><b>Returning PIN login.</b> Personalized welcome, salted PIN hash verification with 5-attempt throttling, show/hide PIN, device-local recovery, and Judge Demo Mode.</td>
<td width="33%"><img src="docs/v4/screenshots/v4-silent-sos-mobile.png" alt="V4 Silent SOS active session with real GPS Google Maps link, accuracy, timestamp, simulation mode, and helpline cards" width="100%"><br><b>Enhanced & Silent SOS.</b> No-speech distress alert with real GPS coordinates/accuracy/timestamp (or honest denial fallback), SMS/WhatsApp/Web Share, `112`/`1091`/`108`, trusted contact, and nearest OSM facilities.</td>
</tr>
<tr>
<td width="33%"><img src="docs/v4/screenshots/v4-custom-route-draw-mobile.png" alt="V4 interactive Leaflet map in custom route drawing mode with waypoint markers and undo/clear controls" width="100%"><br><b>Draw My Own Route.</b> Interactive Leaflet waypoint drawing with Undo, Remove last, Clear, Finish, Edit, Save, and Cancel controls.</td>
<td width="33%"><img src="docs/v4/screenshots/v4-custom-route-assessed-mobile.png" alt="V4 custom route Safety Intelligence assessment showing distance, observed concern, confidence, nearby police/hospitals, and honest warnings" width="100%"><br><b>Safety Intelligence assessment.</b> Snaps segments to the RSG2 street graph where connected (or labels unverified paths honestly) and runs `shared/safetyCore.mjs`.</td>
<td width="33%"><img src="docs/v4/screenshots/v4-compare-with-custom-mobile.png" alt="V4 route comparison screen showing custom user-defined route alongside recommended transit routes" width="100%"><br><b>Side-by-side comparison.</b> Displays the Custom Route card (`User-defined`, no fabricated fares) alongside the deterministic corridor options.</td>
</tr>
</table>

### Testing and verification

All checks below ran on the current workspace after OnePass integration:

| Check | Command | Verified Result |
|---|---|---|
| **ESLint** | `cd web && npm run lint` | **Passed** (`0` errors, `0` warnings) |
| **TypeScript** | `cd web && npm run typecheck` | **Passed** (`tsc --noEmit` clean) |
| **Unit & Parity tests** | `cd web && npm test` | **83 / 83 passed** (`parity.test.ts`: 42, `sosService.test.ts`: 8, `authStore.test.ts`: 7, `booking.test.ts`: 7, `customRoute.test.ts`: 7, `geometry.test.ts`: 4, `lifecycle.test.ts`: 4, `engine.test.ts`: 4) |
| **Production build** | `cd web && npm run build` | **Passed** (`dist/` + `dist/sw.js`) |
| **Playwright E2E & Responsive** | `cd web && npx playwright test --project=chromium` | **31 / 31 passed** in Chromium (`v4-features`: 3, `responsive`: 11, `journey`: 2, `planner`: 7, `safety-platform`: 2, `safety-intelligence`: 2, `demos`: 2, `onepass`: 2; includes WCAG 2.1 AA checks) |
| **Safety API** | `cd server && npm test` | **2 / 2** API tests passed |
| **Accessibility** | `@axe-core/playwright` (`planner.spec.ts`, `v4-features.spec.ts`, `safety-intelligence.spec.ts`, `onepass.spec.ts`) | **0 violations** (WCAG 2.0/2.1 A and AA) |

<details>
<summary><b>Reference: Project layout, Vercel deployment, Android build, and optional Supabase</b></summary>

### Project layout

```text
Raasta/
├── README.md
├── .gitignore
├── web/                              React 19 + TypeScript + Vite + Leaflet V3 web platform
│   ├── src/
│   │   ├── booking/                  Raasta OnePass booking engine, providers, storage, summary, & Journey Pass
│   │   ├── engine/                   Deterministic planner, ranker, recovery, RSG2 Web Worker
│   │   ├── safety-intelligence/      8-layer safety map, route comparison, & Safety Intelligence hub
│   │   ├── safety-platform/          Community report lifecycle, storage provider, types
│   │   ├── data/safety/              Generated Pune sectors, emergency POIs, & NCRB context JSON
│   │   ├── demos/                    11 interactive SafeRoute demonstration scenarios
│   │   └── i18n/                     English, Marathi, and Hindi UI translations
│   ├── scripts/                      Revisioned Service Worker generator
│   ├── tests/                        Playwright E2E, responsive, accessibility, and demo specs
│   ├── vercel.json                   CSP headers and SPA rewrites
│   └── .env.example                  Optional Supabase & Safety API public env placeholders
├── server/                           Optional Node.js Safety Intelligence HTTP API & tests
├── shared/                           Shared deterministic 6-factor scoring core (safetyCore.mjs)
├── app/                              Native Android Kotlin + Jetpack Compose + OSMDroid app
│   └── app/src/main/assets/          Shared corridor.json, street_graph.bin, route_geometry.json, crime_zones.json
├── supabase/migrations/              Optional PostgreSQL + PostGIS + Row-Level Security schemas
├── tools/                            Python builders for corridor, street safety, safety grid, and geometry validation
├── docs/
│   ├── brand/                        Official banner, workflow diagram, and Raasta logos
│   ├── screenshots/                  Fresh V3 web, mobile, Insights, and Android reference captures
│   ├── architecture/                 Consolidated system architecture and data/geometry specs
│   ├── development/                  Setup, Vercel deployment, and verification summaries
│   ├── web/algorithm-parity.tsv      Shared Kotlin/TypeScript parity fixture (imported by both test suites)
│   └── archive/                      Historical Phase I, refinement, and Phase III reports
├── video/raasta_reel.mp4             Demonstration video reel
└── PPT and Rules and Regulation/     Problem brief, slide templates, and V3 presentation assets
```

### Vercel monorepo settings

1. Import the repository into Vercel and set **Root Directory** to `web`.
2. Enable **Include source files outside of the Root Directory in the Build Step** so Vite can resolve `@raasta-assets` (`../app/app/src/main/assets`).
3. Keep `Install Command: npm ci`, `Build Command: npm run build`, and `Output Directory: dist` (defined in `web/vercel.json`).
4. Optional connected mode: apply `supabase/migrations/001_saferoute_schema.sql` to a Supabase project and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never use a `service_role` key).

### Android build (requires Android SDK + JDK 25)

```powershell
cd app
.\gradlew.bat :app:testDebugUnitTest
.\gradlew.bat :app:assembleDebug
```

See [`docs/development/SETUP_AND_DEPLOYMENT.md`](docs/development/SETUP_AND_DEPLOYMENT.md) and [`docs/development/TESTING_AND_VERIFICATION.md`](docs/development/TESTING_AND_VERIFICATION.md) for full instructions.

</details>

## Sources

**Project documentation**

1. SafeRoute problem brief (*Women, Safety & Public Spaces*): [`Nerds_Room_Impact_Driven_Hackathon_PS-1.pdf`](PPT%20and%20Rules%20and%20Regulation/Official%20hackathon%20resources/Nerds_Room_Impact_Driven_Hackathon_PS-1.pdf)
2. Consolidated system architecture & routing formulas: [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md)
3. Data provenance, OSRM reconstruction, & geometry classification: [`docs/architecture/DATA_AND_GEOMETRY.md`](docs/architecture/DATA_AND_GEOMETRY.md)
4. Setup, deployment, & verification reports: [`docs/development/SETUP_AND_DEPLOYMENT.md`](docs/development/SETUP_AND_DEPLOYMENT.md) · [`docs/development/TESTING_AND_VERIFICATION.md`](docs/development/TESTING_AND_VERIFICATION.md)

**Transit, fare, and geospatial data**

- **Map data, street network, POIs, and Aqua Line track geometry:** OpenStreetMap contributors (ODbL 1.0), <https://www.openstreetmap.org/copyright> (Aqua Line relation `13916704` and way `1489080775`).
- **Road & pedestrian geometry reconstruction:** Public OSRM routing server, <https://routing.openstreetmap.de/about.html>.
- **PMPML bus timetable snapshot:** Community-built static GTFS feed (`blrtransit.com`), valid `20260819`–`20270215`.
- **Pune Metro Aqua Line fares:** Pune Metro Rail official fare chart, <https://www.punemetrorail.org/fare_chart.aspx>.
- **Pune Metro timing assumptions & line length:** Housing.com secondary summary and Wikipedia Pune Metro reference (`14.66 km`).
- **Auto-rickshaw & PMPML fare references:** Pune RTA 1 September 2026 fare revision (Free Press Journal) and reported 1 June 2025 PMPML distance slabs (Punekar News).

<p align="center"><img src="docs/brand/raasta-logo.svg" alt="Raasta logo" width="52"><br><sub><b>Raasta</b> · Safer Journeys. Stronger Communities.</sub></p>
