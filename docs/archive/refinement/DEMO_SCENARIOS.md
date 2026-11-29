# Interactive Demonstration Scenarios

Implemented via a reusable scenario controller (`web/src/demos/scenarioTypes.ts`, `scenarios.ts`, `demoController.ts`, `DemoSelector.tsx`). Every scenario executes the production `plan()`, `stepJourney()`, `recover()`, and `StreetRouting` engines without hardcoded route costs or rankings.

| # | ID | Title | Category | Route / Time / Priorities | Objective & Verification |
| --- | --- | --- | --- | --- | --- |
| 1 | `missed-bus` | Missed bus | Recovery | WTC → Deccan Gymkhana · 16:00 · Cost | Starts at Kharadi Gaon with Bus 235 due; triggers `BUS_DID_NOT_COME` recovery and compares time/fare trade-offs. |
| 2 | `missed-metro` | Missed metro | Recovery | WTC → Vanaj Corner · 09:00 · Time | Advances to Ramwadi Metro wait; compares next train vs Auto all the way via `MISSED_CONNECTION`. |
| 3 | `late-night` | Late-night travel | Planning | WTC → Deccan Gymkhana · 22:15 · Convenience + Safety-aware | Shows reduced transit availability, Shortest vs Safety street comparison, and explicit data limitations without safety claims. |
| 4 | `budget-journey` | Budget journey | Planning | WTC → Vanaj Corner · 09:00 · Cost | Compares ₹40 Bus 235 + Metro vs ₹154 Auto + Metro and ₹406 Direct Auto. |
| 5 | `running-late` | Running late | Planning | EON IT Park Phase 2 → Deccan Gymkhana · 09:00 · Time | Compares faster combinations, minutes saved, and additional fare. |
| 6 | `less-walking` | Less walking | Planning | WTC → Anand Nagar · 09:00 · Accessibility + Avoid long walks | Prioritizes lower-walking options while noting step-free access is unverified. |
| 7 | `service-disruption` | Service disruption | Recovery | WTC → Deccan Gymkhana · 21:15 · Time & Cost | Triggers `SERVICE_UNAVAILABLE` at Ramwadi Metro, rerouting to Direct Auto with paid-fare accounting. |
| 8 | `network-unavailable` | Network unavailable | Resilience | WTC → Deccan Gymkhana · 16:00 · Cost | Simulates tile failure in-app (`simulateOfflineTiles`) while bundled geometry, street graph, and recovery continue working locally. |

All 8 scenarios support one-tap launching, restarting, switching, and clean exit, verified in `web/tests/demos.spec.ts`.
