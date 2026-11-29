# Setup, Build, and Deployment Guide

## 1. Web Application (`web/`)

### Prerequisites
- Node.js `^22.12.0 || ^24.0.0 || ^26.0.0` (verified on Node `v26.13.0`) and npm.
- No external backend, API key, or database is required for full local demonstration mode.

### Install and Run Locally
From the repository root:

```bash
cd web
npm ci
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`), enter demo code `123456`, and either select an origin/destination manually or click **Explore demos** to launch any of the 11 SafeRoute scenarios.

### Production Build & Offline Service Worker Preview

```bash
cd web
npm run build
npm run preview
```

`npm run build` runs `tsc --noEmit`, `vite build`, and `node scripts/build-service-worker.mjs`, generating a content-hashed `dist/sw.js` that precaches same-origin static assets (`index.html`, JS/CSS bundles, Web Worker, `street_graph.bin`, `corridor.json`, `route_geometry.json`, fonts, and brand icons).

## 2. Optional Connected Backend (Supabase)

To test multi-user persistence and institutional authentication instead of Local Demonstration Mode:
1. Provision a Supabase project and apply `supabase/migrations/001_saferoute_schema.sql`.
2. Copy `web/.env.example` to `web/.env.local` and supply `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never expose a `service_role` key in `VITE_*` variables).
3. Restart `npm run dev` or configure the two variables in Vercel Project Settings.

## 3. Vercel Deployment

1. Import the repository into Vercel (`main` branch).
2. Set **Root Directory** to `web`.
3. Keep **Include source files outside of the Root Directory in the Build Step** enabled (required because `web/vite.config.ts` aliases `@raasta-assets` to `../app/app/src/main/assets`).
4. Framework Preset: **Vite** (`installCommand: npm ci`, `buildCommand: npm run build`, `outputDirectory: dist`, configured in `web/vercel.json`).
5. `web/vercel.json` enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `/sw.js` `no-cache`, and SPA rewrites for all 15 routes.

## 4. Android Application (`app/`)

- **Toolchain:** JDK 25, Android Gradle Plugin `9.3.3`, Gradle `9.5.0` (via `app/gradlew` / `app/gradlew.bat`), `minSdk 24`, `compileSdk` / `targetSdk 37`.
- **Commands (Windows PowerShell, from `app/`):**
  ```powershell
  .\gradlew.bat :app:testDebugUnitTest
  .\gradlew.bat :app:assembleDebug
  ```
- Debug APK output: `app/app/build/outputs/apk/debug/app-debug.apk`.
- **Note:** Building Android locally requires `ANDROID_HOME` / `app/local.properties` pointing to an installed Android SDK (Platform 37, Build Tools 36).

## 5. Refreshing Bundled Data Assets (`tools/`)

Python 3.12+ (standard library) scripts rebuild the shared assets into `app/app/src/main/assets/`:

```bash
python -I tools/corridor/build_corridor.py
python -I tools/safety/build_safety.py --keep-crime
python -I tools/geometry/build_route_geometry.py
python -I tools/geometry/validate_geometry.py
```

Review source retrieval dates and diffs carefully before replacing checked-in assets.

## 6. Urban Safety Intelligence Pipeline & API Server (`tools/safety_intelligence/` & `server/`)

To rebuild the Pune geospatial grid, emergency facilities, and crime metadata bundle (`web/src/data/safety/`):

```bash
py -I tools/safety_intelligence/build_safety_grid.py
# Optional: enrich lighting/POI tags from Overpass API or ingest an official NCRB/data.gov.in CSV:
py -I tools/safety_intelligence/build_safety_grid.py --live-overpass --crime-csv path/to/ncrb_pune.csv
```

To run the standalone Safety Intelligence HTTP API server (Node.js 22+/24+):

```bash
node server/index.mjs
# Run server tests:
node --test server/server.test.mjs
```

To apply the extended PostgreSQL/PostGIS database schema, run `supabase/migrations/002_safety_intelligence_schema.sql` after `001_saferoute_schema.sql`.
