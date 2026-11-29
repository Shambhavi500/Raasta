# Final verification

## Scope completed

- **Android preservation & bug fixes**: Fixed synthetic crime scoring isolation (`SafetyModel.kt`, `SafetyUi.kt`, `strings.xml`, `RouterTest.kt`), ticker pause during disruption/recovery review (`TripViewModel.kt`, `JourneyScreen.kt`), process-restoration routing guard (`RaastaApp.kt`), narrow walking-leg button layout (`JourneyScreen.kt`), and Kotlin-to-web parity fixture coverage (`WebParityTest.kt`).
- **Web application (`web/`)**: Implemented the complete React + TypeScript + Vite SPA replicating Raasta's dark Obsidian / ElectricLime design system, local demo gate (`123456`), Pune corridor planner, preferences, data-check transparency, route comparison, route details, Web Worker street routing (`street_graph.bin`), Leaflet map with OSM tiles and bundled fallback overlays, simulated active journey, missed-connection/missed-bus recovery, help modal (`tel:` confirmation, Web Share + clipboard/text fallback, nearby mapped places), local feedback/reports, and revisioned offline Service Worker (`sw.js`).
- **Web defects resolved during visual inspection**: Fixed zero-size initial `fitBounds` inside `<dialog>` for `.recovery-map` (`LeafletMap.tsx`), added `< 280px` mini-map padding clearance, and adjusted mobile active-journey map height + boarding scroll alignment (`styles.css`, `ActiveJourney.tsx`).

## Acceptance verification status

- `web/` lint, `tsc --noEmit`, 42 Vitest parity/engine tests, Vite production build, and 33 active Playwright checks across Chromium, Firefox, and WebKit all pass after the final code edit.
- Lighthouse mobile audit on local production preview measured Performance 99, Accessibility 100, Best Practices 100, and SEO 100.
- Live OpenStreetMap tile rendering verified under the configured `vercel.json` CSP (`4/4` loaded tiles, zero console/CSP errors).
- `npm audit --omit=dev` reported 0 vulnerabilities; no `.env` files, secrets, or unsafe HTML sinks exist in `web/`.

## Known remaining gaps and manual checks

1. **Android Gradle on this host**: Re-running `:app:testDebugUnitTest` and `:app:assembleDebug` is blocked on this machine because no Android SDK is installed (`ANDROID_HOME` unset). Re-run on a workstation with Android SDK 37 / Build Tools 36 before cutting a release APK.
2. **Physical phone validation**: Browser tests used Playwright desktop/mobile viewports and WebKit iPhone 13 emulation. Test the deployed Vercel HTTPS URL on physical Android Chrome and iOS Safari for OS safe-area/notch geometry, soft keyboard insets, Service Worker installability, `tel:` handler invocation, and Web Share sheet behavior.
3. **Vercel deployment**: No live deployment URL exists in the repository; follow [Vercel deployment](VERCEL_DEPLOYMENT.md) to deploy `web/` from `raasta-web`.
4. **Input data limitations**: Schedules (`corridor.json`), street activity/opening hours (`street_graph.bin`), and unknown step-free access remain static demonstration snapshots rather than live transit or safety feeds.
