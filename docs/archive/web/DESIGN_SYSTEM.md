# Raasta on the web

The web interface follows the Compose screens and the checked-in planner, preferences, comparison, and active-journey screenshots. The project reel also shows checking routes and comparing recovery alternatives. The sources for exact tokens are `ui/theme/Color.kt`, `Type.kt`, `Theme.kt`, `Shape.kt` and `ui/common/Panels.kt` in the Android source tree.

| Compose role | CSS value |
| --- | --- |
| ElectricLime | `#d4f639` |
| Obsidian | `#151618` |
| ObsidianRaised | `#1f2124` |
| ObsidianHigh | `#2a2c30` |
| Eggshell | `#f4f4f0` |
| MutedOnDark | `#a3a6ad` |
| OutlineOnDark | white at 20% opacity |
| AttentionAmber | `#f59e0b` |
| DangerRed / ErrorOnDark | `#dc2626` / `#f87171` |
| SuccessGreen | `#10b981` |
| MetroAqua | `#38bdf8` |

Use Android's Roboto when available, then browser system sans-serif. Compose's 17 sp body maps to 17 CSS pixels with a 24-pixel line height at the default text size. Titles use the Compose weight hierarchy of 600, 700, and 800. The corner scale is 8, 16, 24, 32, and 34 pixels. Map sheets use 28-pixel top corners. Pill-shaped primary actions have a 56-pixel minimum height. Tap targets for standalone controls are at least 44 pixels.

On narrow screens, preserve the dark map, overlapping bottom sheet, and single-column journey controls. On wider screens, the same panels sit beside a persistent map. Scrollable pages and dialogs keep actions reachable with a keyboard and over safe areas. Text, focus, and iconography convey selections and statuses in addition to color.

The logo comes from the repository's transparent `logo.png` asset (`1254 × 1254` RGBA, mirrored to `docs/brand/raasta-logo.png`, `web/public/brand/`, and Android `raasta_logo.png` / launcher assets) so it sits cleanly on `#151618` without a white rectangular container. Transport and control icons use web equivalents to the Android icons. The current Android emulator uses standard light OpenStreetMap tiles beneath dark Raasta controls. The web uses that current presentation with dark `#151618` polyline casing beneath active walking, bus, metro, and auto paths (plus muted alternative paths in route comparison) so every mode remains readable over street tiles. Schematic segments have a distinct dashed style and label.

The browser entry retains the demo code and identifies the flow as local demo access. It asks for no phone number. Local feedback, estimated street activity, accessibility gaps and simulation status remain visible at their points of use.

In a 390 × 844 Chromium comparison against the fresh Android emulator, the web preferences footer initially scrolled below the first viewport. The primary action now stays at the bottom while the content scrolls. Follow-up checks at 320 × 640, 360 × 800, 390 × 844, 768 × 1024, 1366 × 768 and 640 × 320 with enlarged root text confirmed the action stayed within the viewport without horizontal overflow. The mobile planner also uses a shorter map above the trip fields, closer to the current emulator layout.
