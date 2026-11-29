# Data Sources & Provenance — Raasta Safety Intelligence

Raasta separates verified public snapshots, OSM-derived infrastructure metrics, moderated community observations, synthetic demo layers, and missing/unavailable datasets. No statistics or coordinates are ever fabricated.

## 1. OpenStreetMap Infrastructure Snapshot (`street_graph.bin` → `web/src/data/safety/`)

- **Source:** OpenStreetMap contributors via Overpass API (<https://www.openstreetmap.org/copyright>), ODbL 1.0.
- **Snapshot retrieved:** `2026-10-24`.
- **Coverage (`18.495, 73.795` to `18.568, 73.966`, Pune Kharadi–Vanaz corridor):**
  - `26,454` graph nodes and `33,097` directed/undirected road segments (`2,222.9 km` walkable network, `170.1 km` dedicated footway/pedestrian segments).
  - `3,403` mapped POIs including:
    - `38` police facilities (`amenity=police`)
    - `301` hospitals (`amenity=hospital`)
    - `268` clinics (`amenity=clinic` / `doctors`)
    - `61` pharmacies (`amenity=pharmacy`)
    - `63` fuel stations (`amenity=fuel`)
    - `358` transit stops (`highway=bus_stop`, `railway=station`)
    - `18` mapped surveillance cameras (`man_made=surveillance`)
- **Known Limitations:**
  - Only `364` of `3,403` POIs carry explicit OSM `opening_hours` tags; remaining places use documented category hour defaults (`tools/safety/build_safety.py`).
  - `highway=street_lamp` and `lit=yes/no` tags cover ~2% of Pune roads in OSM and are marked `UNAVAILABLE_IN_SNAPSHOT` unless enriched via `--live-overpass`. Missing lighting records are never treated as proof that a street is unlit.

## 2. Official Indian Crime Statistics (`crime_statistics.json`)

- **Investigated Public Portals:**
  - **National Crime Records Bureau (NCRB):** *Crime in India* annual volumes (Tables `1B.1`, `1B.2`, `3B.1`, `3B.2` covering Pune as one of 19 metropolitan cities >2M population) — <https://ncrb.gov.in/>.
  - **Open Government Data Platform India:** District-wise Maharashtra crime CSV/JSON datasets — <https://data.gov.in/>.
  - **Maharashtra State Crime Records Bureau (SCRB):** *Crime in Maharashtra* (Pune City Commissionerate & Pune Rural) — <https://mahapolice.gov.in/>.
- **Geographical Granularity & Limitations:**
  - Publicly accessible NCRB/SCRB datasets are published at **City Commissionerate** or **District** level only (`streetLevelAvailable: false`).
  - Raasta **never disaggregates city/district totals into street-level coordinates or segment risk scores**.
  - Custom tabular NCRB/data.gov.in CSVs can be normalized via `py -I tools/safety_intelligence/build_safety_grid.py --crime-csv <file.csv>`.
  - When no local crime dataset is loaded, the `historicalCrime` factor is explicitly reported as `UNAVAILABLE` and never treated as zero crime.

## 3. News & Public Reports Ingestion (`tools/safety_intelligence/ingest_news_reports.py`)

- Supports legally accessible public news RSS/JSON summaries and official police press releases.
- Uses optional `GEMINI_API_KEY` or `OPENAI_API_KEY` (with deterministic NLP fallback when keys are absent) to classify categories, extract dates/coarse areas, deduplicate via SHA-256 content signatures, assign source reliability scores, and flag ambiguous location references (`needsReview: true`).
- Never scrapes websites in violation of Terms of Service and never converts vague neighbourhood mentions into coordinates.

## 4. Community Observations & Moderation

- Distinction enforced across storage, API, and UI:
  1. **Unverified community observation** (`AWAITING_REVIEW` / `CORROBORATION_REQUESTED`): visible in feeds, **excluded from route & sector scores**.
  2. **Moderated / Active institutional report** (`MODERATED` / `ASSIGNED` / `IN_PROGRESS`): contributes bounded, time-decayed weight to sector and route assessments until `RESOLVED` or `EXPIRED`.
  3. **Officially documented information** (`OFFICIAL_DOCUMENTED`): verified institutional records.
- Sensitive categories (`HARASSMENT_CONCERN`, `ISOLATED_WAIT_AREA`) automatically mask exact coordinates and block photo uploads.

## 5. Emergency Contacts (India)

- `112` — Pan-India Emergency Response Support System (ERSS)
- `1091` — Women Helpline (Pune City Police)
- `1090` — Senior Citizen Helpline
- Configurable per city in `tools/safety_intelligence/cities/<city>.json`.
