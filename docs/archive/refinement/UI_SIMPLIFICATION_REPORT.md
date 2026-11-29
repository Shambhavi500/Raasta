# UI Simplification Report

Preserved Raasta's Obsidian (`#151618`) dark theme, Electric Lime (`#D4F639`) accents, Roboto Variable typography, transport colors, bottom-sheet layout, and official logo (`logo.png`) while reducing visual clutter via progressive disclosure:

1. **Home Screen (`web/src/Planner.tsx`)**:
   - Replaced the bottom text link with an uncluttered header **Explore demos** pill launching the `DemoSelector` bottom sheet.
   - Moved `Continue` into the sticky bottom `.stage-action` footer with clearer disabled guidance (`Select a destination above`).
2. **Route Comparison (`web/src/Routes.tsx`)**:
   - Default `RouteCard` now shows only essential decision metrics: recommended badge, route name + mode icons, total time + fare, transfer count + walking distance + arrival time, and **one primary recommendation reason**.
   - Detailed waiting time, confidence, geometry provenance, and pros/cons comparisons move inside an expandable **`Why this route?`** `<details>` disclosure.
3. **Journey Details & Active Journey (`web/src/Routes.tsx`, `web/src/ActiveJourney.tsx`)**:
   - `ActiveJourney` prioritizes current step banner, arrival/fare, progress bar, status, `SOS`, `Directions`, and `Report problem`.
   - Completed legs collapse into an expandable `N completed steps` disclosure when `index > 0`.
   - Simulation controls (`Pause`, `Demo 2×`, `Skip`, `End journey`) sit in a subdued secondary bar; simulation ticks smoothly at `100 ms` intervals.
   - Recovery dialog overlays both the faded remaining original route and the selected recovery route on the mini-map.
4. **3-State Responsive Bottom Sheet (`web/src/ui.tsx`, `web/src/styles.css`)**:
   - Added keyboard-accessible and handle-draggable `default`, `expanded`, and `collapsed` sheet modes on mobile viewports (`< 900px`) with internal `.sheet-body` scrolling and sticky primary actions.
