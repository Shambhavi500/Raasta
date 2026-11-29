# Performance report

Measured against the production build (`npm run build`, Vite 8.4.0) served locally via `vite preview` with the production headers from `web/vercel.json`.

## Production bundle sizes (`web/dist`)

| Asset | Raw size | Gzip size | Notes |
| --- | --- | --- | --- |
| `index.html` | 1.76 kB | 0.76 kB | Entry shell with inline `/shell.css` and logo fallback |
| `assets/index-*.js` | 312.06 kB | 99.16 kB | React SPA, deterministic planner, ranking, recovery |
| `assets/index-*.css` | 22.47 kB | 5.43 kB | Core design tokens and responsive layout |
| `assets/LeafletMap-*.js` | 155.89 kB | 46.03 kB | Lazy-loaded map chunk (not loaded on `/welcome`) |
| `assets/LeafletMap-*.css` | 15.09 kB | 6.36 kB | Lazy-loaded Leaflet stylesheet |
| `assets/street-worker-*.js` | 20.74 kB | — | Dedicated Web Worker for graph parsing & routing |
| `assets/street_graph-*.bin` | 2,049.53 kB | — | Bundled RSG2 street graph, fetched on demand in worker |
| `assets/crime_zones-*.js` | 3.12 kB | 0.93 kB | Dynamically imported only when synthetic overlay toggled |
| `assets/roboto-latin-wght-normal-*.woff2` | 43.13 kB | — | Self-hosted variable Roboto font |

## Lighthouse audit (local preview, headless Chromium)

Command executed against `http://127.0.0.1:4174/` using Lighthouse default mobile throttling:

| Category | Score | Target |
| --- | --- | --- |
| Performance | **99** | 90+ |
| Accessibility | **100** | 95+ |
| Best Practices | **100** | 95+ |
| SEO | **100** | 90+ |

Measured Core Web Vitals and timing audits:

- First Contentful Paint (FCP): `0.9 s`
- Largest Contentful Paint (LCP): `2.0 s`
- Total Blocking Time (TBT): `0 ms`
- Cumulative Layout Shift (CLS): `0`
- Speed Index: `0.9 s`
- Time to Interactive (TTI): `2.0 s`
- Failing binary audits: none (`[]`)

## Optimization notes and limitations

- `LeafletMap` is lazy-loaded via `React.lazy`, keeping Leaflet out of the initial welcome bundle.
- `street_graph.bin` (2.05 MB) is parsed and searched inside `street-worker.ts`, preventing main-thread UI stalls during street comparison and nearby-place lookups.
- Local loopback preview eliminates real mobile network RTT and TLS handshake latency; real-world mobile LCP on slow cellular connections will be higher than `2.0 s` until the service worker precache completes.
