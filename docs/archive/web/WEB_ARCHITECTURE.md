# Web architecture

`web/` is a React and TypeScript SPA built with Vite. Browser History stores the screen address. Missing prerequisite state sends the passenger back to a place where they can resume planning. Access and preferences persist on the browser, trip state is tab-scoped, and local feedback and reports are tied to the origin. See [Security review](SECURITY_REVIEW.md).

The planner imports the original Android corridor snapshot. Candidate construction, fare rules, ranking, progress, recovery and evidence are deterministic TypeScript modules. The street graph is read off the main thread, with bounded failure handling at the UI. The corridor and graph are built from the same repository inputs as Android.

Leaflet draws station/stop markers and bundled route geometry. Walking and auto legs can use the local street graph. Metro segments follow station order, and schematic portions are explicitly marked. The background uses standard OpenStreetMap raster tiles to match the current Android map. Tile failure leaves the overlays and text instructions available. The browser contacts the tile service only for visible map areas, respects server caching, sends the normal cross-origin referrer, and does not cache tiles in the app worker. The browser build makes no OSRM requests. [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) · [Leaflet API](https://leafletjs.com/reference)

The production build derives a revisioned service-worker cache from its files. Navigation is network-first with an offline shell fallback. Only build assets on the same origin are precached. On a first visit, offline use is available after cache installation completes. Tile backgrounds, external data-source links and external sharing targets may require internet access.

