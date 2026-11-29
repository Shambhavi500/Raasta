# Data Sources, Assumptions, and Route Geometry

Raasta separates every input into sourced static snapshots, deterministic calculations, reconstructed geometry, simulated runtime state, synthetic demonstration layers, and unknown conditions.

## 1. Corridor Snapshot (`app/app/src/main/assets/corridor.json`)

Built on `2026-10-23` by `tools/corridor/build_corridor.py` from recorded sources:

| Dataset | Source | Retrieved | Usage | Known Limitations |
|---|---|---|---|---|
| **Metro fares** | Pune Metro official fare chart (`punemetrorail.org/fare_chart.aspx`) | `2026-10-23` | Station-to-station fares from Ramwadi (`₹10`–`₹30`) | Source chart image is undated |
| **Metro operations** | Secondary timing summary (`housing.com`) + Wikipedia line length (`14.66 km`) | `2026-10-23` | `06:00`–`23:00` window (`lastTrainEarliest: 22:00`), `7.5 min` peak / `10 min` off-peak headway, `30 km/h` assumed speed | Not an official MahaMetro timetable; flags `METRO_LAST_TRAIN_UNCERTAIN` after `22:00` |
| **PMPML bus departures** | Community static GTFS (`rt-bucket.blrtransit.com/rt/control/static/gtfs.zip`, valid `20260819`–`20270215`) | `2026-10-23` | Departures and stop coordinates for routes `234`, `235`, `METRO SHUTTLE 20` | Unofficial snapshot; very few departures listed after `16:00` (triggers `TIMETABLE_ENDS` headway fallback) |
| **PMPML bus fares** | Reported 1 June 2025 revision (Punekar News) | `2026-10-23` | 5 km distance slabs (`₹10`, `₹20`, `₹30`, `₹40`) | Official Marathi press notice not independently verified |
| **Auto-rickshaw fares** | Pune RTA 1 September 2026 revision (Free Press Journal) | `2026-10-23` | `₹30` first `1.5 km`, `₹20/km` thereafter, `+25%` night surcharge (`00:00`–`05:00`) | Vehicle availability, surge/refusals, and live traffic are unknown |
| **Station locations** | OpenStreetMap via Nominatim | `2026-10-23` | Station coordinates along Aqua Line | ODbL attribution required |
| **Corridor distances** | Public OSRM (`routing.openstreetmap.de`) | `2026-10-23` | Walk and car free-flow distances and durations | Computed at build time; not live traffic |

## 2. Offline Street Graph (`app/app/src/main/assets/street_graph.bin`)

Built by `tools/safety/build_safety.py` from OpenStreetMap Overpass API queries (format `RSG2`):
- **Road segments:** ~33,000 directed/undirected edges with road class (`0–9`), walk/drive/one-way flags, per-hour open-place counts (`openByHour[24]`), `allDay`, `lateHelp`, `transit`, and `cameras` counts.
- **Mapped places:** ~3,400 POIs (`SHOP`, `FOOD`, `BANK`, `PHARMACY`, `CLINIC`, `CINEMA`, `MARKETPLACE`, `HOSPITAL`, `FUEL`, `POLICE`, `ATM`, `TRANSIT`).
- **Known coverage gaps:** Only ~10% of OSM places carry explicit `opening_hours` (others use category defaults such as `10:00–22:00` for shops, `08:00–23:00` for food, `24h` for hospitals/fuel/police/ATMs); only 18 `man_made=surveillance` cameras exist in the OSM snapshot; `lit` tags cover ~2% of corridor roads and are excluded from scoring.

## 3. Bundled Route Geometry (`app/app/src/main/assets/route_geometry.json`)

Built (`2026-11-29`) and validated by `tools/geometry/build_route_geometry.py` and `tools/geometry/validate_geometry.py`:
- **67 / 67 required corridor segments** validated with **0 errors, 0 warnings**.
- Provenance classifications recorded in `geometry_sources.json`:
  1. `SOURCE_PROVIDED` (`HIGH`): Pune Metro Aqua Line `railway=subway` track alignment from OSM relation `13916704` and way `1489080775` (334 nodes sliced per station pair).
  2. `NETWORK_RECONSTRUCTED` (`MEDIUM`): PMPML GTFS stop sequences snapped via OSRM `car` (pruning opposite-carriageway snaps), OSRM `foot` walks, and OSRM `car` auto routes.
  3. `APPROXIMATE` (`LOW`): Intra-station Ramwadi entrance connector (`node/11699340657`).
  4. `SCHEMATIC` (runtime fallback): Straight-line station/stop chords when no bundled or graph shape exists.
  5. `UNAVAILABLE`: Unlocatable endpoints.

## 4. Synthetic & Simulated Layers

- **`crime_zones.json`:** 30 synthetic polygons/circles generated with a fixed seed (`generatedOn: 2026-10-24`, `"demo": true`). Excluded from all route ranking on both Android and Web; displayed only when the user enables the explicitly labelled synthetic overlay.
- **Seeded community concerns (`demo-concern-1..3`):** Fictional Pune corridor records (`isSeedDemo: true`) pre-populated in Local Demonstration Mode so reviewers can test corroboration, moderation, resolution, and expiry behavior offline.

## 5. Attribution

- Map tiles, road networks, station coordinates, POI tags, and Aqua Line track geometry: `© OpenStreetMap contributors`, licensed under ODbL 1.0 (<https://www.openstreetmap.org/copyright>).
- PMPML static GTFS snapshot: community-built feed (`blrtransit.com`).
