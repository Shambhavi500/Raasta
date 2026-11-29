# Geometry Sources & Validation Report

## Sources (`app/app/src/main/assets/geometry_sources.json`)
1. **`osm_aqua_line`** (`SOURCE_PROVIDED`, HIGH confidence): OpenStreetMap relation `13916704` (*Aqua Line: Ramwadi => Vanaz*) and way `1489080775` (`railway=subway`, 334 track nodes sliced cleanly per station pair). ODbL 1.0.
2. **`pmpml_gtfs_osrm_car`** (`NETWORK_RECONSTRUCTED`, MEDIUM confidence): PMPML static GTFS (`pmpml_gtfs.zip`) ordered stop sequences (`stop_times.txt`) reconstructed on OpenStreetMap roads via OSRM `car`, pruning opposite-carriageway outlier snaps and routing to Ramwadi's westbound Nagar Road bay.
3. **`osrm_foot`** (`NETWORK_RECONSTRUCTED`, MEDIUM confidence): OpenStreetMap pedestrian ways via OSRM `foot` profile for all origin, stop, station, destination, and recovery-point walks.
4. **`osrm_car`** (`NETWORK_RECONSTRUCTED`, MEDIUM confidence): OpenStreetMap drivable road network via OSRM `car` profile for all auto-rickshaw routes, including Ramwadi transfer recovery routes.
5. **`station_entrance`** (`APPROXIMATE`, LOW confidence): 0 m intra-station entrance transition at Ramwadi Metro.

## Validation Results (`tools/geometry/validate_geometry.py`)
- **Total bundled segments**: `67` (`113.1 KB` raw JSON, zero external runtime dependencies).
- **Required corridor keys checked**: `67 / 67` present (`100%` coverage across all origins, destinations, bus routes, metro legs, direct auto, recovery walks, and recovery autos).
- **Checks passed**: Finite corridor bounds, zero consecutive duplicate vertices, zero unexplained jumps (`> 1000 m`), endpoint alignment (`<= 75 m`), Metro station monotonic ordering and perpendicular track distance (`<= 80 m`), GTFS bus stop monotonic ordering, and distance consistency against `corridor.json`.
- **Errors**: `0` · **Warnings**: `0`.
