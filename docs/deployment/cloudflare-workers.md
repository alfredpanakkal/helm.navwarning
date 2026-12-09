# Cloudflare Workers deployment

The production application runs entirely on Cloudflare Workers with Static Assets. No Vercel project or API origin is required.

## Runtime architecture

- **Static assets:** Vite builds the public portal, admin shell, console shell, NAVAREA regional pages, warning-detail pages and sitemap into `dist/`.
- **API runtime:** `worker/index.ts` dispatches the nine production API routes directly to their existing handler logic. It adapts Fetch requests to the application API request/response contract; it does not proxy to another hosting provider.
- **Database and authentication:** Supabase Postgres/PostGIS and Supabase Auth remain external managed services. Server-only operations use the Supabase secret/service-role key through Worker bindings.
- **AI diagnostics:** The admin Gemini diagnostic uses the server-side `GEMINI_API_KEY` binding.
- **Map tiles:** CARTO, OSM and OpenSeaMap requests are served by the Worker tile handler.
- **Ingestion:** The separate `Helm.Warning.Backend` repository and its GitHub Actions ingestion workflows remain unchanged. This frontend Worker does not replace that pipeline.

## Workers Builds settings

Connect `alfredpanakkal/helm.navwarning` to Workers Builds.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | repository root (`/`) |
| Build command | `npm run build:cloudflare` |
| Deploy command | `npx wrangler@4 deploy` |

The Worker name in `wrangler.jsonc` is `helm-navwarning`. The config enables `nodejs_compat` for the existing Supabase SDK, crypto, Buffer and Gemini SDK dependencies.

## Required Worker secrets

Configure these in Workers & Pages → helm-navwarning → Settings → Variables and Secrets. Use encrypted **secrets** for all values below:

- `SUPABASE_URL`: project URL.
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`: server-only Supabase secret/service-role key. Required for privileged sync and admin-table fallback checks.
- `GEMINI_API_KEY`: required for the admin Gemini connectivity diagnostic.
- `CARTO_API_KEY`: required if the CARTO tile provider is enabled.

Never use a Supabase secret/service-role key in a `VITE_*` variable or browser bundle.

## Build-time variables

Configure these as Workers Builds build variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The repository has public publishable-key fallbacks for the existing project, but setting the build variables explicitly is recommended. The publishable key is intended for browser use and must be protected by Supabase RLS.

## API routes hosted directly by the Worker

- `POST /api/admin/login`
- `POST /api/admin/test-gemini`
- `GET /api/admin/verify`
- `GET /api/admin/warning-audit`
- `POST|PATCH /api/admin/warning-edit`
- `GET /api/pipeline/runs`
- `GET /api/supabase/status`
- `POST /api/supabase/sync`
- `GET /api/tiles` plus existing CARTO, OSM and OpenSeaMap URL rewrites

Unknown `/api/*` paths return a local 404. There is no `API_ORIGIN`, Vercel rewrite, or cross-provider API proxy.

## Security and data integrity

- Admin authorization still validates the live Supabase access token and checks immutable `app_metadata` roles (or the existing protected `admin_users` fallback).
- Warning edits retain the current field whitelist, optimistic locking, immutable raw-text rule, geometry conversion, lineage rules and mandatory audit write behaviour.
- Server credentials are read from Worker bindings and never emitted to client-side Vite variables.
- API responses are `no-store`; tile caching retains the existing one-day cache and stale-while-revalidate policy.
- Admin and console shells remain `noindex` and deny framing.
- The Worker does not run the scraper/ingestion pipeline.

## Verification before moving production traffic

1. Run `bun install --frozen-lockfile`, `npm run lint`, `npm test`, and `npm run build:cloudflare`.
2. Configure all required Worker secrets and build variables.
3. Test public pages, warning deep links, admin login/verify, warning edit with audit history, pipeline ledger, Supabase status/sync, and each tile provider.
4. Test missing/invalid admin tokens and confirm failed audit writes still fail warning edits.
5. Attach `navarea.helmology.com` to this Worker only after preview tests pass.

Keep the previous Vercel deployment available as a rollback only during cutover. Once Cloudflare production deployment and domain are verified, Vercel is no longer required by this repository.
