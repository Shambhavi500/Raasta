# Security and privacy review

- The demo gate verifies a fixed code entirely in the browser. It stores a demo-session flag and never asks for a phone number or sends SMS. The gate provides no authorization for private data or services.
- Trip planning runs locally. The app stores versioned demo state, preferences, reports, and feedback in browser storage. The active itinerary is tab-scoped. Reset demo clears Raasta's stored records on the current origin. Other origins and devices have separate storage.
- The map loads OpenStreetMap tiles over HTTPS for visible map areas. Tiles can receive network and browser metadata and the app origin. The app does not request location permission. The worker does not cache third-party tiles.
- Sharing is triggered by the rider and uses a simulated trip point. Emergency telephone links are exposed in the help dialog for the rider to select and confirm. The app grants no camera, microphone, geolocation, payment, or USB permissions.
- Vercel headers set CSP, frame protections, nosniff and referrer policy. Leaflet uses inline styles for overlay position and dimensions. Scripts, worker code and fonts are served from the app origin.
- The production app requires no tokens, credentials, environment variables, analytics, or user accounts. New report inputs have fixed options. Source links are HTTPS, with isolated external tabs.

See [Test results](TEST_RESULTS.md) for checks run against the checkout.
