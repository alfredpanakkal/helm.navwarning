# Cloudflare Workers deployment

This repository can be deployed as a Cloudflare Worker with Static Assets. The Worker serves the Vite build from `dist/` and forwards the existing server-side API to the current Vercel deployment.

## Architecture

- **Static site:** `npm run build:cloudflare` generates the NAVAREA pages and builds the existing multi-entry Vite site into `dist/`.
- **Worker:** `worker/index.ts` handles the routes that need server-side routing.
- **API compatibility:** `/api/*` is forwarded to `API_ORIGIN` (default: `https://helmwarning.vercel.app`). This preserves the existing Vercel API handlers, Supabase admin authorization, warning-edit audit requirements, and tile proxy without porting Node-specific handlers into the Workers runtime.
- **Data and ingestion:** Supabase and the separate Helm.Warning.Backend ingestion pipeline are unchanged.
- **Vercel:** Keep the existing deployment active. It remains the API origin and a rollback path.

This is a hybrid hosting migration, not a claim that the Vercel API has been ported to Workers.

## Workers Builds setup

Create a Worker using **Workers Builds** and connect `alfredpanakkal/helm.navwarning`.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | repository root |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npx wrangler@4 deploy` |

The committed `wrangler.jsonc` defines the Worker entry point, static asset directory, worker-first routes, API origin, and observability settings. The build deliberately does not bundle `server.ts`; that Express server is not part of the Cloudflare runtime.

## Environment and secrets

- `API_ORIGIN` is a non-secret Worker variable. The committed default points to the verified Vercel origin. Override it in the Worker settings if the API origin changes.
- If you want NAVAREA pages regenerated from the live database during each build, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as **build-time** variables. The generator retains its existing snapshot fallback when live reads are unavailable.
- Keep `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and other server credentials in the existing Vercel project. They are not needed by this Worker because API requests are proxied to Vercel.
- The browser continues to use the existing Supabase publishable key. Never place a Supabase secret/service-role key in a `VITE_*` variable or Worker source.

## Routes preserved

- `/api/*` → existing Vercel API, preserving method, query string, request body, and authorization headers.
- `/api/tiles/carto/:style/:z/:x/:y`, `/api/tiles/osm/:z/:x/:y`, and `/api/tiles/openseamap/:z/:x/:y` → the existing consolidated `/api/tiles` handler with the same query parameters as the Vercel rewrites.
- `/navarea/:region/warning/:slug` → the generated `warning-shell` asset while the browser URL remains unchanged.
- `/sources` → permanent redirect to `/?tab=sources`.
- `/admin` and `/console` retain their static entry points and receive `noindex` and frame-denial headers.
- `public/_headers` preserves the existing site-wide security headers for static assets. The Worker applies the same headers to API and redirect responses.

## Local verification

```sh
npm ci
npm run build:cloudflare
npm run lint
npm test
npx wrangler@4 dev
```

Check the public home page, a generated NAVAREA page, a warning deep link, `/api/admin/verify` (expected 401 without a token), and each tile provider route. Confirm that API responses come from the configured Vercel origin.

## Important limitation

The Worker does not remove the Vercel API dependency. Porting the API handlers later requires an explicit runtime migration: several currently read `process.env`, use Node APIs, and depend on the Vercel request/response contract. Do not copy service-role credentials into the Worker as a shortcut.
