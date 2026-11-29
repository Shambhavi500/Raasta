# Raasta V3 | 3-Minute Pitch Script (Pune Hacks 2026)

**Team:** Team Peach | **Presenter:** Shambhavi Patil | **Track:** PS 01: SafeRoute

---

### Slide 1: Cover (0:00 – 0:15)
"Good morning judges. I am Shambhavi Patil from Team Peach, presenting Raasta for Problem Statement 01: SafeRoute. Imagine a woman leaving work at World Trade Center Kharadi at 7:30 PM to commute home to Deccan Gymkhana in Pune."

### Slide 2: Problem Statement (0:15 – 0:40)
"Most commuter safety apps rely on a panic button after an emergency begins. Our challenge is broader: first, uncertain journeys with no clear information on walking stretches, street activity, or late-evening schedule gaps; second, disrupted connections when a bus fails to arrive; and third, limited accountability when broken streetlights or damaged footpaths go unresolved. A journey should not become uncertain simply because one connection fails."

### Slide 3: Your Solution (0:40 – 1:05)
"Raasta V3 addresses the full commute lifecycle: Plan, Compare, Travel, Recover, Report, and Resolve. Before leaving, commuters compare bus, metro, auto, and walking options with clear trade-offs and explicit labels separating published timetables from estimates. During a trip, Raasta recalculates alternatives if a connection fails. And through Community and Raasta Insights, public-space concerns reach institutions."

### Slide 4: Key Features (1:05 – 1:30)
"Raasta V3 provides five working capabilities: explainable multimodal planning across Bus 235, Bus 234, Metro, Auto, and Walk; missed-connection recovery with cumulative fare tracking; consensual 4-step coarse-area reporting with 7 to 30 day expiry; privacy-first Assist with expiring 2-hour trusted-contact shares, isolated browser-only private notes, and English, Marathi, and Hindi support; and Raasta Insights for institutional review and resolution."

### Slide 5: Demo / Product (1:30 – 2:05)
"In our flagship 19:30 Kharadi-to-Deccan journey, Raasta compares Bus 235 plus Metro at 67 minutes and 35 rupees against Auto plus Metro at 164 rupees, showing real road and Aqua Line geometry. At Kharadi Gaon at 19:48, because Raasta has no live bus GPS, it asks the rider to confirm boarding. Tapping 'It didn't come' immediately compares recovery options from Kharadi Gaon. An unlit streetlight reported in Community is then approved, assigned to the PMC Streetlight Cell, and resolved in Raasta Insights."

### Slide 6: Build Process (2:05 – 2:25)
"Built with React 19, TypeScript, Vite, and Leaflet alongside our Kotlin Android app, Raasta runs deterministic planning and Web Worker street analysis locally with an offline service worker, backed by an optional Supabase PostgreSQL RLS schema. All 67 corridor route segments pass geometry validation, alongside 50 passing unit/parity tests and 24 Playwright Chromium end-to-end checks."

### Slide 7: Impact & Use Case (2:25 – 2:45)
"Raasta serves women and gender-diverse commuters, students, and daily passengers for free, while providing institutional SaaS through Raasta Insights for campuses, employers, and civic teams. Insights computes verified reports resolved, median time to action, recurring hazard clusters, and rider confidence."

### Slide 8 & 9: Future Scope & Thank You (2:45 – 3:00)
"Next, we will run a Kharadi-Vanaz corridor pilot with local commuters, enable live Supabase institutional roles and SMS share relays, and integrate official PMPML and Pune Metro feeds as available. Better-informed journeys. More accountable communities. Thank you."
