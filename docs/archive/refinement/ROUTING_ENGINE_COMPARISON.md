# Routing Engine & Data Architecture Comparison

| Option | Pedestrian & Driving | Transit Geometry | Local / Offline | Licensing & Cost | Vercel Static Compatibility | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **Build-time OSRM + OSM Relation + GTFS + Local `street_graph.bin` (Selected)** | OSRM `foot`/`car` at build time + `street_graph.bin` Web Worker for safety-aware variants | OSM `relation/13916704` (`railway=subway`) + GTFS `stop_times.txt` constrained road reconstruction | 100% offline bundled (`route_geometry.json`, `street_graph.bin`, `corridor.json`) | Open data (OSM ODbL 1.0, public GTFS); $0 | Native static Vite build; no backend | **Selected** |
| Runtime public OSRM API calls | Good when online | No metro track or GTFS bus stop constraint | Fails offline or under rate limits | Public server rate-limited | Breaks offline resilience | Rejected for runtime |
| Valhalla / GraphHopper self-hosted | Excellent multimodal | Requires large memory/server | Needs dedicated backend server | Open source, hosting cost | Violates static Vercel constraint | Rejected |
| Pure `street_graph.bin` for all legs | Good inside Kharadi–Kothrud bbox; misses long/dual-carriageway nuance without bus stop constraints | No rail layer in `RSG2` | Offline | OSM ODbL 1.0 | Compatible | Retained for safety-aware comparison & nearby help |
| Paid Google Maps / Mapbox Directions | High quality | Paid APIs | No offline bundling allowed | Paid keys/ToS restrictions | Not permitted | Rejected |

## Selected Architecture
- **Deterministic planning & safety scoring**: Unchanged `corridor.json` + `street_graph.bin` (preserving 100% Kotlin-to-TypeScript parity).
- **Precomputed validated route geometry (`route_geometry.json` + `geometry_sources.json`)**: Built reproducibly via `tools/geometry/build_route_geometry.py`, validated by `tools/geometry/validate_geometry.py`, and shared between Web (`web/src/engine/route-geometry.ts`) and Android (`app/.../map/RouteShapes.kt`).
