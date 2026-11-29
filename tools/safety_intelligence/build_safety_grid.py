"""Build the Pune Safety Intelligence Geospatial Bundle from real OSM + official metadata.

Aggregates the 33,097 real OpenStreetMap street segments and 3,403 real POIs
inside `app/app/src/main/assets/street_graph.bin` into deterministic spatial
grid cells (`safety_segments.json`), emergency facility index
(`emergency_facilities.json`), pedestrian corridors (`pedestrian_corridors.json`),
and official city-level crime context (`crime_statistics.json`).

Usage:
    py -I tools/safety_intelligence/build_safety_grid.py [--city pune] [--live-overpass] [--crime-csv path]
"""

from __future__ import annotations

import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from ingest_crime_stats import build_honest_pune_official_context  # noqa: E402
from ingest_osm import (  # noqa: E402
    extract_emergency_facilities,
    extract_pedestrian_corridors,
    fetch_overpass_lighting,
    haversine_m,
    read_rsg2_snapshot,
)

ROOT = Path(__file__).resolve().parents[2]
WEB_DATA_OUT = ROOT / "web" / "src" / "data" / "safety"

WALKABLE_FRIENDLY_CLASSES = {5, 6, 8, 9}  # residential, living_street, pedestrian, footway
ARTERIAL_CLASSES = {0, 1, 2, 3}  # trunk, primary, secondary, tertiary


def assign_corridor_area(lat: float, lon: float, areas: list[dict[str, Any]]) -> dict[str, Any] | None:
    best: dict[str, Any] | None = None
    best_dist = float("inf")
    for area in areas:
        d = haversine_m(lat, lon, area["lat"], area["lon"])
        if d <= area["radiusM"] and d < best_dist:
            best = area
            best_dist = d
    return best


def build_grid_segments(
    city: dict[str, Any],
    snapshot: dict[str, Any],
    facilities: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    cell_m = city.get("gridCellMetres", 550)
    mid_lat = (city["bbox"][0] + city["bbox"][2]) / 2.0
    lat_step = cell_m / 111_320.0
    lon_step = lat_step / math.cos(math.radians(mid_lat))

    nodes = snapshot["nodes"]
    edges = snapshot["edges"]
    pois = snapshot["pois"]

    cells: dict[tuple[int, int], dict[str, Any]] = defaultdict(
        lambda: {
            "edgeCount": 0,
            "totalLengthM": 0.0,
            "walkLengthM": 0.0,
            "pedestrianLengthM": 0.0,
            "arterialLengthM": 0.0,
            "dayActivitySum": 0.0,
            "nightActivitySum": 0.0,
            "cameras": 0,
            "lateHelpEdges": 0,
            "transitEdges": 0,
            "latSum": 0.0,
            "lonSum": 0.0,
            "poiCount": 0,
            "nightPoiCount": 0,
            "dayPoiCount": 0,
        }
    )

    for edge in edges:
        a = nodes[edge["a"]]
        b = nodes[edge["b"]]
        mlat = (a[0] + b[0]) / 2.0
        mlon = (a[1] + b[1]) / 2.0
        cx = math.floor(mlon / lon_step)
        cy = math.floor(mlat / lat_step)
        cell = cells[(cx, cy)]
        length = edge["lengthM"]
        cell["edgeCount"] += 1
        cell["totalLengthM"] += length
        if edge["walkable"]:
            cell["walkLengthM"] += length
        if edge["roadClassIdx"] in (8, 9, 6):
            cell["pedestrianLengthM"] += length
        if edge["roadClassIdx"] in ARTERIAL_CLASSES:
            cell["arterialLengthM"] += length
        # Average daytime (08..19) vs nighttime (20..04) mapped open places along segments
        day_avg = sum(edge["openByHour"][8:20]) / 12.0
        night_avg = (sum(edge["openByHour"][20:24]) + sum(edge["openByHour"][0:5])) / 9.0
        cell["dayActivitySum"] += day_avg * length
        cell["nightActivitySum"] += night_avg * length
        cell["cameras"] += edge["cameras"]
        if edge["lateHelp"] > 0:
            cell["lateHelpEdges"] += 1
        if edge["transit"] > 0:
            cell["transitEdges"] += 1
        cell["latSum"] += mlat
        cell["lonSum"] += mlon

    for poi in pois:
        cx = math.floor(poi["lon"] / lon_step)
        cy = math.floor(poi["lat"] / lat_step)
        if (cx, cy) not in cells:
            continue
        cell = cells[(cx, cy)]
        cell["poiCount"] += 1
        mask = poi["hourMask"]
        if any((mask >> h) & 1 for h in range(9, 19)):
            cell["dayPoiCount"] += 1
        if any((mask >> h) & 1 for h in (21, 22, 23, 0, 1)):
            cell["nightPoiCount"] += 1

    segments: list[dict[str, Any]] = []
    for (cx, cy), cell in sorted(cells.items()):
        if cell["edgeCount"] < 5 or cell["totalLengthM"] < 250:
            continue
        south = round(cy * lat_step, 6)
        north = round((cy + 1) * lat_step, 6)
        west = round(cx * lon_step, 6)
        east = round((cx + 1) * lon_step, 6)
        clat = round((south + north) / 2.0, 6)
        clon = round((west + east) / 2.0, 6)

        nearest_police_m: float | None = None
        nearest_medical_m: float | None = None
        nearby_emergency_count = 0
        for fac in facilities:
            d = haversine_m(clat, clon, fac["lat"], fac["lon"])
            if fac["kind"] == "police":
                if nearest_police_m is None or d < nearest_police_m:
                    nearest_police_m = d
            if fac["kind"] in ("hospital", "clinic"):
                if nearest_medical_m is None or d < nearest_medical_m:
                    nearest_medical_m = d
            if d <= 1200 and fac["kind"] in ("police", "hospital", "clinic", "pharmacy"):
                nearby_emergency_count += 1

        area_match = assign_corridor_area(clat, clon, city["corridorAreas"])
        total_len = cell["totalLengthM"]
        ped_ratio = round(min(1.0, (cell["pedestrianLengthM"] + 0.35 * cell["arterialLengthM"]) / total_len), 3)
        walk_coverage = round(min(1.0, cell["walkLengthM"] / total_len), 3)

        segments.append(
            {
                "id": f"seg-{cx}-{cy}",
                "areaId": area_match["id"] if area_match else f"grid-{cx}-{cy}",
                "name": area_match["label"] if area_match else f"Pune Corridor Sector ({clat:.3f}, {clon:.3f})",
                "corridorTagged": area_match is not None,
                "center": {"lat": clat, "lon": clon},
                "bounds": [[south, west], [north, east]],
                "metrics": {
                    "streetSegments": cell["edgeCount"],
                    "roadLengthM": round(total_len),
                    "walkableShare": walk_coverage,
                    "pedestrianInfraRatio": ped_ratio,
                    "mappedPois": cell["poiCount"],
                    "dayOpenPois": cell["dayPoiCount"],
                    "nightOpenPois": cell["nightPoiCount"],
                    "avgDayActivity": round(cell["dayActivitySum"] / total_len, 2),
                    "avgNightActivity": round(cell["nightActivitySum"] / total_len, 2),
                    "mappedCameras": cell["cameras"],
                    "transitSegments": cell["transitEdges"],
                    "lateHelpSegments": cell["lateHelpEdges"],
                    "nearestPoliceM": round(nearest_police_m) if nearest_police_m is not None else None,
                    "nearestMedicalM": round(nearest_medical_m) if nearest_medical_m is not None else None,
                    "emergencyFacilitiesWithin1200m": nearby_emergency_count,
                    "litTagCoveragePct": None,
                    "streetLampCount": None,
                    "lightingDataStatus": "UNAVAILABLE_IN_SNAPSHOT",
                },
            }
        )

    return segments


def main() -> None:
    city_path = SCRIPT_DIR / "cities" / "pune.json"
    city = json.loads(city_path.read_text(encoding="utf-8"))
    snapshot = read_rsg2_snapshot()

    live = "--live-overpass" in sys.argv
    overpass_res = fetch_overpass_lighting(city["bbox"]) if live else None

    facilities_bundle = extract_emergency_facilities(snapshot, overpass_res)
    pedestrian_bundle = extract_pedestrian_corridors(snapshot)
    segments = build_grid_segments(city, snapshot, facilities_bundle["facilities"])

    crime_csv: Path | None = None
    if "--crime-csv" in sys.argv:
        idx = sys.argv.index("--crime-csv")
        if idx + 1 < len(sys.argv):
            crime_csv = Path(sys.argv[idx + 1])
    crime_bundle = build_honest_pune_official_context(crime_csv)

    WEB_DATA_OUT.mkdir(parents=True, exist_ok=True)
    segments_payload = {
        "schemaVersion": "1.0",
        "city": city,
        "generatedOn": snapshot["meta"]["generatedOn"],
        "sources": snapshot["meta"]["sources"],
        "segmentCount": len(segments),
        "segments": segments,
    }
    (WEB_DATA_OUT / "safety_segments.json").write_text(
        json.dumps(segments_payload, separators=(",", ":")), encoding="utf-8"
    )
    (WEB_DATA_OUT / "emergency_facilities.json").write_text(
        json.dumps(facilities_bundle, separators=(",", ":")), encoding="utf-8"
    )
    (WEB_DATA_OUT / "pedestrian_corridors.json").write_text(
        json.dumps(pedestrian_bundle, separators=(",", ":")), encoding="utf-8"
    )
    (WEB_DATA_OUT / "crime_statistics.json").write_text(
        json.dumps(crime_bundle, indent=2) + "\n", encoding="utf-8"
    )

    print(
        f"Built Pune Safety Intelligence bundle in {WEB_DATA_OUT.relative_to(ROOT)}: "
        f"{len(segments)} grid segments, {len(facilities_bundle['facilities'])} emergency facilities, "
        f"{pedestrian_bundle['renderedSegments']} pedestrian segments."
    )


if __name__ == "__main__":
    main()
