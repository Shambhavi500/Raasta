# Raasta V3 | 5-Minute Pitch Script (Pune Hacks 2026)

**Team:** Team Peach | **Presenter:** Shambhavi Patil | **Track:** PS 01: SafeRoute

---

### Slide 1: Pune Hacks by Nerds Room (0:00 – 0:25)
"Good morning judges. I am Shambhavi Patil from Team Peach, presenting Raasta for Problem Statement 01: SafeRoute, Women, Safety and Public Spaces. Let us follow one everyday scenario: a woman finishing work at World Trade Center, Kharadi at 7:30 PM who needs to get home to Deccan Gymkhana across Pune. Safety starts before an emergency, with informed decisions before she steps onto the street."

### Slide 2: Problem Statement (0:25 – 1:05)
"Daily commuters face three connected problems. First, uncertain journeys: riders cannot easily compare walking distance, street context, and evening timetable gaps in one place. Existing safety tools focus almost entirely on emergency panic buttons. Second, disrupted connections: if Bus 235 never arrives at Kharadi Gaon after dark, the commuter has to re-evaluate remaining options, transfers, and auto fares alone. Third, limited accountability: broken streetlights or damaged footpaths are hard to report safely, and commuters rarely know if any civic or campus team acted on them. A journey should not become uncertain simply because one connection fails."

### Slide 3: Your Solution (1:05 – 1:50)
"Raasta V3 covers the full journey lifecycle: Plan, Compare, Travel, Recover, Report, and Resolve. First, informed journey decisions: commuters compare Bus, Metro, Auto, and Walk side-by-side with explicit source basis, cautions for timetable gaps, and mapped street context. Second, intelligent recovery: when a bus or metro connection fails, Raasta recomputes remaining alternatives from that stop while preserving the commuter's priorities and accounting for fares already paid. Third, community and institutional accountability: implemented in Local Demo mode with an optional Supabase RLS backend, moderated coarse-area reports flow into Raasta Insights for action and resolution. Importantly, Raasta never guarantees route safety and clearly distinguishes snapshots from estimates."

### Slide 4: Key Features (1:50 – 2:40)
"Here are the five verified capabilities in Raasta V3. One: explainable multimodal planning with custom weights for Time, Cost, Convenience, and Accessibility, plus 'Why this route?' trade-offs. Two: missed-bus, missed-metro, and service-disruption recovery from Kharadi Gaon and Ramwadi. Three: 4-step consensual concern reporting across 10 categories with duplicate detection, session-deduplicated corroboration, and automatic 7-to-30-day expiry. Only moderated, active, non-expired reports affect route ranking. Four: privacy-first Assist tools, including 2-hour revocable trusted-contact shares, strictly browser-isolated private incident notes that never reach public feeds or Insights, 112/1091 dialer confirmation, and live English, Marathi, and Hindi language switching. Five: Raasta Insights, a separate dashboard for moderation, agency assignment, and resolution."

### Slide 5: Demo / Product (2:40 – 3:35)
"Let us walk through the 19:30 WTC Kharadi to Deccan Gymkhana scenario directly in Raasta V3. Comparing routes shows Bus 235 plus Metro at 67 minutes and 35 rupees against Auto plus Metro at 164 rupees, rendered on real Pune road and Aqua Line geometry. Starting the trip advances to Kharadi Gaon at 19:48. Because Raasta has no live vehicle GPS, it honestly prompts: 'Has bus 235 arrived?'. Tapping 'It didn't come' opens recovery alternatives from Kharadi Gaon, comparing waiting for Bus 235 against Metro Shuttle 20, Bus 234, and Auto plus Metro at 152 rupees. If she spots an unlit streetlight, she submits a coarse-area report in Community, and in Raasta Insights an operator assigns it to the PMC Streetlight Cell and marks it resolved."

### Slide 6: Build Process (3:35 – 4:10)
"Technically, Raasta pairs bundled transit and OpenStreetMap street snapshots with a deterministic TypeScript planning engine running street analysis in a Web Worker, matching our Kotlin Android engine across 42 unit parity tests. In V3, we rebuilt our route geometry pipeline so all 67 corridor segments follow actual Pune streets and Metro tracks with zero validation errors, added an offline service worker so planning and recovery work even when map tiles fail, and added a Supabase PostgreSQL schema with Row-Level Security. Every build is verified with ESLint, TypeScript, 50 Vitest unit tests, and 24 Playwright Chromium end-to-end tests."

### Slide 7: Impact & Use Case (4:10 – 4:35)
"Raasta serves women and gender-diverse commuters, college students, and office commuters for free, while offering institutional SaaS via Raasta Insights to campuses, IT parks, transit operators, and civic cells. Insights tracks verified reports resolved, resolution rate, median time to first action, median time to resolution, recurring hazard areas, and rider confidence scores, clearly labeling seeded demo records."

### Slide 8 & 9: Future Scope & Thank You (4:35 – 5:00)
"After V3, our three-stage roadmap begins with a Kharadi-Vanaz commuter pilot and native-language audit, moves to authenticated Supabase institutional onboarding, SMS share relays, and step-free accessibility audits, and scales responsibly as official PMPML and Metro live feeds become available. Better-informed journeys. More accountable communities. Thank you, and I would love to show the live app."
