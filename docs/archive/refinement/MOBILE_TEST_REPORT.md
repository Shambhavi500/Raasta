# Mobile & Responsive Verification Report

Tested via Playwright (`web/tests/responsive.spec.ts`, `web/tests/demos.spec.ts`, `web/tests/journey.spec.ts`) with horizontal overflow checks (`scrollWidth - clientWidth <= 1`), sticky primary-button viewport assertions, and real mobile/desktop screenshot inspection:

| Viewport | Browser(s) | Outcome | Notes |
| --- | --- | --- | --- |
| `320 × 640` | Chromium | Passed | No horizontal overflow; `Find routes`, `View journey details`, `Start journey` remain in viewport. |
| `360 × 800` | Chromium | Passed | Verified planner, departure dialog, preferences, checks, comparison, details. |
| `384 × 832` | Chromium | Passed | Clean bottom-sheet flex layout and internal scroll. |
| `390 × 844` | Chromium, WebKit (`iPhone 13`) | Passed | Verified 8 demos, bottom-sheet cycle (`default` → `expanded` → `collapsed`), missed-bus recovery, SOS dialog. |
| `430 × 932` | Chromium | Passed | Large-phone layout clean. |
| `640 × 320` (landscape, 125% text) | Chromium | Passed | `@media (max-width: 899px) and (min-height: 520px)` falls back to scrollable page on short landscape phones so controls remain reachable. |
| `768 × 1024` | Chromium | Passed | Tablet layout clean. |
| `1024 × 768` | Chromium | Passed | Desktop split view (`map` + right sheet) clean. |
| `1366 × 768` | Chromium | Passed | Desktop split view clean. |
| `1440 × 900` | Chromium, Firefox | Passed | Verified full recovery, reporting, and zoomed geometry views. |
| `1920 × 1080` | Chromium | Passed | Desktop split view clean. |
