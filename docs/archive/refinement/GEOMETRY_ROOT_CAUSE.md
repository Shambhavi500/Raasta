# Geographical Root-Cause Analysis

## Summary
Leaflet was never responsible for inaccurate route rendering; it faithfully rendered the coordinate arrays supplied to it. Every visual inaccuracy traced back to missing or collapsed coordinate geometry upstream:

1. **Missing Bus Shapes**: `pmpml_gtfs.zip` (`shapes.txt`) stores only stop-to-stop chords (`80` points for 41 stops on 234; `94` points for 48 stops on 235), and the runtime street router explicitly ignored `leg.mode === 'BUS'`. Result: `[from, to]` 2-point chords across Kharadi.
2. **Station-to-Station Metro Chords**: `corridor.json` stored only the 16 station coordinates, not track curvature between stations.
3. **Name Collision (`Deccan Gymkhana`, `Anand Nagar`)**: Sharing one lookup table for Metro stations and destinations caused the last-mile walk from Deccan Gymkhana Metro to Deccan Gymkhana to compute a 0 m chord, and Anand Nagar's 40 m station-to-destination distance fell under `street-routing.ts`'s 60 m minimum threshold.
4. **Async-Only & `safetyAware`-Gated Geometry**: Runtime Web Worker routing ran only on demand, leaving unselected alternatives and offline/initial renders on straight-line fallbacks.
5. **Dual-Carriageway Bus Snapping**: Naive multi-waypoint OSRM routing through raw GTFS stop coordinates triggered up to 3 km U-turn detours at divided highways (`Rakshak Nagar`, `Viman Nagar Corner`, `5 Wa Mile`, `Tata Guardroom`, `Ramwadi Metro Station`), corrected in `tools/geometry/build_route_geometry.py`.
