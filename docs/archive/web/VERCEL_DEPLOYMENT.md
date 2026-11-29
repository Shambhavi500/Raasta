# Vercel deployment

1. Import the Raasta repository into Vercel from the `main` branch (or `raasta-web` where mirrored).
2. Set the project's Root Directory to **web**. Keep **Include source files outside of the Root Directory in the Build Step** enabled. The browser bundles the checked-in Android corridor and street graph from `app/app/src/main/assets`.
3. Select **Vite** as the Framework Preset. Use Node.js **24.x** or another supported version allowed by `web/package.json`.
4. Confirm Install Command `npm ci`, Build Command `npm run build`, and Output Directory `dist`. These values are also in `web/vercel.json`.
5. Leave Environment Variables empty and deploy. The app uses static files and requires no server, backend, SMS provider, accounts, or map key.
6. Open the generated HTTPS URL. Run the [demo walkthrough](DEMO_WALKTHROUGH.md), reload `/preferences` during planning and `/journey` during the demo, and confirm route lines remain visible with tile requests blocked.

The repository contains no deployed URL. Check the Vercel response for the configured CSP, browser permissions, and service-worker cache headers. HTTPS enables the optional service worker and the Web Share API on supported browsers.

[Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Vercel monorepo source inclusion](https://vercel.com/docs/monorepos/monorepo-faq) · [Project configuration](https://vercel.com/docs/project-configuration/vercel-json)

## Local startup

From the Git checkout root:

```powershell
cd web
npm ci
npm run dev
```

Open the Local URL printed by Vite. For a production preview with the service worker, run `npm run build` followed by `npm run preview`.
