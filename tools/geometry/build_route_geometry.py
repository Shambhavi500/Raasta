"""Build validated, offline-bundled route geometry for Raasta's Pune corridor.

Sources (open, reproducible, build-time):
  * OpenStreetMap relation 13916704 + way 1489080775 (Pune Metro Aqua Line track)
  * PMPML static GTFS stop sequences (tools/corridor/.cache/pmpml_gtfs.zip)
  * OpenStreetMap road & pedestrian routing via OSRM (routing.openstreetmap.de)

Outputs (shared by Android and web):
  * app/app/src/main/assets/route_geometry.json
  * app/app/src/main/assets/geometry_sources.json

Usage:
    python -I tools/geometry/build_route_geometry.py
"""

import csv
import io
import json
import math
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "app" / "app" / "src" / "main" / "assets"
CORRIDOR_PATH = ASSETS / "corridor.json"
OUT_GEOM = ASSETS / "route_geometry.json"
OUT_SOURCES = ASSETS / "geometry_sources.json"
CACHE = Path(__file__).resolve().parent / ".cache"
GTFS_CACHE = ROOT / "tools" / "corridor" / ".cache" / "pmpml_gtfs.zip"
GTFS_URL = "https://rt-bucket.blrtransit.com/rt/control/static/gtfs.zip"
OSRM = "https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/{coords}?overview=full&geometries=geojson"
OSM_REL_URL = "https://api.openstreetmap.org/api/0.6/relation/13916704/full.json"
OSM_RAMWADI_WAY_URL = "https://api.openstreetmap.org/api/0.6/way/1489080775/full.json"
USER_AGENT = "RaastaGeometryBuild/1.0"
TODAY = date.today().isoformat()


def fetch_json(url: str, cache_name: str, timeout: int = 45) -> dict:
    CACHE.mkdir(parents=True, exist_ok=True)
    cached = CACHE / cache_name
    if cached.exists():
        return json.loads(cached.read_text(encoding="utf-8"))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = resp.read().decode("utf-8")
    cached.write_text(text, encoding="utf-8")
    time.sleep(0.35)
    return json.loads(text)


def ensure_gtfs() -> zipfile.ZipFile:
    GTFS_CACHE.parent.mkdir(parents=True, exist_ok=True)
    if not GTFS_CACHE.exists():
        req = urllib.request.Request(GTFS_URL, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=180) as resp:
            GTFS_CACHE.write_bytes(resp.read())
    return zipfile.ZipFile(GTFS_CACHE)


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = math.radians(b[0] - a[0]), math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(min(1.0, h)))


def polyline_length_m(pts: list[tuple[float, float]]) -> float:
    return sum(haversine_m(a, b) for a, b in zip(pts, pts[1:]))


def point_to_segment_m(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    cos_lat = math.cos(math.radians(p[0]))
    kx = 111_320.0 * cos_lat
    ky = 111_320.0
    ax, ay = (a[1] - p[1]) * kx, (a[0] - p[0]) * ky
    bx, by = (b[1] - p[1]) * kx, (b[0] - p[0]) * ky
    dx, dy = bx - ax, by - ay
    if dx == 0.0 and dy == 0.0:
        return math.hypot(ax, ay)
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy)


def simplify_dp(pts: list[tuple[float, float]], tolerance_m: float = 2.0) -> list[tuple[float, float]]:
    if len(pts) <= 2:
        return pts
    dmax = 0.0
    idx = 0
    for i in range(1, len(pts) - 1):
        d = point_to_segment_m(pts[i], pts[0], pts[-1])
        if d > dmax:
            dmax = d
            idx = i
    if dmax > tolerance_m:
        left = simplify_dp(pts[: idx + 1], tolerance_m)
        right = simplify_dp(pts[idx:], tolerance_m)
        return left[:-1] + right
    return [pts[0], pts[-1]]


def dedupe_and_round(pts: list[tuple[float, float]]) -> list[list[float]]:
    out: list[list[float]] = []
    for lat, lon in pts:
        rlat, rlon = round(lat, 6), round(lon, 6)
        if not out or (out[-1][0] != rlat or out[-1][1] != rlon):
            out.append([rlat, rlon])
    return out


def osrm_route(profile: str, waypoints: list[tuple[float, float]], cache_key: str) -> tuple[list[tuple[float, float]], float, list[float]]:
    coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
    url = OSRM.format(profile=profile, coords=coords)
    data = fetch_json(url, f"osrm_{cache_key}.json")
    if data.get("code") != "Ok" or not data.get("routes"):
        raise RuntimeError(f"OSRM {profile} failed for {cache_key}: {data}")
    route = data["routes"][0]
    pts = [(c[1], c[0]) for c in route["geometry"]["coordinates"]]
    leg_dists = [leg["distance"] for leg in route.get("legs", [])]
    return pts, route["distance"], leg_dists


def build_aqua_line_track() -> list[tuple[float, float]]:
    rel_data = fetch_json(OSM_REL_URL, "osm_aqua_13916704.json")
    ram_data = fetch_json(OSM_RAMWADI_WAY_URL, "osm_way_1489080775.json")
    nodes: dict[int, tuple[float, float]] = {}
    ways: dict[int, list[int]] = {}
    for src in (rel_data, ram_data):
        for el in src.get("elements", []):
            if el["type"] == "node":
                nodes[el["id"]] = (el["lat"], el["lon"])
            elif el["type"] == "way" and el.get("tags", {}).get("railway") == "subway":
                ways[el["id"]] = el["nodes"]
    # Ordered chain from Ramwadi (1489080775) -> 1532296306 -> 1532296307 -> 1039564317 (Vanaz)
    ordered_ids = [1489080775, 1532296306, 1532296307, 1039564317]
    track: list[tuple[float, float]] = []
    for wid in ordered_ids:
        wpts = [nodes[nid] for nid in ways[wid]]
        if not track:
            # 1489080775 ends at 18.5574051, 73.9091586 (east of Ramwadi station) and starts at 18.5567271 (shared with 1532296306)
            track.extend(reversed(wpts))
        else:
            if haversine_m(track[-1], wpts[0]) > haversine_m(track[-1], wpts[-1]):
                wpts = list(reversed(wpts))
            if haversine_m(track[-1], wpts[0]) < 1.0:
                track.extend(wpts[1:])
            else:
                track.extend(wpts)
    return track


def nearest_track_index(track: list[tuple[float, float]], pt: tuple[float, float]) -> int:
    return min(range(len(track)), key=lambda i: haversine_m(track[i], pt))


def slice_aqua_track(track: list[tuple[float, float]], a: tuple[float, float], b: tuple[float, float]) -> list[tuple[float, float]]:
    ia = nearest_track_index(track, a)
    ib = nearest_track_index(track, b)
    if ia <= ib:
        seg = track[ia : ib + 1]
    else:
        seg = list(reversed(track[ib : ia + 1]))
    return seg


def build_bus_geometry(
    z: zipfile.ZipFile, route_short: str, board_name: str, alight_name: str,
    board_pt: tuple[float, float], alight_pt: tuple[float, float], expected_km: float, cache_tag: str,
) -> tuple[list[tuple[float, float]], dict]:
    def rows(name: str):
        return csv.DictReader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig"))

    stops = {s["stop_id"]: s for s in rows("stops.txt")}
    routes = {r["route_id"]: r for r in rows("routes.txt")}
    trips = {t["trip_id"]: t for t in rows("trips.txt")}
    matching_rids = {rid for rid, r in routes.items() if r["route_short_name"] == route_short}

    # Find a trip serving board_name before alight_name
    by_trip: dict[str, list[dict]] = {}
    for st in rows("stop_times.txt"):
        if trips[st["trip_id"]]["route_id"] in matching_rids:
            by_trip.setdefault(st["trip_id"], []).append(st)

    best_seq: list[dict] | None = None
    for tid, calls in by_trip.items():
        calls.sort(key=lambda r: int(r["stop_sequence"]))
        names = [stops[r["stop_id"]]["stop_name"] for r in calls]
        if board_name in names and alight_name in names:
            i0 = names.index(board_name)
            i1 = names.index(alight_name)
            if i0 < i1:
                best_seq = calls[i0 : i1 + 1]
                break
    if not best_seq:
        raise RuntimeError(f"No GTFS trip found for bus {route_short}: {board_name} -> {alight_name}")

    # Reconstruct along road network, pruning intermediate stops whose coordinate snaps to the opposite dual-carriageway lane
    kept = list(best_seq)
    pruned_names: list[str] = []
    while len(kept) > 2:
        wps = [(float(stops[r["stop_id"]]["stop_lat"]), float(stops[r["stop_id"]]["stop_lon"])) for r in kept]
        _, _, leg_dists = osrm_route("car", wps, f"{cache_tag}_pass_{len(kept)}")
        worst_idx = None
        worst_ratio = 1.55
        for k, d in enumerate(leg_dists):
            gd = max(80.0, float(kept[k + 1]["shape_dist_traveled"] or 0) - float(kept[k]["shape_dist_traveled"] or 0))
            ratio = d / gd
            if ratio > worst_ratio:
                worst_ratio = ratio
                # Prune intermediate stop (never prune endpoint if an adjacent intermediate can be pruned)
                cand = k + 1 if k + 1 < len(kept) - 1 else k
                if 0 < cand < len(kept) - 1:
                    worst_idx = cand
        if worst_idx is None:
            break
        pruned_names.append(stops[kept[worst_idx]["stop_id"]]["stop_name"])
        kept.pop(worst_idx)

    # Pin exact start/end stop coords from corridor.json, keep kept intermediate stops.
    # For Ramwadi Metro Station, route on-road to the westbound Nagar Road bay (18.556624, 73.908084)
    # so dual-carriageway snapping on the opposite bay doesn't force a U-turn past Ramwadi.
    ramwadi_westbound = (18.556624, 73.908084)
    road_end = ramwadi_westbound if haversine_m(alight_pt, ramwadi_westbound) < 120 else alight_pt
    wps = [board_pt] + [
        (float(stops[r["stop_id"]]["stop_lat"]), float(stops[r["stop_id"]]["stop_lon"]))
        for r in kept[1:-1]
    ] + [road_end]

    # Check if first or last segment still has a massive U-turn (> 1.8x GTFS) due to endpoint stop on dual carriageway
    pts, total_m, leg_dists = osrm_route("car", wps, f"{cache_tag}_wb_final")
    # If the final stop (Ramwadi) vs penultimate stop caused a huge U-turn loop (>1.8km excess), drop penultimate intermediate stop
    while len(wps) > 2 and total_m > expected_km * 1000 * 1.25:
        # Find worst leg and drop adjacent intermediate waypoint
        worst_k = max(range(len(leg_dists)), key=lambda k: leg_dists[k] - (float(kept[k + 1]["shape_dist_traveled"] or 0) - float(kept[k]["shape_dist_traveled"] or 0)))
        cand = worst_k + 1 if worst_k + 1 < len(wps) - 1 else worst_k
        if not (0 < cand < len(wps) - 1):
            break
        pruned_names.append(stops[kept[cand]["stop_id"]]["stop_name"])
        kept.pop(cand)
        wps.pop(cand)
        pts, total_m, leg_dists = osrm_route("car", wps, f"{cache_tag}_wb_trim_{len(wps)}")

    pts = [board_pt] + pts + [alight_pt]
    return pts, {
        "gtfsStopsTotal": len(best_seq),
        "waypointsUsed": len(wps),
        "prunedOppositeCarriagewayStops": pruned_names,
        "allStopNames": [stops[r["stop_id"]]["stop_name"] for r in best_seq],
        "allStopCoords": [[round(float(stops[r["stop_id"]]["stop_lat"]), 6), round(float(stops[r["stop_id"]]["stop_lon"]), 6)] for r in best_seq],
        "osrmDistanceM": round(total_m),
        "expectedRideM": round(expected_km * 1000),
    }


def make_key(mode: str, route: str | None, frm: str, to: str) -> str:
    return f"{mode}|{route or ''}|{frm}|{to}"


def main():
    corridor = json.loads(CORRIDOR_PATH.read_text(encoding="utf-8"))
    z = ensure_gtfs()
    aqua_track = build_aqua_line_track()

    stations = {s["name"]: s for s in corridor["metro"]["stations"]}
    transfer_name = corridor["metro"]["transferStation"]
    transfer = stations[transfer_name]
    transfer_pt = (transfer["lat"], transfer["lon"])
    transfer_label = f"{transfer_name} Metro"
    platform_label = f"{transfer_label} platform"

    segments: dict[str, dict] = {}
    segment_validation_meta: dict[str, dict] = {}
    sources_meta: list[dict] = []

    def add_segment(
        mode: str, route: str | None, frm: str, to: str,
        raw_pts: list[tuple[float, float]], classification: str, source_id: str,
        note: str, expected_m: float | None = None, extra: dict | None = None,
    ):
        key = make_key(mode, route, frm, to)
        if key in segments:
            return
        simplified = simplify_dp(raw_pts, 2.0)
        coords = dedupe_and_round(simplified)
        length_m = round(polyline_length_m([(c[0], c[1]) for c in coords]))
        segments[key] = {
            "mode": mode,
            "route": route or "",
            "from": frm,
            "to": to,
            "classification": classification,
            "sourceId": source_id,
            "lengthM": length_m,
            "points": coords,
        }
        segment_validation_meta[key] = {
            "expectedM": round(expected_m) if expected_m is not None else None,
            "note": note,
            **(extra or {}),
        }

    # 1. Metro segments (OSM Aqua Line railway=subway)
    # Cover Ramwadi -> every destination station (and any reverse / intermediate)
    for dest in corridor["destinations"]:
        st = stations[dest["metroStation"]]
        pts = slice_aqua_track(aqua_track, transfer_pt, (st["lat"], st["lon"]))
        add_segment(
            "METRO", corridor["metro"]["line"], transfer_name, st["name"],
            pts, "SOURCE_PROVIDED", "osm_aqua_line",
            "Pune Metro Aqua Line railway=subway track geometry from OpenStreetMap relation 13916704.",
            expected_m=st["kmFromRamwadi"] * 1000,
        )

    # 2. Bus segments (GTFS stop sequence + OSRM road-network reconstruction)
    bus_seen: set[tuple[str, str, str]] = set()
    for origin in corridor["origins"]:
        for acc in origin["accessToMetro"]:
            if acc["type"] != "bus":
                continue
            b_name = acc["boardStop"]["name"]
            a_name = acc["alightStop"]["name"]
            b_pt = (acc["boardStop"]["lat"], acc["boardStop"]["lon"])
            a_pt = (acc["alightStop"]["lat"], acc["alightStop"]["lon"])
            sig = (acc["route"], b_name, a_name)
            if sig not in bus_seen:
                bus_seen.add(sig)
                tag = f"bus_{acc['route'].replace(' ', '_')}_{b_name.replace(' ', '_')}"
                pts, meta = build_bus_geometry(
                    z, acc["route"], b_name, a_name, b_pt, a_pt, acc["rideKm"], tag,
                )
                add_segment(
                    "BUS", acc["route"], b_name, a_name,
                    pts, "NETWORK_RECONSTRUCTED", "pmpml_gtfs_osrm_car",
                    f"Road-network reconstruction constrained by {meta['gtfsStopsTotal']} ordered PMPML GTFS stops for route {acc['route']}.",
                    expected_m=acc["rideKm"] * 1000,
                    extra=meta,
                )
            # Walk: origin -> boardStop
            if acc["walkToStopM"] > 0:
                op = (origin["lat"], origin["lon"])
                wpts, wm, _ = osrm_route("foot", [op, b_pt], f"walk_{origin['id']}_{b_name.replace(' ', '_')}")
                add_segment(
                    "WALK", None, origin["name"], b_name,
                    [op] + wpts + [b_pt], "NETWORK_RECONSTRUCTED", "osrm_foot",
                    "Pedestrian route along OpenStreetMap walkways and accessible streets.",
                    expected_m=acc["walkToStopM"],
                )
            # Walk: Ramwadi bus stop -> Ramwadi Metro platform
            # Note: both 234 (92m) and 235 (67m) share ("Ramwadi Metro Station", "Ramwadi Metro platform").
            # Use the primary 235/234 connector (shortest walkable connector from stop to station).
            if make_key("WALK", None, a_name, platform_label) not in segments:
                wpts, wm, _ = osrm_route("foot", [a_pt, transfer_pt], f"walk_{a_name.replace(' ', '_')}_platform")
                add_segment(
                    "WALK", None, a_name, platform_label,
                    [a_pt] + wpts + [transfer_pt], "NETWORK_RECONSTRUCTED", "osrm_foot",
                    "Pedestrian transfer from Ramwadi bus stop to Ramwadi Metro station.",
                    expected_m=acc["walkToStationM"],
                )

    # Walk: Ramwadi Metro (auto drop) -> Ramwadi Metro platform
    add_segment(
        "WALK", None, transfer_label, platform_label,
        [transfer_pt, transfer_pt], "APPROXIMATE", "station_entrance",
        "Station entry transition at Ramwadi Metro.",
        expected_m=0,
    )

    # Walk: Metro station -> destination (handles Deccan Gymkhana & Anand Nagar distinctly!)
    for dest in corridor["destinations"]:
        st = stations[dest["metroStation"]]
        sp = (st["lat"], st["lon"])
        dp = (dest["lat"], dest["lon"])
        wpts, wm, _ = osrm_route("foot", [sp, dp], f"walk_{dest['id']}_from_station")
        add_segment(
            "WALK", None, st["name"], dest["name"],
            [sp] + wpts + [dp], "NETWORK_RECONSTRUCTED", "osrm_foot",
            "Pedestrian route from Aqua Line metro station to destination.",
            expected_m=dest["walkFromStationM"],
        )

    # Walk: recoveryPoints -> other stops
    rp_by_name = {rp["name"]: rp for rp in corridor["recoveryPoints"]}
    for rp in corridor["recoveryPoints"]:
        p1 = (rp["lat"], rp["lon"])
        for w in rp["walksToStops"]:
            if w["m"] <= 0:
                continue
            other = rp_by_name[w["to"]]
            p2 = (other["lat"], other["lon"])
            wpts, wm, _ = osrm_route("foot", [p1, p2], f"walk_rp_{rp['id']}_{other['id']}")
            add_segment(
                "WALK", None, rp["name"], other["name"],
                [p1] + wpts + [p2], "NETWORK_RECONSTRUCTED", "osrm_foot",
                "Pedestrian transfer between Kharadi recovery bus stops.",
                expected_m=w["m"],
            )

    # 3. Auto segments (OSRM car)
    # Origin -> Ramwadi Metro
    for origin in corridor["origins"]:
        op = (origin["lat"], origin["lon"])
        auto_acc = next(a for a in origin["accessToMetro"] if a["type"] == "auto")
        apts, am, _ = osrm_route("car", [op, transfer_pt], f"auto_{origin['id']}_ramwadi")
        add_segment(
            "AUTO", None, origin["name"], transfer_label,
            [op] + apts + [transfer_pt], "NETWORK_RECONSTRUCTED", "osrm_car",
            "Drivable road route estimated on OpenStreetMap road network.",
            expected_m=auto_acc["km"] * 1000,
        )

    # Origin -> Destination (direct)
    for ad in corridor["autoDirect"]:
        o = next(x for x in corridor["origins"] if x["id"] == ad["origin"])
        d = next(x for x in corridor["destinations"] if x["id"] == ad["destination"])
        op, dp = (o["lat"], o["lon"]), (d["lat"], d["lon"])
        apts, am, _ = osrm_route("car", [op, dp], f"auto_{o['id']}_{d['id']}")
        add_segment(
            "AUTO", None, o["name"], d["name"],
            [op] + apts + [dp], "NETWORK_RECONSTRUCTED", "osrm_car",
            "Drivable road route estimated on OpenStreetMap road network.",
            expected_m=ad["km"] * 1000,
        )

    # Recovery point -> Ramwadi Metro & Recovery point -> Destinations
    for rp in corridor["recoveryPoints"]:
        p1 = (rp["lat"], rp["lon"])
        apts, am, _ = osrm_route("car", [p1, transfer_pt], f"auto_rp_{rp['id']}_ramwadi")
        add_segment(
            "AUTO", None, rp["name"], transfer_label,
            [p1] + apts + [transfer_pt], "NETWORK_RECONSTRUCTED", "osrm_car",
            "Drivable road route estimated on OpenStreetMap road network.",
            expected_m=rp["autoToTransfer"]["km"] * 1000,
        )
        for ad in rp["autoToDestinations"]:
            d = next(x for x in corridor["destinations"] if x["id"] == ad["destination"])
            dp = (d["lat"], d["lon"])
            apts, am, _ = osrm_route("car", [p1, dp], f"auto_rp_{rp['id']}_{d['id']}")
            add_segment(
                "AUTO", None, rp["name"], d["name"],
                [p1] + apts + [dp], "NETWORK_RECONSTRUCTED", "osrm_car",
                "Drivable road route estimated on OpenStreetMap road network.",
                expected_m=ad["km"] * 1000,
            )

    # Ramwadi Metro -> Destinations (recoverAtTransfer)
    for dest in corridor["destinations"]:
        dp = (dest["lat"], dest["lon"])
        apts, am, _ = osrm_route("car", [transfer_pt, dp], f"auto_ramwadi_{dest['id']}")
        add_segment(
            "AUTO", None, transfer_label, dest["name"],
            [transfer_pt] + apts + [dp], "NETWORK_RECONSTRUCTED", "osrm_car",
            "Drivable road route from Ramwadi Metro on OpenStreetMap road network.",
            expected_m=am,
        )

    sources_meta = [
        {
            "id": "osm_aqua_line",
            "title": "Pune Metro Aqua Line track geometry (OpenStreetMap relation 13916704 & way 1489080775)",
            "url": "https://www.openstreetmap.org/relation/13916704",
            "retrieved": TODAY,
            "mode": "METRO",
            "classification": "SOURCE_PROVIDED",
            "confidence": "HIGH",
            "limitations": "Mapped railway=subway viaduct alignment; station entry/exit paths inside stations are simplified.",
            "license": "OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.",
        },
        {
            "id": "pmpml_gtfs_osrm_car",
            "title": "PMPML static GTFS stop sequences + OpenStreetMap road-network reconstruction (OSRM car)",
            "url": GTFS_URL,
            "retrieved": TODAY,
            "mode": "BUS",
            "classification": "NETWORK_RECONSTRUCTED",
            "confidence": "MEDIUM",
            "limitations": "GTFS shapes.txt contains stop-to-stop chords only, so road paths are reconstructed via OSRM car through the ordered GTFS stop sequence (pruning stops pinned to opposite dual-carriageway lanes). Not an official PMPML GPS trace.",
            "license": "PMPML community GTFS; road network © OpenStreetMap contributors, ODbL 1.0.",
        },
        {
            "id": "osrm_foot",
            "title": "OpenStreetMap pedestrian network (OSRM foot profile)",
            "url": "https://routing.openstreetmap.de/about.html",
            "retrieved": TODAY,
            "mode": "WALK",
            "classification": "NETWORK_RECONSTRUCTED",
            "confidence": "MEDIUM",
            "limitations": "Computed on OSM pedestrian-accessible ways; local sidewalk quality, temporary barriers, and step-free accessibility are unknown.",
            "license": "OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.",
        },
        {
            "id": "osrm_car",
            "title": "OpenStreetMap drivable road network (OSRM car profile)",
            "url": "https://routing.openstreetmap.de/about.html",
            "retrieved": TODAY,
            "mode": "AUTO",
            "classification": "NETWORK_RECONSTRUCTED",
            "confidence": "MEDIUM",
            "limitations": "Computed on OSM drivable roads with one-way rules; represents an estimated road route rather than live driver navigation or traffic.",
            "license": "OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.",
        },
        {
            "id": "station_entrance",
            "title": "Ramwadi Metro station entrance connector",
            "url": "https://www.openstreetmap.org/node/11699340657",
            "retrieved": TODAY,
            "mode": "WALK",
            "classification": "APPROXIMATE",
            "confidence": "LOW",
            "limitations": "Short intra-station entrance connector where drop-off and platform share station coordinates.",
            "license": "OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.",
        },
    ]

    bundle = {
        "corridor": corridor["corridor"],
        "generatedOn": TODAY,
        "segmentCount": len(segments),
        "segments": segments,
    }
    sources_bundle = {
        "generatedOn": TODAY,
        "segmentCount": len(segments),
        "classifications": {
            "SOURCE_PROVIDED": "Source-provided geometry",
            "NETWORK_RECONSTRUCTED": "Network-reconstructed geometry",
            "APPROXIMATE": "Approximate geometry",
            "SCHEMATIC": "Schematic geometry",
            "UNAVAILABLE": "Unavailable geometry",
        },
        "sources": sources_meta,
        "segmentDetails": segment_validation_meta,
    }

    OUT_GEOM.write_text(json.dumps(bundle, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    OUT_SOURCES.write_text(json.dumps(sources_bundle, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_GEOM.relative_to(ROOT)} ({OUT_GEOM.stat().st_size / 1024:.1f} KB, {len(segments)} segments)")
    print(f"Wrote {OUT_SOURCES.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
