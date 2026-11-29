# Raasta Route Geometry Pipeline

Builds and validates the precomputed offline route geometry bundled at `app/app/src/main/assets/route_geometry.json` (and source metadata in `geometry_sources.json`), consumed by both the web and Android applications.

## Build

```bash
python -I tools/geometry/build_route_geometry.py
python -I tools/geometry/validate_geometry.py
```

## Classification Hierarchy

Every bundled segment carries an explicit provenance classification:

1. `SOURCE_PROVIDED` — OpenStreetMap `railway=subway` geometry for Pune Metro Aqua Line (relation `13916704` and way `1489080775`).
2. `NETWORK_RECONSTRUCTED` — Road-network reconstruction (OSRM `car` / `foot` on OpenStreetMap ways):
   - Bus routes (`234`, `235`, `METRO SHUTTLE 20`) constrained by ordered PMPML GTFS stop sequences (`stop_times.txt`).
   - Walking paths and auto-rickshaw routes along pedestrian-accessible and drivable roads.
3. `APPROXIMATE` — Short intra-station connectors where boarding and platform share coordinates.
4. `SCHEMATIC` — Straight-line runtime fallback when no bundled or graph shape exists.
5. `UNAVAILABLE` — Unlocatable endpoints.

## Licensing

OpenStreetMap-derived geometry is licensed under ODbL 1.0 (`© OpenStreetMap contributors`). PMPML stop sequences derive from the community-built static GTFS feed (`blrtransit.com`).
