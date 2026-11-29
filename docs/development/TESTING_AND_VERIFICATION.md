# Testing and Verification Summary

All web and geometry verification checks below were executed on the reorganized Raasta V3 workspace (`main` branch) after all structural and documentation updates.

## 1. Verified Checks

| Check | Command | Scope & Outcome |
|---|---|---|
| **Geometry validation** | `python -I tools/geometry/validate_geometry.py` | **67 / 67** required corridor segments valid, **0 errors, 0 warnings** |
| **ESLint** | `cd web && npm run lint` | **Passed** (0 errors, 0 warnings) |
| **TypeScript** | `cd web && npm run typecheck` | **Passed** (`tsc --noEmit` clean) |
| **Unit & Parity Tests** | `cd web && npm test` | **50 / 50 passed** across 3 files: `parity.test.ts` (42), `geometry.test.ts` (4), `lifecycle.test.ts` (4) |
| **Production Build & SW** | `cd web && npm run build` | **Passed** (`dist/` + content-hashed `dist/sw.js` in 427 ms) |
| **Playwright E2E Suite** | `cd web && npm run test:e2e` | **37 passed, 35 skipped, 0 failed** across `chromium`, `firefox`, and `webkit` (`iPhone 13`). Skips are explicit browser-matrix constraints (`test.skip` on non-primary browsers for full 11-demo, responsive, and lifecycle specs). |
| **Accessibility Audit** | `@axe-core/playwright` inside `web/tests/planner.spec.ts` | **Passed** (0 WCAG 2.0/2.1 A/AA violations on `/welcome` and `/preferences` in Chromium) |
| **Dependency Audit** | `cd web && npm audit --omit=dev` | **0 vulnerabilities** |
| **Android Gradle Build** | `app/gradlew.bat :app:testDebugUnitTest :app:assembleDebug` | **Blocked on this host** (`ANDROID_HOME` unset and `app/local.properties` / Android SDK absent) |

## 2. Test Suite Coverage

- **Cross-platform algorithm parity (`web/src/engine/parity.test.ts` & `app/.../WebParityTest.kt`):** Both platforms execute against the shared `docs/web/algorithm-parity.tsv` fixture set covering candidate itinerary construction, PMPML/Metro/Auto fare slabs, night surcharges, weighted goal ranking, `recoverFromStop`, `recoverAtTransfer`, street safety scoring, and activity heat spots.
- **Route geometry (`web/src/engine/geometry.test.ts`):** Verifies segment lookup, classification metadata, and polyline interpolation.
- **SafeRoute lifecycle (`web/src/safety-platform/lifecycle.test.ts`):** Verifies duplicate concern deduplication, coarse masking for sensitive categories, session-deduplicated corroboration, category expiry (`7–30 days`), bounded `toPlannerEvidence()` filtering, and live `computeImpactMetrics()`.
- **Playwright E2E (`web/tests/*.spec.ts`):** Covers demo gate auth, deep-link redirects, blocked-tile fallback rendering, Web Worker failure resilience, offline Service Worker shell navigation, 11 viewport sizes (`320×640` to `1920×1080` + enlarged landscape), all 11 interactive demo scenarios, missed-bus/missed-metro recovery with fare accounting, community reporting/corroboration, Raasta Insights moderation/resolution, private incident note isolation from `/insights`, and `en`/`mr`/`hi` i18n persistence.

## 3. Security & Secret Hygiene

- Static scans verified zero hardcoded API keys, private keys, or unsafe DOM sinks (`dangerouslySetInnerHTML`, `eval(`, `new Function`) across `web/src/`.
- Three regenerable Overpass API cache JSON files (`tools/safety/.cache/`, 15.95 MB) were untracked from Git (`git rm --cached`) and excluded via `.gitignore`.
- A local Gmail export (`PPT and Rules and Regulation/Mandatory PPT Template  Pune Hacks 2026.pdf`) containing organizer and participant email addresses was excluded via `.gitignore` so personal addresses are never committed publicly.
