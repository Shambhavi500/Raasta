# SafeRoute Problem Statement Alignment Matrix

| Core Requirement / Pain Point | Raasta Phase III Implementation | Verification & Honest Scope |
|---|---|---|
| **Multimodal & disruption-resilient Pune commute planning** | Deterministic `plan()`, `recoverFromStop()`, `recoverAtTransfer()`, real OSM/Metro corridor geometry (`route_geometry.json`) | Bundled static schedules for Kharadi–Vanaz corridor; verified by 46 engine unit + parity tests |
| **Community safety reporting with privacy & consent** | 4-step `ReportConcernPage` (`/community/report`), coarse corridor selection, opt-in consent checkbox, sensitive-category masking | Client-side demo + SQL RLS schema; never tracks live GPS or device location |
| **Trust guardrails (moderation, duplicates, expiry)** | `submitConcernReport`, `findDuplicateConcern`, `applyReportExpirations`, `toPlannerEvidence` excluding unreviewed/rejected/expired/resolved reports | Verified in `lifecycle.test.ts` and `safety-platform.spec.ts`; demo mode uses simulated moderator toggle |
| **Trusted-contact live/selective sharing** | `AssistPage` selective toggles (origin, destination, ETA, simulated trip step) generating expiring (2h), revocable tokens | Local/manual share message + Web Share / clipboard fallback (no paid SMS/tracking relay server) |
| **Separate discreet incident documentation** | Dedicated `PrivateIncidentNote` section on `/assist` persisted only in `localStorage` with unencrypted-browser warning, JSON export & delete | Strict code-level separation from public reports and `/insights`; verified in E2E test |
| **Institutional accountability & impact metrics** | Separate `/insights` dashboard (`Raasta Insights`) with status workflow, agency assignment, resolution notes & live metrics | Calculated solely from stored public records; seeded demo records clearly labeled |
| **Multilingual accessibility** | Live UI translation dictionary (`en`, `mr` Marathi, `hi` Hindi) persisted across reloads in `/settings` | Covers core navigation, planner, preferences, community, assist, and settings screens |
| **10+ Interactive Demos & Offline Resilience** | 11 scenarios (`Flagship` + 10 numbered SafeRoute scenarios) including offline map-tile fallback (`Offline journey`) | Verified interactively end-to-end across desktop & mobile viewports |
