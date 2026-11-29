# Security & Privacy Review

- **Dependency audit**: `npm audit --omit=dev` reported `0` vulnerabilities.
- **Static DOM & secret scan**: `Select-String` across `web/src`, `tools/geometry`, and `web/index.html` found `0` occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, hardcoded API keys/tokens, or `.env` files.
- **CSP & Security Headers (`web/vercel.json`)**: Preserved strict `Content-Security-Policy` (`default-src 'self'; script-src 'self'; img-src 'self' https://tile.openstreetmap.org data:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` blocking `camera`, `microphone`, `geolocation`, `payment`, and `usb`.
- **Privacy**: No phone number collection, no live GPS tracking, no external analytics, and no user-facing claims of guaranteed personal safety or live emergency dispatch. Synthetic `crime_zones.json` stays opt-in and excluded from scoring.
