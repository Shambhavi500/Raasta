# Raasta Phase II — Baseline Audit

## Scope inspected
- Web application (`web/src/`): `App.tsx`, `Planner.tsx`, `Routes.tsx`, `ActiveJourney.tsx`, `MapPanel.tsx`, `LeafletMap.tsx`, `mapGeometry.ts`, `styles.css`, `map.css`, `ui.tsx`, and `web/src/engine/*`.
- Android application (`app/app/src/main/java/com/raasta/app/`): `Geo.kt`, `RouteShapes.kt`, `RaastaMap.kt`, `TripViewModel.kt`, `JourneyMap.kt`, `HomeScreen.kt`, `CompareRoutesScreen.kt`.
- Data builders and bundled assets: `tools/corridor/build_corridor.py`, `tools/safety/build_safety.py`, `app/app/src/main/assets/{corridor.json,street_graph.bin,crime_zones.json}`.
- Baseline screenshots captured with live OpenStreetMap tiles in `docs/refinement/screenshots/before/`.

## Key baseline findings
1. **Geographical inaccuracies on the map**:
   - **Bus legs (`234`, `235`, `METRO SHUTTLE 20`)**: `StreetRouting.routesFor` skipped all legs except `WALK` and `AUTO`, so bus paths fell back to 2-point straight lines cutting diagonally across Kharadi buildings and fields (`before/desktop/compare.png`).
   - **Metro legs (Aqua Line)**: `fallbackPath` connected station coordinates with straight lines, cutting across blocks and the Mula-Mutha river between Kalyani Nagar, Yerwada, Bund Garden, Pune Railway Station, District Court, and Deccan Gymkhana (`before/desktop/compare.png`).
   - **Alternative routes & `safetyAware=false`**: `App.tsx` only analysed `selectedChoice` asynchronously when `safetyAware` was false, leaving alternative routes (`Auto + Metro`, `Auto all the way`) rendered as straight-line chords in `CompareRoutes`.
   - **`Deccan Gymkhana` / `Anand Nagar` name collision**: `geo.ts` and `Geo.kt` overwrote station coordinates with destination coordinates in a single `Map<string, LatLon>`, turning the 306 m walk from Deccan Gymkhana Metro Station to Deccan Gymkhana destination into a 0-meter point and clipping Anand Nagar's 40 m crow distance below the 60 m routing threshold.
2. **Demo coverage**: Only a single text link (`Load the missed-bus demo`) existed at the bottom of the home sheet.
3. **UI information density**: Route cards rendered tags, confidence chips, comparison headings, multi-line trade-off bullets, and cautions simultaneously, leaving limited vertical space on 390×844 mobile screens.
4. **Bottom-sheet and simulation controls**: Mobile bottom sheets lacked 3-state collapse/default/expand controls, and user map pans/zooms were not tracked independently of simulation leg transitions.
