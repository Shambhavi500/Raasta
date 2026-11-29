# Responsive test report

Automated viewport and orientation checks ran in Playwright (`web/tests/responsive.spec.ts`) against the production Vite preview build with OpenStreetMap tile requests blocked (`blockTiles`) so offline map overlays are also exercised. Note that Playwright desktop/mobile viewports and WebKit iPhone 13 emulation simulate CSS dimensions and touch/layout characteristics rather than physical device hardware.

## Viewport matrix (`web/tests/responsive.spec.ts`)

Every viewport ran the welcome gate, planner, departure-time modal (`Escape` close + `Set time` in-viewport assertion), preferences (`Find routes` in-viewport assertion), data checks, route comparison (`View journey details` in-viewport assertion), and journey details (`Start journey` in-viewport assertion), asserting `scrollWidth - clientWidth <= 1` on each screen.

| Device category | Viewport (CSS px) | Browser engine | Outcome |
| --- | --- | --- | --- |
| Small mobile | 320 × 640 | Chromium | Passed |
| Standard Android | 360 × 800 | Chromium | Passed |
| Samsung-class mobile | 384 × 832 | Chromium | Passed |
| Modern iPhone | 390 × 844 | Chromium & WebKit (`iPhone 13`) | Passed |
| Large mobile | 430 × 932 | Chromium | Passed |
| Tablet portrait | 768 × 1024 | Chromium | Passed |
| Tablet landscape | 1024 × 768 | Chromium | Passed |
| Laptop | 1366 × 768 | Chromium | Passed |
| Standard desktop | 1440 × 900 | Chromium | Passed |
| Full HD desktop | 1920 × 1080 | Chromium | Passed |
| Phone landscape + 125% text | 640 × 320 | Chromium | Passed |

## Visual inspection highlights

- **Mobile (`390 × 844`)**: [Welcome](screenshots/mobile/welcome.png), [Planner](screenshots/mobile/planner.png), [Preferences](screenshots/mobile/preferences.png), [Comparison](screenshots/mobile/comparison.png), [Details](screenshots/mobile/details.png), [Active journey](screenshots/mobile/active-journey.png), [Disruption](screenshots/mobile/disruption.png), [Recovery](screenshots/mobile/recovery.png), [Help](screenshots/mobile/help.png), [Arrival](screenshots/mobile/arrival.png), [Feedback](screenshots/mobile/feedback.png), and [Reports](screenshots/mobile/reports.png) show zero horizontal clipping, reachable sticky primary actions, and readable route cards.
- **Tablet (`768 × 1024`)**: [Planner](screenshots/tablet/planner.png), [Preferences](screenshots/tablet/preferences.png), [Comparison](screenshots/tablet/comparison.png), and [Details](screenshots/tablet/details.png) retain the bottom-sheet layout at constrained max content width without over-stretching cards.
- **Desktop (`1440 × 900`)**: [Planner](screenshots/desktop/planner.png), [Comparison](screenshots/desktop/comparison.png), [Details](screenshots/desktop/details.png), [Active journey](screenshots/desktop/active-journey.png), [Recovery](screenshots/desktop/recovery.png), and [Help](screenshots/desktop/help.png) render the persistent split-view map alongside the scrollable journey panel and centered modals.
- **Physical device caveat**: Browser emulation does not verify physical hardware notches, virtual keyboard insets on real iOS Safari/Android Chrome, or real device GPS/dialer handoff. Those remain manual checks on a physical phone.
