# Test results

All web checks below ran after the final edit to `web/src/LeafletMap.tsx`, `web/src/ActiveJourney.tsx`, `web/src/styles.css`, and `web/tests/journey.spec.ts`.

## Web checks (`web/`)

| Check | Command | Outcome | Notes |
| --- | --- | --- | --- |
| ESLint | `npm run lint` | Passed | 0 errors, 0 warnings across `web/` |
| TypeScript | `npm run typecheck` | Passed | `tsc --noEmit` clean |
| Unit & Kotlin parity suite | `npm test` (`vitest run`) | **42 / 42 passed** (261 ms) | Covers all 37 shared `algorithm-parity.tsv` fixtures (planning, fares, ranking, recovery, street comparison, activity heat spots) plus 5 boundary/corrupt-graph checks |
| Production build & SW | `npm run build` | Passed (462 ms) | Built `dist/` and generated `dist/sw.js` precaching same-origin assets including transparent `logo.png` brand icons |
| End-to-end & responsive suite | `npm run test:e2e` (`playwright test`) | **33 passed, 27 skipped, 0 failed** (29.9 s) | Chromium, Firefox, and WebKit (`iPhone 13`); 27 skips are explicit browser-scoped specs in `planner.spec.ts` and `responsive.spec.ts` |
| Automated accessibility | `@axe-core/playwright` (in `planner.spec.ts`) | **0 violations** | Tested WCAG 2.0/2.1 A and AA rules on `/welcome` and `/preferences` |
| Live OpenStreetMap tiles | Playwright Chromium against `vite preview` | Passed | 4 tiles loaded (`naturalWidth > 0`), 0 console/CSP/page errors |
| Dependency vulnerabilities | `npm audit --omit=dev` | **0 vulnerabilities** | Production runtime dependencies clean |
| Secret & unsafe-DOM scan | PowerShell `Select-String` across `web/` | Passed | No `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, hardcoded secrets, or `.env*` files |

## E2E coverage summary

- **Authentication & session persistence**: empty/wrong code errors, valid `123456` sign-in, deep-link redirect and persistence across reload (`chromium`, `firefox`, `webkit`).
- **Corridor search & preferences**: unavailable search query, clear search, origin/destination switching, departure time dialog, preference toggles, reload preservation (`chromium`, `firefox`, `webkit`).
- **Map fallback & street layers**: blocked OSM tiles fallback status, visible route polylines and zoom/fit controls, street comparison toggle (`Shortest` vs `Safety route`), `Estimated mapped activity` layer, labelled `Synthetic crime demo layer` (`chromium`, `firefox`, `webkit`).
- **Active simulation & disruption recovery**: boarding prompt, reload persistence during simulation, `SOS` dialog + `tel:112` confirmation link + nearby mapped places, `I missed a connection` and `It didn't come` recovery dialogs, `.recovery-map` rendered polyline bounds check, `Auto all the way` reroute, arrival, feedback, local report `Verify`/`Reject` persistence, and `Reset demo` (`chromium`, `firefox`, `webkit`).
- **Failure & offline resilience**: offline Service Worker shell calculation after disconnecting (`chromium`), aborted `street_graph.bin` fallback (`chromium`, `firefox`, `webkit`), aborted main script reload recovery (`chromium`).

## Android checks (`app/`)

- **Current host status (`.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug`)**: **Blocked by environment** — Gradle failed before task execution because `ANDROID_HOME` is unset and no Android SDK (`app/local.properties`) is installed on this Windows host.
- **Earlier SDK-backed audit (documented in [Bug register](BUG_REGISTER.md) and [Algorithm parity report](ALGORITHM_PARITY_REPORT.md))**: Passed 56–57 Android unit tests (including `RouterTest.syntheticCrimeZonesAreOverlayOnly` and `WebParityTest`) and assembled the debug APK when run against JDK 25, Gradle 9.5.0, Android Platform 37.0, and Build Tools 36.0.0.
