# Surgical implementation plan — remove CARTO, keep OpenStreetMap

**Status:** Proposed implementation plan; documentation-only PR at this stage.
**Baseline inspected:** `main` at `97da7735e4853cfeb438c6ba2a403e34076d96fe` (2026-12-28).
**Source request:** [REMOVE_CARTO_KEEP_OSM_SOURCE.md](./REMOVE_CARTO_KEEP_OSM_SOURCE.md).
**Goal:** Remove CARTO from public and admin basemap choices and remove its server-side tile proxy, while retaining OpenStreetMap and all unrelated map layers/overlays. Do not introduce another provider.

## 1. Verified baseline and corrections to the supplied plan

The following details were confirmed against the stated baseline:

- Public preferences in `public/assets/js/public.js` allow `auto`, `osm`, `carto-voyager` and `carto-dark`. The default preference is `auto`; its current resolver selects CARTO Dark Matter for dark/night appearance.
- Public CARTO layer definitions point to `/api/tiles/carto/...`.
- `index.html` contains desktop and mobile CARTO radio options.
- Admin `src/config/mapLayers.ts` contains three CARTO entries: `carto-voyager`, `carto-dark` and `carto-positron`. The current map-layer configuration also includes three non-CARTO base layers; preserve these, including Esri Ocean and OpenSeaMap base.
- `api/tiles/index.ts` contains CARTO, OSM and OpenSeaMap provider handling. Its OSM upstream currently uses randomized `a`, `b`, `c` subdomains and a generic User-Agent. Its response cache policy is currently 1 day.
- `worker/index.ts` rewrites the CARTO path and declares `CARTO_API_KEY` in `WorkerEnv`.
- `server.ts` contains a CARTO tile route. `server/securityHeaders.ts` includes the CARTO tile host in `img-src`.
- The source plan's suggested test count of three admin base layers is consistent with removing only the three CARTO entries; tests must assert the exact retained IDs, not only the count.
- `AGENTS.md` requires small themed commits, read-back verification and a draft PR. It also says the maintainer, not the agent, merges the PR. No root `CLAUDE.md` was found at baseline.

**Important adjustment:** the supplied plan says to remove the CARTO backend only after Steps 1 and 2 are “live”. A single PR cannot safely depend on an intermediate production deployment. This plan instead uses ordered commits and a whole-PR release gate: remove all callers and UI first, prove no CARTO requests remain, then remove the backend in a later commit on the same branch. Do not deploy an intermediate state.

## 2. Scope and invariants

### In scope

1. Public map: OpenStreetMap is the only selectable and resolved public basemap.
2. Admin map: remove the three CARTO base layers while preserving all non-CARTO base layers and overlays.
3. CARTO backend: remove only the CARTO-specific route, provider branch, Worker rewrite/binding, CSP host and configuration references after caller removal.
4. OSM policy alignment: use the canonical OSM tile hostname, an identifiable application User-Agent, and a compliant cache policy in both Worker and local Express proxy paths.
5. Tests, user-facing help text, deployment docs and project instructions that refer to CARTO proxy behaviour.

### Must remain unchanged

- Leaflet remains the map engine.
- OSM remains the public basemap; no replacement provider is added.
- Esri Ocean admin base, Esri soundings, OpenSeaMap base/seamarks and all other non-CARTO layers remain.
- Warning geometries, overlays, selection, filters, route planning, map centre/zoom, attribution for retained providers and layer ordering remain.
- Admin authentication/role checks, RLS, rate limiting and unrelated API behaviour remain.
- Mobile layout and desktop/mobile settings structure remain.
- No warning data, parser, Supabase schema/data, DNS, hosting, production secrets or unrelated Worker routes are changed.

## 3. Execution phases

Each phase is a separate small commit on one feature branch. The PR remains draft until all code phases and CI checks pass. Do not merge or deploy.

### Phase 0 — preflight and secret response

**Files / inspection**
- Re-scan the complete repository for `CARTO`, `carto-`, `basemaps.cartocdn.com`, `CARTO_API_KEY`, `/api/tiles/carto` and `CARTO Voyager`.
- Inspect all matches, including archived docs, test fixtures, comments, generated files, project instructions and both public/admin map entry points.
- Confirm whether `docs/archive/CODE_REVIEW.md` still contains the exposed CARTO key. Never print or copy its value into a PR, issue, log or report.

**Required maintainer action**
- Revoke/rotate the exposed key in the CARTO dashboard immediately. Removing the text from the current branch does not remove it from public Git history.
- If the key was also configured in Cloudflare, remove that secret after the CARTO integration has been removed and the deployment owner confirms the change window.
- Do not attempt history rewriting or force-push to erase the old value.

**Implementation**
- Remove the key from the current version of the archived review document if present, replacing it with a neutral note such as `[REDACTED — revoked; historical exposure]`. Do not alter unrelated archive content.
- Search the actual repository instructions for the obsolete “never weaken the CARTO proxy” rule. Update it only if it exists; do not invent or rewrite a rule in `AGENTS.md`.

**Gate**
- No live credential value is present in the current branch diff, test output or PR description.
- Credential revocation is confirmed by the maintainer before any deployment. Code work may continue while this external action is pending.

### Phase 1 — public map and saved preferences

**Files**
- `public/assets/js/public.js`
- `index.html`
- `public/manual/index.html`
- `scripts/ux-audit/tests/public-portal-performance.spec.ts`
- Any additional public-map caller found during Phase 0.

**Changes**
1. Restrict accepted public basemap preferences to `auto` and `osm`. Keep `auto` as the internal/default preference so existing preference structure remains stable.
2. Make `resolveBaseMapId` resolve to `osm` for every theme and system appearance. Do not change theme selection itself.
3. Remove only the public CARTO layer definitions and CARTO-specific attribution branch.
4. Remove the two CARTO radio choices from both desktop and mobile settings. Update the explanatory copy to state that OpenStreetMap is the base map.
5. Remove CARTO attribution text, retaining OSM and OpenSeaMap attribution.
6. Remove CARTO rows from the public manual.
7. Preserve the preference object shape, `masterOverlays`, every overlay key and saved overlay value. Legacy `carto-voyager`, `carto-dark`, unknown values and malformed base-map IDs must safely fall back to `auto`/OSM without resetting overlays.
8. Update public browser tests to cover light, dark, night and system appearance; both desktop and mobile settings; one public basemap option; legacy preference migration; overlay preservation; and absence of CARTO tile requests.

**Gate**
- Targeted public Playwright tests pass.
- `npm run build` and `npm run ux:smoke` pass.
- Static search confirms no public UI or public runtime caller requests `/api/tiles/carto/`.
- No layout, overlay or map-initialisation refactor.

### Phase 2 — admin map layer removal

**Files**
- `src/config/mapLayers.ts`
- `src/hooks/useMapLayers.ts`
- `scripts/test_map_rendering_config.test.ts`
- `scripts/ux-audit/tests/do-not-break.spec.ts`
- `scripts/ux-audit/capture.ts`
- Any additional admin map caller found during Phase 0.

**Changes**
1. Remove only `carto-voyager`, `carto-dark` and `carto-positron` from `BASE_LAYERS`.
2. Preserve all three non-CARTO base-layer entries, including OSM, Esri Ocean and OpenSeaMap base.
3. Remove CARTO-specific dark-basemap detection. Set `isDarkBasemap` to false only if the live code confirms there is no remaining supported dark base layer and the style hook is not used for any other semantic state. Keep vector styling and dependencies otherwise unchanged.
4. Update the configuration test to assert the exact remaining base-layer IDs and absence of all three CARTO IDs.
5. Update browser smoke/capture selectors only after reading their current selectors and verifying which controls they target. Replace stale CARTO interactions with a real retained layer; do not simply delete coverage.

**Gate**
- `npm run lint`, `npm test` and `npx tsx scripts/test_map_rendering_config.test.ts` pass.
- Admin map exposes no CARTO base layer.
- Esri Ocean, OpenSeaMap and soundings remain available and their existing tests pass.
- No admin auth, role or overlay changes.

### Phase 3 — remove CARTO backend and configuration

**Precondition**
- Phases 1 and 2 are complete on the same branch.
- Full-repository caller search shows no remaining runtime caller for the CARTO tile path.
- Public and admin UI tests prove no CARTO tile requests are made.

**Files**
- `api/tiles/index.ts`
- `server.ts`
- `worker/index.ts`
- `worker/index.test.ts`
- `server/securityHeaders.ts`
- `.env.example`
- `docs/deployment/cloudflare-workers.md`
- Any additional exact CARTO backend references found in Phase 0.

**Changes**
1. Remove `carto` from `TILE_PROVIDERS`, URL fallback matching, style validation and the CARTO upstream branch in `api/tiles/index.ts`.
2. Remove the Express `/api/tiles/carto/:style/:z/:x/:y` route only. Keep OSM and OpenSeaMap routes and their existing validation/rate limits.
3. Remove the CARTO path rewrite from `worker/index.ts` and remove `CARTO_API_KEY` from `WorkerEnv`. Keep the generic `/api/tiles` handler and all other provider rewrites.
4. Replace the CARTO-secret-missing Worker test with a regression test that the retired CARTO path returns 404 and does not call upstream fetch. Preserve tests for OSM and OpenSeaMap.
5. Remove only the CARTO tile hostname from CSP `img-src`. Keep OSM, OpenSeaMap, Esri and other existing sources.
6. Remove CARTO environment-variable documentation and deployment instructions. Do not delete unrelated environment variables or bindings.
7. Remove stale CARTO references from current user-facing docs. Historical records may retain explanatory mentions, but must not retain a credential.

**Gate**
- `npm run lint`, `npm test`, `npm run build` pass.
- Worker route test proves `/api/tiles/carto/...` returns 404 without upstream fetch.
- OSM and OpenSeaMap tile routes still return expected responses.
- No remaining production route, Worker rewrite, runtime provider or secret binding references to CARTO.

### Phase 4 — OpenStreetMap tile policy alignment

**Files**
- `api/tiles/index.ts`
- `server.ts`
- Relevant tile proxy tests and Worker tests.

**Changes**
1. Use the canonical `https://tile.openstreetmap.org/{z}/{x}/{y}.png` host, not randomized `a`, `b`, `c` subdomains.
2. Send an identifiable User-Agent that identifies Helm.Warning and includes a valid project contact URL or contact address. Do not invent an email address. Confirm the exact header is accepted in both the Worker and Node fetch environments.
3. Set the OSM tile cache lifetime to 7 days (`604800` seconds) consistently in the API handler and Worker response path. Avoid conflicting outer Worker cache headers that overwrite the handler's intended policy.
4. Preserve existing cache behaviour for OpenSeaMap unless the current policy explicitly requires a separate adjustment. Do not cache upstream errors or missing tiles as successful imagery.
5. Add tests that assert the exact OSM host, User-Agent, cache headers and that OSM requests continue to work through both Worker and local Express paths.

**Policy check**
- Verify the current official [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before changing proxy behaviour.
- The source plan correctly flags that OSM does not guarantee service and may block non-compliant usage. Do not claim that a proxy is policy-compliant solely because a User-Agent and cache header were added.
- Do not switch to direct browser tile loading in this PR. That changes CSP and request architecture and is a separate decision. If the official policy or current implementation makes the proxy unsuitable, stop and document the specific blocker rather than silently changing the architecture.

**Gate**
- Targeted tile tests and full CI pass.
- OSM tile requests use the canonical hostname, identifiable User-Agent and agreed cache lifetime.
- OpenSeaMap behaviour is unchanged.
- No unsupported uptime or performance claims.

### Phase 5 — documentation, full audit and final review

**Changes**
- Update the current public map manual, `.env.example`, Cloudflare Worker deployment guide, project instructions if a CARTO-specific rule actually exists, and relevant current architecture notes.
- Mark the superseded `docs/MAP_PROVIDER_MIGRATION_PLAN.md` clearly as superseded by this OSM-only plan, or remove it only if repository documentation conventions and links confirm safe removal. Do not leave conflicting active instructions to add OpenFreeMap.
- Update `PROGRESS.md` with actual phase status, commit SHAs, exact test commands/results, CI run and any outstanding maintainer action.
- Review the complete diff for accidental changes to overlays, admin access, route planning, data, security headers and non-CARTO tile providers.

**Final acceptance**
- `npm run lint`
- `npm test`
- `npm run build`
- `npm run ux:smoke`
- `npx tsx scripts/test_map_rendering_config.test.ts`
- Any relevant targeted tests added by the phases.
- CI passes on the final PR head.
- Preview browser checks confirm OSM is shown in light/dark/night themes, both desktop/mobile controls, no CARTO requests, and retained admin layers/overlays.
- Review findings contain no unresolved Critical or Major issue introduced by this change.
- No production deployment or secret deletion is performed by this PR.

## 4. Commit and PR discipline

- Create one feature branch from the current `main`; do not reuse the closed OpenFreeMap branch.
- Keep this PR draft until implementation and CI gates pass.
- Commit each phase separately with a narrow message, e.g. `Phase 1: remove public CARTO basemaps`.
- Before each phase, read every target file and report any mismatch; then implement only that phase.
- Read changed files back from GitHub after every commit and verify the final diff.
- Do not merge, deploy, change production secrets, rewrite Git history or modify unrelated PRs.
- The maintainer performs the final review and merge, consistent with `AGENTS.md`.

## 5. Explicit non-goals

- No OpenFreeMap, MapLibre, Esri replacement or additional map provider.
- No Leaflet migration or map renderer refactor.
- No changes to NAVAREA warning data, parser, Supabase, RLS, ingestion, admin security, rate limits or route planning.
- No change to production hosting, DNS, Cloudflare bindings or production deployment.
- No attempt to erase historical Git commits. Revoke any exposed credential instead.
