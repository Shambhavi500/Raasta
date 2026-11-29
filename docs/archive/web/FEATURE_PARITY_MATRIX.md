# Android-to-web feature parity matrix

The Android implementation and bundled data define the comparison. This matrix records the implementation contract. See test results for measured outcomes.

| Area | Android reference | Browser contract |
| --- | --- | --- |
| Demo entry | Fixed code and local session | Fixed code and local session. Judge can proceed without a phone number or SMS. |
| Trip request | Two origins, three destinations, leave now or choose time | Same bundled places and departure controls. Ramwadi stays a transfer and recovery point. |
| Preferences | Time, cost, convenience, accessibility, avoid long walks, street comparison | Same weights and toggles. Qualify step-free access and mapped street evidence. |
| Data checks | Static snapshots, assumptions and unknowns | Same source and limitation categories. Recovery from failed optional street data. |
| Compare and details | Ranked cards, metrics, per-leg instructions and fare, confidence and trade-offs | Same planner outputs and route choices, with responsive map and itinerary. |
| Street routes | Offline graph, eligible street variants, mapped activity, synthetic crime display | Same graph-based eligibility and choice. Synthetic inputs excluded from scores. |
| Active trip | Simulated progress, passenger confirmation, speed/skip/pause and arrival | Browser simulation and controls, plus local session recovery across refresh. |
| Disruption | Missed bus/connection, delay, unavailable service | Same remaining-journey planner, preferences, boarding context and paid-fare accounting. |
| Help | Dialer, simulated position share, nearby mapped places | User-initiated phone links, Web Share or fallback, and mapped places where supported. |
| Reports and feedback | Local ratings and unverified, verified or rejected reports | Browser-local records and same-device review controls. |
| Map | OSM tiles, online shapes with fallbacks, bundled street shapes | OSM tiles, bundled graph/station geometry, explicit schematic segments and offline overlays. |
| Distribution | Android APK | Vercel-ready static build and optional offline app shell. |
