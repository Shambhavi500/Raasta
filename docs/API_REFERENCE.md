# Raasta Safety Intelligence API Reference

Base URL (local dev): `http://127.0.0.1:8787` (start with `node server/index.mjs`).

All endpoints enforce JSON input validation, per-IP rate limiting (`SAFETY_API_RATE_LIMIT`, default `180 req/min`), CORS headers, and 30-second response caching for read queries.

## Endpoints

### `GET /api/health`
Returns server status, active city id, count of assessed grid segments, emergency facilities, and crime dataset status.

### `GET /api/safety/map?bbox=south,west,north,east&time=ALL_DAY|DAY|NIGHT`
Returns viewport-filtered geographical segments with deterministic safety assessments, mapped emergency facilities, pedestrian segments, and non-rejected community observations (sensitive observations masked).

### `GET /api/safety/areas?q=<query>&time=ALL_DAY|DAY|NIGHT&limit=25&offset=0`
Paginated search across geographical sectors by area name or id.

### `GET /api/safety/areas/:id?time=ALL_DAY|DAY|NIGHT`
Returns full explainable factor breakdown, nearby mapped police/medical facilities with distances, official crime context, and source attribution for a specific sector.

### `GET /api/safety/emergency?lat=<lat>&lon=<lon>&radiusM=2000`
Returns nearest mapped OSM police stations, hospitals, clinics, pharmacies, and fuel stations within `radiusM` (100–10,000 m), along with verified Indian emergency helpline numbers.

### `POST /api/safety/routes/assess`
Body: `{ "timeBucket": "NIGHT", "routes": [{ "id": "r1", "points": [{ "lat": 18.55, "lon": 73.94 }] }] }`
Evaluates up to 10 route polylines against assessed segments and emergency POIs, returning average/max sector concern, elevated segment counts, confidence, and nearby emergency coverage.

### `GET /api/safety/reports?limit=30&offset=0&status=<status>`
Returns paginated non-rejected community observations with verification status and sensitive coordinate masking.

### `POST /api/safety/reports`
Body: `{ "category": "POOR_LIGHTING", "areaId": "kharadi-gaon", "description": "...", "observedAt": "...", "isAnonymous": true }`
Validates input, detects duplicates in the same `(category, areaId)`, masks coordinates/photos for sensitive categories, and queues as `AWAITING_REVIEW` or `CORROBORATION_REQUESTED`.

### `POST /api/safety/moderation/:id`
Body: `{ "status": "MODERATED|REJECTED|RESOLVED|OFFICIAL_DOCUMENTED", "note": "..." }`
Records an auditable moderation transition and clears cached map assessments.

### `POST /api/safety/ai/extract`
Body: `{ "text": "..." }`
Uses environment-configured `GEMINI_API_KEY` or `OPENAI_API_KEY` (falling back to deterministic NLP extraction when absent) to classify unstructured text without inventing coordinates.
