# Official Judging Criteria Alignment (Pune Hacks 2026 | PS 01 SafeRoute)

Source: `Nerds_Room_Impact_Driven_Hackathon_PS-1.pdf` (Page 3 & Page 12).

| Criterion | Weight | How the Presentation Addresses It | Slide Mapping |
|---|---:|---|---|
| **Problem understanding** | 20% | Anchors the deck in an evening Pune commuter scenario and breaks down three specific PS 01 gaps: uncertain journeys, disrupted connections, and limited accountability, without panic-button clichés or fabricated statistics. | Slides 1, 2 |
| **Working software** | 25% | Demonstrates the verified V3 web application through fresh mobile and desktop screenshots from a single consistent 19:30 Kharadi-to-Deccan journey (`Bus 235 + Metro`, `19:48` missed-bus recovery at Kharadi Gaon, and `Raasta Insights` resolution) backed by 11 interactive demos and a live walkthrough. | Slides 3, 4, 5, 6 |
| **Impact potential** | 20% | Shows the complete accountability loop (`Identify -> Report -> Moderate -> Assign -> Resolve`), defines primary commuters and institutional partners, surfaces real `Raasta Insights` metric computations (explicitly labeled as seeded demo metrics), and states the free-for-individuals / institutional-SaaS sustainability model. | Slides 7, 8 |
| **Innovation & usability** | 15% | Highlights progressive disclosure (`Why this route?` deltas, basis labels, cautions), Web Worker street-context routing, offline service-worker resilience, and English/Marathi/Hindi UI support. | Slides 3, 4, 5 |
| **Feasibility & scale** | 10% | Presents the actual V3 architecture (`corridor.json`, `street_graph.bin`, 67-segment `route_geometry.json`, deterministic TS/Kotlin parity, Supabase RLS schema) alongside verified geometry, unit, and Playwright E2E test evidence, plus a realistic 3-stage pilot-to-expansion roadmap. | Slides 6, 8 |
| **Responsible design** | 10% | Emphasizes strict non-guarantee language, separation of private incident notes from public reports and `Raasta Insights`, coarse-area masking for sensitive categories, automatic report expiry (`7-30 days`), bounded `toPlannerEvidence()` ranking integration, and explicit confirmation before dialing `112`/`1091`. | Slides 2, 3, 4, 6, 8 |
