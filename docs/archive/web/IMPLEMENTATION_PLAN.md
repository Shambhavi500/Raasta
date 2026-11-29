# Raasta web implementation plan

1. Inspect Android source, generated corridor inputs, screenshots and reel. Attempt the Android baseline build and record device availability.
2. Correct reproducible Android defects and retain Compose screens and saved data. Use the corrected planner as the behavioural reference.
3. Build a standalone frontend under `web/`. Import Android's corridor and street assets at build time. Keep the browser planner local and run street analysis off the main thread.
4. Recreate Raasta's welcome, planner, preferences, checks, comparison, details, active journey, help, disruption, recovery, feedback and reports screens. Use Leaflet with bundled geometry and optional OpenStreetMap tiles.
5. Exercise the passenger flow and failure scenarios in Playwright. Inspect real screenshots across mobile, tablet and desktop. Retest after fixes.
6. Verify clean builds, dependencies, local storage boundaries, offline shell and deployment configuration. Document results and commit tested milestones on `raasta-web`.

The repository already contains the Android visual references. New device captures depend on an Android SDK, bootable emulator or connected device. Vercel deployment is performed by the repository owner.
