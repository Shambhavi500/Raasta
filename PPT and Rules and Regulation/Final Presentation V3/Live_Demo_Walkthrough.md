# Raasta V3 | Live Demo Walkthrough

**Setup before presenting:**
1. Open terminal in `web/` and run `npm run preview -- --host 127.0.0.1 --port 4173` (or open the running local dev server via `npm run dev`).
2. Open browser at `http://127.0.0.1:4173` (have desktop viewport ready, or DevTools responsive `390 x 844` optional).
3. If needed, reset clean demo state via **Settings -> Reset demo data -> Confirm reset** before entering the room.

---

### Reliable 90-Second Live Demo Sequence

1. **Demo Access (`/`):**
   - Enter the 6-digit demo code `123456` and click **Verify and continue**.
   - Note aloud: *"No phone number or SMS OTP is collected in this demo."*

2. **Launch Flagship Scenario (`Explore demos`):**
   - Click **Explore demos** -> select **Flagship: Evening commute to resolution**.
   - App navigates to `/compare` for **World Trade Center, Kharadi -> Deccan Gymkhana · 19:30** (`Cost, Convenience · Safety-aware`).
   - Point out the live Pune road & Aqua Line Metro geometry on the map, `Bus 235 + Metro` (`67 min`, `Rs 35`), the timetable gap caution (`235 timetable ends at 16:00. Later waits are estimated.`), and expand **Why this route?** to show trade-offs and local footpath report evidence.

3. **Simulate Disruption Recovery (`/details` -> `/journey`):**
   - Click **View journey details** -> **Start journey**.
   - Click **Skip to next step** once to reach **Kharadi Gaon** at `19:48`, where the simulator asks **"Has bus 235 arrived?"**.
   - Click **It didn't come** to open **My bus didn't come: other options** (`19:48`, `From Kharadi Gaon`).
   - Show how **Auto + Metro** (`56 min`, `Rs 152`, `7 min later`) and **Bus 234 + Metro** (`83 min`, `Rs 45`) compare against waiting for Bus 235 (`69 min`, `Rs 35`), with `Rs 0 already paid` tracked transparently. Close the modal or apply a recovery route.

4. **Community Safety & Reporting (`/community` -> `/community/report`):**
   - Click the **Community** tab in the bottom navigation.
   - Show an active moderated concern (`Poor lighting` at `Kharadi Gaon · Bus 235`, expiry date, confirmation count) and click **Confirm concern**.
   - Click **Report a concern**, choose **Broken streetlight** (or **Unsafe crossing**), select **Kharadi Gaon & Bypass**, enter a short note, check the coarse-area consent box, and click **Submit concern**.

5. **Institutional Resolution (`/insights`):**
   - Click **Open Raasta Insights (institutional view)** (or navigate to `/insights`).
   - Filter **Needs review** -> click **Approve (Moderate)** -> assign to **PMC Streetlight & Electrical Cell** -> click **Mark resolved**.
   - Point out the live recalculation of **Verified reports resolved**, **Resolution rate**, and **Median time to resolution**, plus the explicit label noting seeded demonstration data.

6. **Privacy & Multilingual Bonus (if judges ask, `/assist` & `/settings`):**
   - Show **Assist**: selective trusted-contact share toggles (`2h` expiring, revocable token) and the separate **Private incident documentation** section (`localStorage` only, never visible in `/insights`).
   - Show **Settings**: instant switch between **English**, **मराठी (Marathi)**, and **हिन्दी (Hindi)**.
