"""Automated geospatial validation for Raasta's bundled route geometry.

Validates:
  * Valid finite lat/lon inside Pune corridor bounds
  * Non-zero geometry & no consecutive duplicate points
  * Endpoint alignment against corridor.json places (per route for bus bays)
  * Ordered waypoint consistency & route direction (GTFS stops & Aqua Line stations)
  * Segment continuity (no unexpected geographic jumps)
  * Distance consistency against corridor.json
  * Complete leg coverage for every supported origin, destination, and recovery point

Usage:
    python -I tools/geometry/validate_geometry.py
"""

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "app" / "app" / "src" / "main" / "assets"
CORRIDOR_PATH = ASSETS / "corridor.json"
GEOM_PATH = ASSETS / "route_geometry.json"
SOURCES_PATH = ASSETS / "geometry_sources.json"

MIN_LAT, MAX_LAT = 18.45, 18.62
MIN_LON, MAX_LON = 73.78, 73.99

VALID_CLASSIFICATIONS = {
    "SOURCE_PROVIDED",
    "NETWORK_RECONSTRUCTED",
    "APPROXIMATE",
    "SCHEMATIC",
    "UNAVAILABLE",
}


def haversine_m(a: list[float], b: list[float]) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = math.radians(b[0] - a[0]), math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, h)))


def point_to_segment_m(p: list[float], a: list[float], b: list[float]) -> tuple[float, float]:
    """Returns (perpendicular_distance_m, fraction_along_ab)."""
    cos_lat = math.cos(math.radians(p[0]))
    kx = 111_320.0 * cos_lat
    ky = 111_320.0
    ax, ay = (a[1] - p[1]) * kx, (a[0] - p[0]) * ky
    bx, by = (b[1] - p[1]) * kx, (b[0] - p[0]) * ky
    dx, dy = bx - ax, by - ay
    if dx == 0.0 and dy == 0.0:
        return math.hypot(ax, ay), 0.0
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy), t


def point_to_polyline_progress_m(pt: list[float], poly: list[list[float]]) -> tuple[float, float]:
    """Returns (min_distance_to_any_segment_m, cumulative_distance_at_closest_projection_m)."""
    cum = 0.0
    best_d = float("inf")
    best_cum = 0.0
    for i in range(len(poly) - 1):
        seg_len = haversine_m(poly[i], poly[i + 1])
        d, t = point_to_segment_m(pt, poly[i], poly[i + 1])
        if d < best_d:
            best_d = d
            best_cum = cum + seg_len * t
        cum += seg_len
    return best_d, best_cum


def main() -> int:
    corridor = json.loads(CORRIDOR_PATH.read_text(encoding="utf-8"))
    bundle = json.loads(GEOM_PATH.read_text(encoding="utf-8"))
    sources = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))

    errors: list[str] = []
    warnings: list[str] = []
    segments = bundle.get("segments", {})
    details = sources.get("segmentDetails", {})
    known_sources = {s["id"] for s in sources.get("sources", [])}

    station_coords = {s["name"]: [s["lat"], s["lon"]] for s in corridor["metro"]["stations"]}
    dest_coords = {d["name"]: [d["lat"], d["lon"]] for d in corridor["destinations"]}
    origin_coords = {o["name"]: [o["lat"], o["lon"]] for o in corridor["origins"]}
    rp_coords = {r["name"]: [r["lat"], r["lon"]] for r in corridor["recoveryPoints"]}
    bus_stop_coords: dict[tuple[str, str], list[float]] = {}
    stop_coords: dict[str, list[float]] = {}
    for o in corridor["origins"]:
        for acc in o["accessToMetro"]:
            if acc["type"] == "bus":
                bs, al = acc["boardStop"], acc["alightStop"]
                bus_stop_coords[(acc["route"], bs["name"])] = [bs["lat"], bs["lon"]]
                bus_stop_coords[(acc["route"], al["name"])] = [al["lat"], al["lon"]]
                stop_coords[bs["name"]] = [bs["lat"], bs["lon"]]
                stop_coords.setdefault(al["name"], [al["lat"], al["lon"]])

    transfer = corridor["metro"]["transferStation"]
    transfer_pt = station_coords[transfer]
    stop_coords[f"{transfer} Metro"] = transfer_pt
    stop_coords[f"{transfer} Metro platform"] = transfer_pt

    def expected_endpoint(mode: str, route: str, name: str, is_from: bool) -> list[float] | None:
        if mode == "METRO":
            return station_coords.get(name)
        if mode == "BUS":
            return bus_stop_coords.get((route, name)) or stop_coords.get(name)
        if mode == "WALK" and not is_from and name in dest_coords:
            return dest_coords[name]
        if mode == "WALK" and is_from and name in station_coords and name not in origin_coords and name not in rp_coords:
            return station_coords[name]
        if mode == "AUTO" and not is_from and name in dest_coords:
            return dest_coords[name]
        return origin_coords.get(name) or rp_coords.get(name) or stop_coords.get(name) or dest_coords.get(name) or station_coords.get(name)

    for key, seg in segments.items():
        pts = seg.get("points", [])
        cls = seg.get("classification")
        mode = seg.get("mode")
        route = seg.get("route", "")
        meta = details.get(key, {})

        if cls not in VALID_CLASSIFICATIONS:
            errors.append(f"{key}: invalid classification {cls}")
        if seg.get("sourceId") not in known_sources:
            errors.append(f"{key}: unknown sourceId {seg.get('sourceId')}")
        if not isinstance(pts, list) or len(pts) < 2:
            if not (seg["from"] == f"{transfer} Metro" and seg["to"] == f"{transfer} Metro platform"):
                errors.append(f"{key}: fewer than 2 points")
            continue

        max_jump = 0.0
        total_len = 0.0
        for i, p in enumerate(pts):
            lat, lon = p
            if not (math.isfinite(lat) and math.isfinite(lon) and MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON):
                errors.append(f"{key}: out-of-bounds point [{lat}, {lon}]")
            if i > 0:
                if pts[i - 1][0] == lat and pts[i - 1][1] == lon:
                    errors.append(f"{key}: duplicate consecutive point at index {i}")
                d = haversine_m(pts[i - 1], p)
                total_len += d
                max_jump = max(max_jump, d)

        if max_jump > 1000:
            errors.append(f"{key}: suspicious jump {max_jump:.0f} m")
        if total_len <= 0 and seg["from"] != f"{transfer} Metro":
            errors.append(f"{key}: zero-length geometry")

        exp_from = expected_endpoint(mode, route, seg["from"], True)
        exp_to = expected_endpoint(mode, route, seg["to"], False)
        if exp_from and haversine_m(exp_from, pts[0]) > 75:
            errors.append(f"{key}: start misaligned by {haversine_m(exp_from, pts[0]):.1f} m")
        if exp_to and haversine_m(exp_to, pts[-1]) > 75:
            errors.append(f"{key}: end misaligned by {haversine_m(exp_to, pts[-1]):.1f} m")

        exp_m = meta.get("expectedM")
        if exp_m and exp_m > 150:
            ratio = total_len / exp_m
            max_ratio = 1.45 if mode == "BUS" else 1.25
            if ratio < 0.75 or ratio > max_ratio:
                warnings.append(f"{key}: geometry {total_len:.0f} m vs expected {exp_m:.0f} m (ratio={ratio:.2f})")

        if mode == "METRO":
            stations_list = corridor["metro"]["stations"]
            i0 = next(i for i, s in enumerate(stations_list) if s["name"] == seg["from"])
            i1 = next(i for i, s in enumerate(stations_list) if s["name"] == seg["to"])
            ordered = stations_list[i0 : i1 + 1] if i0 <= i1 else list(reversed(stations_list[i1 : i0 + 1]))
            prev_prog = -1.0
            for st in ordered:
                d_m, prog = point_to_polyline_progress_m([st["lat"], st["lon"]], pts)
                if d_m > 80:
                    errors.append(f"{key}: station {st['name']} is {d_m:.1f} m from track")
                if prog < prev_prog - 10:
                    errors.append(f"{key}: station {st['name']} order reversed along track ({prog:.0f} < {prev_prog:.0f})")
                prev_prog = prog

        if mode == "BUS":
            stop_names = meta.get("allStopNames", [])
            stop_pts = meta.get("allStopCoords", [])
            prev_prog = -1.0
            for sname, spt in zip(stop_names, stop_pts):
                d_m, prog = point_to_polyline_progress_m(spt, pts)
                if d_m > 150:
                    warnings.append(f"{key}: GTFS stop {sname} is {d_m:.0f} m from reconstructed road path")
                if prog < prev_prog - 100:
                    errors.append(f"{key}: GTFS stop {sname} order reversed ({prog:.0f} < {prev_prog:.0f})")
                prev_prog = prog

    required_keys: list[str] = []
    for o in corridor["origins"]:
        for acc in o["accessToMetro"]:
            if acc["type"] == "bus":
                required_keys.append(f"BUS|{acc['route']}|{acc['boardStop']['name']}|{acc['alightStop']['name']}")
                if acc["walkToStopM"] > 0:
                    required_keys.append(f"WALK||{o['name']}|{acc['boardStop']['name']}")
                required_keys.append(f"WALK||{acc['alightStop']['name']}|{transfer} Metro platform")
            else:
                required_keys.append(f"AUTO||{o['name']}|{transfer} Metro")
                required_keys.append(f"WALK||{transfer} Metro|{transfer} Metro platform")
    for d in corridor["destinations"]:
        required_keys.append(f"METRO|{corridor['metro']['line']}|{transfer}|{d['metroStation']}")
        required_keys.append(f"WALK||{d['metroStation']}|{d['name']}")
        required_keys.append(f"AUTO||{transfer} Metro|{d['name']}")
    for ad in corridor["autoDirect"]:
        o = next(x for x in corridor["origins"] if x["id"] == ad["origin"])
        d = next(x for x in corridor["destinations"] if x["id"] == ad["destination"])
        required_keys.append(f"AUTO||{o['name']}|{d['name']}")
    for rp in corridor["recoveryPoints"]:
        for w in rp["walksToStops"]:
            if w["m"] > 0:
                required_keys.append(f"WALK||{rp['name']}|{w['to']}")
        required_keys.append(f"AUTO||{rp['name']}|{transfer} Metro")
        for ad in rp["autoToDestinations"]:
            d = next(x for x in corridor["destinations"] if x["id"] == ad["destination"])
            required_keys.append(f"AUTO||{rp['name']}|{d['name']}")

    for rk in sorted(set(required_keys)):
        if rk not in segments:
            errors.append(f"Missing required geometry key: {rk}")

    print(f"Validated {len(segments)} segments ({len(set(required_keys))} required keys checked).")
    if warnings:
        print(f"Warnings ({len(warnings)}):")
        for w in warnings:
            print("  WARN:", w)
    if errors:
        print(f"Errors ({len(errors)}):")
        for e in errors:
            print("  ERR:", e)
        return 1
    print("ALL GEOMETRY VALIDATION CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
