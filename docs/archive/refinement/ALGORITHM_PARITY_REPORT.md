# Algorithm Parity Report (Phase II)

- **Shared fixture**: `docs/web/algorithm-parity.tsv` (`37` Kotlin reference scenarios covering `plan`, `recoverFromStop`, `recoverAtTransfer`, `StreetRouting.analyse`, and `activityHeatSpots`).
- **Web parity suite (`web/src/engine/parity.test.ts`)**: `42 / 42` tests passing (all `37` shared Kotlin scenarios + `5` fare/recovery/one-way/corrupt-graph boundary checks).
- **Web geometry suite (`web/src/engine/geometry.test.ts`)**: `4 / 4` tests passing (100% corridor & recovery leg coverage, `Deccan Gymkhana` / `Anand Nagar` station-vs-destination disambiguation, polyline distance interpolation, and classification metadata).
- **Android alignment**: Updated `app/app/src/main/java/com/raasta/app/map/{Geo.kt,RouteShapes.kt}`, `TripViewModel.kt`, and `JourneyMap.kt` so Android also consumes the shared `assets/route_geometry.json` and resolves station vs destination coordinates identically.
- **Android SDK host limitation**: On this Windows host (`ANDROID_HOME` unset, no `app/local.properties`), `.\gradlew.bat :app:testDebugUnitTest` exited at configuration with `SDK location not found`. Kotlin edits were manually checked against `JourneyFlowTest.kt` and `JourneySafetyTest.kt` signatures and await CI/local Android SDK execution.
