# Performance & Offline Bundle Report

Production Vite build (`npm run build`) metrics after all Phase II changes:

| Asset | Raw Size | Gzipped Size | Notes |
| --- | --- | --- | --- |
| `dist/index.html` | `1.76 kB` | `0.76 kB` | Minimal shell + `manifest.webmanifest` + `shell.css` |
| `dist/assets/index-*.js` | `442.29 kB` | `112.31 kB` | App, planner, demos, `corridor.json`, and 67-segment `route_geometry.json` |
| `dist/assets/LeafletMap-*.js` | `157.06 kB` | `46.48 kB` | Lazy-loaded only on map screens |
| `dist/assets/street-worker-*.js` | `20.91 kB` | — | Lazy Web Worker keeping Dijkstra off the main thread |
| `dist/assets/street_graph-*.bin` | `2,049.53 kB` | — | Fetched on demand by the Web Worker |
| `dist/assets/index-*.css` | `25.52 kB` | `5.97 kB` | Base dark theme + responsive bottom-sheet styles |
| `dist/assets/LeafletMap-*.css` | `15.09 kB` | `6.36 kB` | Leaflet + custom map overlay CSS |
| `app/.../route_geometry.json` | `113.1 KB` | — | Simplified with 2.0 m Douglas-Peucker tolerance & 6-decimal coordinates |

## Offline & Resilience
- `dist/sw.js` precaches all same-origin built assets with content-hashed cache names.
- All route planning, route geometry, street routing, and recovery execute 100% locally with zero runtime OSRM/API calls.
- Verified in Chromium offline Service Worker E2E test (`planner.spec.ts`), missing `street_graph.bin` fallback test, and `Network unavailable` demo (`demos.spec.ts`).
