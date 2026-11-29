# SafeRoute Architecture (Raasta Phase III)

Raasta Phase III transforms the Pune Kharadi–Vanaz multimodal commute prototype into an end-to-end urban mobility, community safety, and institutional accountability platform while preserving Raasta's Obsidian (`#151618`) & Electric Lime (`#D4F639`) identity and deterministic planning core.

## Navigation & Application Structure

### Passenger App (`/` — Bottom Navigation)
Visible on passenger hub views (`/`, `/community`, `/community/report`, `/assist`, `/settings`):
1. **Journey (`/`)** — Map-led multimodal planner (`Bus`, `Metro`, `Auto`, `Walk`), live disruption recovery (`missed bus`, `missed metro`, `service outage`), real Leaflet corridor geometry, and progressive disclosure of route reasoning.
2. **Community (`/community`, `/community/report`)** — Consensual 4-step public-space safety/lighting/footpath reporting, coarse corridor selection (`corridorAreas`), category-specific expiry (`7–30 days`), session-deduplicated corroboration, duplicate detection, offline queueing (`syncState: 'pending_sync'`), and full status history inspection.
3. **Assist (`/assist`)** — Consent-based selective journey summary sharing with expiring (2h), revocable tokens (`TrustedShareRecord`) and a completely separate **Discreet Private Incident Record** (`PrivateIncidentNote`) stored exclusively in local browser storage with explicit warnings and one-click export/deletion. Emergency quick actions (`112`, `1091`) always require explicit confirmation.
4. **Settings (`/settings`)** — Live multilingual selector (**English**, **मराठी**, **हिन्दी** persisted via `raasta:v2:lang`), data-provider status & sync check (`Local Demo` vs `Connected Supabase`), selective private data purge, demo reset, and entry point to institutional views.

### Institutional View (`/insights`)
A dedicated accountability dashboard separated from the passenger bottom bar:
- **Live Impact Metrics**: Computes active concerns, reviewed concerns, verified resolved counts, resolution rate (%), median time to first action (hours), median time to resolution (hours), recurring hazard clusters, and post-journey decision confidence scores (`1–5`). Explicitly labels seeded demo metrics when present.
- **Coarse Corridor Map**: Renders aggregated corridor areas only—never exposing passenger movement or private incident notes.
- **Accountability Workflow Queue**: Transitions concerns across `AWAITING_REVIEW` / `CORROBORATION_REQUESTED` -> `MODERATED` -> `ASSIGNED` -> `IN_PROGRESS` -> `RESOLVED` (or `REJECTED` / `EXPIRED`) with audit history entries and resolution notes.

## Trust Boundaries & Bounded Planner Integration
- **Separation of Stores**: Public concern reports (`raasta:v2:public-concerns`), discreet private notes (`raasta:v2:private-incidents`), and trusted share tokens (`raasta:v2:trusted-shares`) live in strictly isolated stores. Private notes never feed `/insights` or public ranking.
- **Sensitive Categories**: `HARASSMENT_CONCERN` and `ISOLATED_WAIT_AREA` force coarse area representation only (`placeName = area.label`) and omit exact location metadata.
- **Bounded Planning Integration (`toPlannerEvidence`)**: Only `MODERATED`, `ASSIGNED`, and `IN_PROGRESS` non-duplicate, non-expired public concerns convert into planner `Evidence`. Unreviewed, rejected, expired, and resolved concerns never penalize routes; moderated reports apply bounded ranking penalties and route cautions without altering travel duration or official fares.

## Storage & Backend Architecture (`storageProvider.ts` & `supabase/migrations/001_saferoute_schema.sql`)
- Runs offline-first in **Local Demonstration Mode** with realistic seeded Pune examples (`demo-concern-1..3`) when Supabase env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are absent.
- Ready for Supabase PostgreSQL when credentials are configured, backed by Row Level Security (RLS) policies in `supabase/migrations/001_saferoute_schema.sql` ensuring public readers see only coarse approved/non-rejected views, reporters cannot self-moderate/resolve, and private records remain strictly user-scoped.
