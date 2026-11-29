# Asset Sources & Provenance

All visual assets inside `Final Presentation V3/assets/` are authentic local project files or direct captures from the running Raasta V3 web application (`web/` on commit `d14f4c4` via `vite preview` at `http://127.0.0.1:4181` / `4183`).

## Logos & QR Code (`assets/logos/`)
- `raasta-logo.png`: Copied directly from official project logo `logo.png` (`1254 x 1254` RGBA).
- `raasta-github-qr.png`: Generated locally with Python `qrcode` pointing to `https://github.com/Shambhavi500/Raasta`.

## Fresh V3 UI Screenshots (`assets/ui-screenshots/`)
Captured with Playwright Chromium with live OpenStreetMap tiles enabled and zero fake/mocked overlays:
- `mobile-welcome.png` (`390x844` @2x): Demo sign-in gate (`123456`).
- `mobile-planner.png` (`390x844` @2x): Home planner with Pune corridor stops and Deccan Gymkhana selected.
- `mobile-preferences.png` (`390x844` @2x): Priority weights and safety-aware routing toggle.
- `mobile-demo-selector.png` (`390x844` @2x): Modal listing all 11 interactive SafeRoute demos.
- `mobile-compare-flagship.png` (`390x844` @2x): Flagship `19:30` WTC Kharadi -> Deccan Gymkhana comparison.
- `mobile-compare-why.png` (`390x844` @2x): Expanded `Why this route?` card for `Bus 235 + Metro` (`67 min`, `Rs 35`, `Street score 50/100`, trade-offs, and local demo cautions).
- `mobile-flagship-active.png` (`390x844` @2x): `19:48` arrival check at Kharadi Gaon (`Has bus 235 arrived?`).
- `mobile-flagship-recovery.png` (`390x844` @2x): `19:48` missed-bus recovery options from Kharadi Gaon.
- `mobile-active-journey.png`, `mobile-recovery-options.png`, `mobile-compare-lighting.png`: Additional scenario captures (`Missed bus`, `Poor lighting concern`).
- `mobile-community.png` & `mobile-report-concern.png` (`390x844` @2x): Community safety feed and 4-step concern submission form.
- `mobile-assist.png` (`390x844` @2x): Browser-only private incident documentation card.
- `mobile-settings-en.png` & `mobile-settings-mr.png` (`390x844` @2x): Settings & Marathi (`मराठी`) UI translation.
- `desktop-compare-flagship.png`, `desktop-recovery.png`, `desktop-community.png`, `desktop-insights.png`, `desktop-insights-resolved.png` (`1440x900`): Desktop split-view planner, recovery modal, community feed, and Raasta Insights before/after resolution.

## Derived UI Component Crops (`assets/ui-screenshots/crop-*.png`)
Cropped directly from the authentic captures above using Pillow (no retouching or altered values):
- `crop-route-card-why.png` (from `mobile-compare-why.png`)
- `crop-community-card.png` (from `mobile-community.png`)
- `crop-insights-action.png` (from `desktop-insights-resolved.png`)
- `crop-insights-metrics.png` (from `desktop-insights-resolved.png`)
- `crop-insights-map.png`, `crop-map-corridor.png`, `crop-missed-bus-card.png`, `crop-recovery-modal.png`
