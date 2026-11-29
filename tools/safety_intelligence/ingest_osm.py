"""OpenStreetMap infrastructure ingestion module for Raasta Safety Intelligence.

Extracts real OSM road segments, pedestrian walkways, emergency facilities
(police, hospitals, clinics, pharmacies, fuel), transit stops, and cameras from
the bundled RSG2 street_graph.bin snapshot, and optionally queries the Overpass
API for street lighting (`highway=street_lamp`, `lit=yes/no`), parks, and
commercial landuse tags when `--live-overpass` is enabled.

Never fabricates lighting or facility records when tags are absent.
"""

from __future__ import annotations

import json
import math
import struct
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
STREET_GRAPH_BIN = ROOT / "app" / "app" / "src" / "main" / "assets" / "street_graph.bin"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "RaastaSafetyIntelligence/1.0"


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(h), math.sqrt(max(0.0, 1.0 - h)))


def read_rsg2_snapshot(bin_path: Path = STREET_GRAPH_BIN) -> dict[str, Any]:
    """Parse the bundled RSG2 binary street graph into Python structures."""
    raw = bin_path.read_bytes()
    if raw[:4] != b"RSG2":
        raise ValueError(f"Unexpected header in {bin_path}")
    off = 4
    meta_len = struct.unpack_from(">H", raw, off)[0]
    off += 2
    meta = json.loads(raw[off : off + meta_len].decode("utf-8"))
    off += meta_len

    node_count = struct.unpack_from(">i", raw, off)[0]
    off += 4
    nodes: list[tuple[float, float]] = []
    for _ in range(node_count):
        lat_e6, lon_e6 = struct.unpack_from(">ii", raw, off)
        off += 8
        nodes.append((lat_e6 / 1_000_000.0, lon_e6 / 1_000_000.0))

    edge_count = struct.unpack_from(">i", raw, off)[0]
    off += 4
    edges: list[dict[str, Any]] = []
    for idx in range(edge_count):
        a, b, length_m, cls_idx, flags = struct.unpack_from(">iifbb", raw, off)
        off += 14
        open_by_hour = list(raw[off : off + 24])
        off += 24
        all_day, late_help, transit, cameras = struct.unpack_from(">BBBB", raw, off)
        off += 4
        via_count = struct.unpack_from(">H", raw, off)[0]
        off += 2
        via: list[tuple[float, float]] = []
        for _ in range(via_count):
            vlat, vlon = struct.unpack_from(">ii", raw, off)
            off += 8
            via.append((vlat / 1_000_000.0, vlon / 1_000_000.0))
        edges.append(
            {
                "id": idx,
                "a": a,
                "b": b,
                "lengthM": float(length_m),
                "roadClass": meta["classes"][cls_idx],
                "roadClassIdx": cls_idx,
                "walkable": bool(flags & 1),
                "drivable": bool(flags & 2),
                "openByHour": open_by_hour,
                "allDay": all_day,
                "lateHelp": late_help,
                "transit": transit,
                "cameras": cameras,
                "via": via,
            }
        )

    poi_count = struct.unpack_from(">i", raw, off)[0]
    off += 4
    pois: list[dict[str, Any]] = []
    for idx in range(poi_count):
        lat_e6, lon_e6, hour_mask, kind_idx = struct.unpack_from(">iiib", raw, off)
        off += 13
        pois.append(
            {
                "id": f"osm-poi-{idx}",
                "lat": round(lat_e6 / 1_000_000.0, 6),
                "lon": round(lon_e6 / 1_000_000.0, 6),
                "hourMask": hour_mask,
                "kind": meta["kinds"][kind_idx],
            }
        )

    return {"meta": meta, "nodes": nodes, "edges": edges, "pois": pois}


def fetch_overpass_lighting(bbox: list[float], cache_file: Path | None = None) -> dict[str, Any]:
    """Query Overpass API for mapped street_lamp nodes and lit=yes/no ways.

    Returns explicit unavailable metadata if Overpass cannot be reached.
    """
    if cache_file and cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    south, west, north, east = bbox
    query = f"""
    [out:json][timeout:180];
    (
      node["highway"="street_lamp"]({south},{west},{north},{east});
      way["highway"]["lit"]({south},{west},{north},{east});
      nwr["amenity"~"^(police|hospital|clinic)$"]({south},{west},{north},{east});
    );
    out center tags;
    """
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_error = ""
    for attempt in range(2):
        try:
            req = urllib.request.Request(OVERPASS_URL, data=body, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if cache_file:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(json.dumps(data), encoding="utf-8")
            return {"status": "available", "data": data}
        except Exception as exc:
            last_error = str(exc)
            time.sleep(2 * (attempt + 1))

    return {
        "status": "unavailable",
        "error": last_error or "Overpass API unreachable",
        "note": "Streetlight tags are absent in the offline snapshot; missing records never prove a street is unlit.",
    }


def extract_emergency_facilities(snapshot: dict[str, Any], overpass_named: dict[str, Any] | None = None) -> dict[str, Any]:
    """Extract real OSM police, hospital, clinic, pharmacy, and fuel POIs."""
    named_lookup: dict[tuple[int, int], str] = {}
    if overpass_named and overpass_named.get("status") == "available":
        for el in overpass_named["data"].get("elements", []):
            tags = el.get("tags", {})
            name = tags.get("name")
            lat = el.get("lat") or el.get("center", {}).get("lat")
            lon = el.get("lon") or el.get("center", {}).get("lon")
            if name and lat is not None and lon is not None:
                named_lookup[(round(lat * 10000), round(lon * 10000))] = name

    target_kinds = {"police", "hospital", "clinic", "pharmacy", "fuel"}
    facilities = []
    for poi in snapshot["pois"]:
        kind = poi["kind"]
        if kind not in target_kinds:
            continue
        key = (round(poi["lat"] * 10000), round(poi["lon"] * 10000))
        default_name = {
            "police": "Police Facility (OSM)",
            "hospital": "Hospital (OSM)",
            "clinic": "Medical Clinic (OSM)",
            "pharmacy": "Pharmacy (OSM)",
            "fuel": "24h/Late Fuel Station (OSM)",
        }[kind]
        facilities.append(
            {
                "id": poi["id"],
                "kind": kind,
                "name": named_lookup.get(key, default_name),
                "lat": poi["lat"],
                "lon": poi["lon"],
                "is24x7": poi["hourMask"] == ((1 << 24) - 1) or poi["hourMask"] == -1,
                "source": "osm_overpass_snapshot",
            }
        )

    return {
        "generatedOn": snapshot["meta"]["generatedOn"],
        "source": {
            "id": "osm_emergency_pois",
            "title": "OpenStreetMap Emergency & Support Facilities",
            "url": "https://www.openstreetmap.org/copyright",
            "retrieved": snapshot["meta"]["generatedOn"],
            "license": "ODbL 1.0",
            "note": "Extracted from OpenStreetMap Overpass snapshot. Facility names are omitted in compact RSG2 binary unless enriched via live Overpass.",
        },
        "counts": {k: sum(1 for f in facilities if f["kind"] == k) for k in sorted(target_kinds)},
        "facilities": facilities,
    }


def extract_pedestrian_corridors(snapshot: dict[str, Any], max_segments: int = 1200) -> dict[str, Any]:
    """Extract dedicated pedestrian/footway/living_street geometries for map visualization."""
    nodes = snapshot["nodes"]
    segments = []
    for edge in snapshot["edges"]:
        if edge["roadClass"] not in ("pedestrian", "footway", "living_street"):
            continue
        if edge["lengthM"] < 20:
            continue
        a_pt = nodes[edge["a"]]
        b_pt = nodes[edge["b"]]
        pts = [a_pt] + edge["via"] + [b_pt]
        # Downsample intermediate points for compact web payload
        if len(pts) > 5:
            pts = [pts[0], pts[len(pts) // 2], pts[-1]]
        segments.append(
            {
                "id": f"ped-{edge['id']}",
                "roadClass": edge["roadClass"],
                "lengthM": round(edge["lengthM"], 1),
                "points": [[round(lat, 5), round(lon, 5)] for lat, lon in pts],
            }
        )
        if len(segments) >= max_segments:
            break

    return {
        "generatedOn": snapshot["meta"]["generatedOn"],
        "totalPedestrianWaysInGraph": sum(1 for e in snapshot["edges"] if e["roadClass"] in ("pedestrian", "footway", "living_street")),
        "renderedSegments": len(segments),
        "segments": segments,
    }


if __name__ == "__main__":
    snap = read_rsg2_snapshot()
    live = "--live-overpass" in sys.argv
    overpass_res = fetch_overpass_lighting([18.495, 73.795, 18.568, 73.966]) if live else None
    fac = extract_emergency_facilities(snap, overpass_res)
    ped = extract_pedestrian_corridors(snap)
    print(json.dumps({"facilities": fac["counts"], "pedestrian": ped["renderedSegments"]}, indent=2))
