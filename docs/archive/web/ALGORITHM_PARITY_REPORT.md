# Journey-planning parity

The browser planner imports Android’s `corridor.json` and `street_graph.bin` directly. A data update therefore reaches both builds from one source. The web engine lives in `web/src/engine/`. It calculates journeys and fare locally. A Web Worker loads the graph on demand and performs street routing, which keeps graph parsing and Dijkstra’s searches off the UI thread.

| Behaviour | Web implementation and evidence |
| --- | --- |
| Feasibility and waiting | The same transit candidates, boarding windows, timetable/estimated waits, Metro headways, late-service cautions and 90-minute comparison filter. Shared fixtures exercise every origin/destination at 09:00, 21:15 and 23:30. |
| Fares and time | The same distance slabs, published Metro fare, pickup assumptions, meter estimate and night surcharge. The shared fixture compares every leg’s fare, wait, travel time, distance and time/fare basis. |
| Scoring and trade-offs | The same per-goal weights, averages, extra walking weight, report penalties, uncertainty, highlights and trade-off thresholds. Candidate order and all round-to-integer values must match exactly. Floating-point scores are compared to 10 decimal places. The fixture compares the number of trade-offs and the browser uses its own wording. |
| Disruption recovery | Shared tests cover nearest valid boarding points, skipping the bus that just failed, waiting versus switching, a missed Metro and an unavailable Metro. Simulation tests cover boarding confirmation, in-vehicle recovery constraints and fares paid before a reroute. |
| Street routing and activity | Both apps honor edge access flags and driving one-way flags, snap within 300 m and use the same time-dependent mapped activity model. The same detour caps and timetable checks apply. Kotlin fixture results match both street scores, leg retiming, fare, walking distances and shape point counts for each candidate at 09:00 and 21:15. Heatmap tests verify the number of cells, open places, and sample cell coordinates and intensity for both times. |

## Example verified outputs

At 09:00 from World Trade Center to Vanaj Corner, the time preference ranks Auto + Metro first at 64 minutes and ₹154. Bus 235 + Metro is the lowest-fare candidate at ₹40 and 77 minutes, including 16 minutes of total waiting and 955 m of walking. The bus leaves the mapped Kharadi Gaon boarding stop at 09:20. At 09:20 in missed-bus recovery, the next timetable departure for that same stop is 09:30. For the late evening missed-bus case at 21:50, the best balanced alternative arrives 15 minutes sooner and costs ₹101 more than waiting for the failed route.

## Modelling and browser differences

- Browser “Leave now” uses Pune time, and displays next-day arrivals with a day offset. Published and estimated schedule values remain snapshot data.
- Both apps exclude the bundled synthetic crime polygons from scoring. Street activity scores describe mapped road types, estimated opening hours and nearby mapped help indicators. They carry no claim about personal safety, crime, street lighting or live conditions. Approximate counts can include the same place on adjoining streets. Mapped activity uses the simulated hour and estimates from the bundle.
- The web map uses graph paths for supported street legs and station sequences for Metro. Bus geometry and street legs unsupported by the graph use labelled schematic segments. The browser does not call a public road-routing service.
- Report penalties apply only after the local reviewer action. The evidence and data-check panels identify the local demo scope. Browser persistence, refresh recovery, optional installation and map tile availability are covered separately in the web test results.
- The recovery UI can surface several estimated-open places from the same graph, with the Android nearest-help ordering applied first. Operating hours are inferred from the bundle and can be wrong.

## Reproduction

Run the Android reference and browser comparison from the repository root.

```powershell
Push-Location app
.\gradlew.bat :app:testDebugUnitTest --tests com.raasta.app.planner.WebParityTest
Pop-Location
Push-Location web
npm ci
npm test
Pop-Location
```

`algorithm-parity.tsv` contains outputs from Gradle running the production Kotlin planner through `WebParityTest.kt`. The browser suite consumes the same fixture. To regenerate after an intentional model or data change, run the Android test with the environment variable `RAASTA_REGENERATE_PARITY=1` and the Gradle flag `--rerun`. Review the resulting fixture diff alongside the source change before accepting it.

During implementation Gradle passed 57 Android unit tests and assembled the debug APK. Vitest passed 42 engine tests, including 37 Kotlin parity scenarios. The street graph tests use the original Android asset to check routing in both languages.

A Playwright worker smoke check exercised Chromium, Firefox and WebKit with the graph available and with its request blocked. With the graph available, all three returned the expected score of 53, 43 points for the first walking leg and five mapped places. Blocking the graph left the ₹40 base fare intact and reported street data unavailable. On the local Windows test host, the first worker analysis and nearby lookup took 63–94 ms in the Vite development server. This timing excludes app startup and public map tiles.
