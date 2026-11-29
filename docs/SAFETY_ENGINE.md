# Raasta Safety Intelligence Engine Specification

## Scoring Architecture

Every geographical sector (`~550 m × 550 m` grid cell containing `>= 5` mapped OSM street segments) is evaluated deterministically via `shared/safetyCore.mjs`.

### Configurable Factor Weights (Initial Defaults)
- **Historical crime indicators (`0.30`):** Evaluated only when non-synthetic segment- or area-level records exist. City- or district-level NCRB totals are **never** disaggregated into street-level scores.
- **Street lighting & infrastructure (`0.20`):** Uses OSM `highway=street_lamp` and `lit=yes/no` tags when coverage is `>= 15%`. Missing OSM lighting tags are marked `UNAVAILABLE` and never assumed unlit.
- **Pedestrian accessibility & road conditions (`0.15`):** Computed from real OSM `footway`, `pedestrian`, `living_street`, and arterial/walkable road shares.
- **Community-reported observations (`0.15`):** Incorporates ONLY `MODERATED`, `ASSIGNED`, `IN_PROGRESS`, and `OFFICIAL_DOCUMENTED` non-expired, non-duplicate reports with exponential time decay (`14`-day half-life scale) and bounded corroboration weighting. Absence of reports is explicitly marked `NO_ACTIVE_REPORTS` and never treated as proof of safety.
- **Public safety & emergency access (`0.10`):** Distance to nearest mapped OSM police station, hospital/clinic, and density of emergency facilities within `1.2 km`.
- **Time-aware contextual indicators (`0.10`):** Uses OSM `opening_hours` / default place schedules across `DAY`, `NIGHT`, and `ALL_DAY` buckets, transit segments, and mapped surveillance cameras.

### Missing-Data Normalization & Confidence
Available factor weights are summed (`availableWeight`), and the weighted indicator score (`0–100`, where higher values indicate higher observed concern) is normalized only over available evidence. If `availableWeight < 30%` of total configured weight or `< 8` mapped street segments exist, the sector is labelled **Insufficient data** (`#6B7280`).

### Assessment Labels
- `0–32`: **Lower observed concern** (`#10B981` Green)
- `33–52`: **Moderate observed concern** (`#EAB308` Yellow)
- `53–70`: **Elevated observed concern** (`#F59E0B` Orange)
- `71–100`: **Higher observed concern** (`#DC2626` Red)
- `null`: **Insufficient data** (`#6B7280` Grey)
