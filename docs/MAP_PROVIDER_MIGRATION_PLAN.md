# NAVAREA Basemap Provider Migration Plan

**Status:** Implementation in progress — isolated draft PR; production remains untouched.
**Repository:** `alfredpanakkal/helm.navwarning`
**Implementation / documentation branch:** `feat/navarea-openfreemap-migration` (PR #280 → `main`)
**PR:** https://github.com/alfredpanakkal/helm.navwarning/pull/280
**Scope boundary:** PR #277 and `build/integration` remain untouched.
**Production:** `https://navarea.helmology.com/`
**Plan owner:** Helm.Warning maintainers

## 1. Objective

Remove CARTO as a basemap provider from the public NAVAREA map and retain exactly three selectable base-map choices:

1. **OpenStreetMap** — standard OSM raster map.
2. **OpenFreeMap Liberty** — light/general-purpose style.
3. **OpenFreeMap Dark** — dark style.

This is a basemap-only migration. Keep Leaflet as the primary map and use the documented MapLibre GL Leaflet integration only for OpenFreeMap vector styles. Do not change NAVAREA warning data, warning geometry, route planning, filters, map overlays, or separate ingestion/backend services.

> **Planning assumption:** The three choices above are the intended replacement set: keep OpenStreetMap and replace CARTO Voyager + CARTO Dark Matter with OpenFreeMap Liberty + OpenFreeMap Dark. The current repository confirms the existing choices are OpenStreetMap, CARTO Voyager and CARTO Dark Matter. Provider endpoint, raster compatibility, attribution and usage-policy checks are mandatory before implementation. If either OpenFreeMap style cannot meet the requirements without an API key, paid plan, or incompatible client architecture, stop that provider choice and record evidence rather than silently substituting another service.

## 2. Current-state evidence

The current `main` branch was inspected read-only:

- `index.html` contains duplicate desktop/mobile Base Map radio controls for `osm`, `carto-voyager` and `carto-dark`.
- `public/assets/js/public.js` defines `BASE_MAP_DEFS`, currently mapping OSM to `/api/tiles/osm/{z}/{x}/{y}` and CARTO styles to `/api/tiles/carto/voyager/{z}/{x}/{y}` and `/api/tiles/carto/dark_all/{z}/{x}/{y}`.
- Saved preferences use `helm_map_preferences_v1`; the allowed base-map IDs currently include `auto`, `osm`, `carto-voyager` and `carto-dark`.
- Automatic selection currently chooses OSM for light appearance and CARTO Dark Matter for dark/night appearance. Explicit user selection is intended to remain stable when the appearance theme changes.
- OpenSeaMap seamarks and ocean-soundings are independent overlays, not basemaps. They remain separate from the basemap selector.
- Vector tiles are the preferred direction for bandwidth flexibility, but they are not guaranteed to transfer fewer bytes in every session. Usage depends on viewport, zoom, style detail, cache hits and repeat visits. Vector styles may reuse the same underlying tile data across Liberty and Dark, whereas separate raster styles may require separate image tiles. Measure actual transferred bytes instead of assuming a fixed saving.
- The public map uses Leaflet. OpenFreeMap's official Quick Start documents a MapLibre GL style URL and a Leaflet integration through `@maplibre/maplibre-gl-leaflet`; it does not document a plain raster XYZ endpoint suitable for the existing `L.tileLayer` flow. Therefore the approved implementation approach is a hybrid Leaflet + MapLibre GL integration, not an all-raster tile-layer substitution.

Before implementation, inspect the Worker tile proxy/dispatch, tests, attribution rendering, saved preference migration, map settings UI and all repository references to CARTO. Confirm whether CARTO routes are used anywhere other than the public basemap.

### 2.1 Repository analysis and implementation implications

A read-only inspection of the implementation branch identified two independent Leaflet map implementations. This distinction controls the migration boundary:

| Area | Main files | Current behaviour | Migration decision |
|---|---|---|---|
| Public NAVAREA map | `index.html`, `public/assets/js/public.js` | Public basemap selector, preference lifecycle, warning and voyage overlays | Primary target of this plan |
| React application map | `src/components/LeafletMap.tsx`, `src/config/mapLayers.ts`, `src/hooks/useMapLayers.ts` | Separate Leaflet map, six configured base layers including CARTO choices, separate layer lifecycle | Leave unchanged in this PR unless scope is explicitly expanded |

The public map currently defines OSM, CARTO Voyager and CARTO Dark Matter in `public/assets/js/public.js`. Desktop and mobile selectors are separately declared in `index.html`; both must be updated and kept synchronised. The public preference key is `helm_map_preferences_v1`. Its current accepted IDs include `auto`, `osm`, `carto-voyager` and `carto-dark`.

CARTO references also exist outside the public selector:

- `api/tiles/index.ts` and `worker/index.ts`: Worker tile proxy/dispatch and provider configuration.
- `worker/index.test.ts`: Worker proxy tests.
- `server.ts`: local development proxy.
- `src/config/mapLayers.ts`: React map provider definitions.
- `scripts/ux-audit/tests/public-portal-performance.spec.ts` and `scripts/test_map_rendering_config.test.ts`: browser/configuration tests.
- Historical documentation may mention CARTO without representing an active runtime dependency.

**Removal rule:** remove CARTO from the public provider definitions and stop public CARTO requests, but do not delete shared proxy routes or React-map provider definitions until all callers and tests are accounted for. The React map is not part of the approved public-map scope.

#### OpenFreeMap integration constraints

The existing public map uses Leaflet `L.tileLayer` for raster XYZ tiles. OpenFreeMap documents vector style URLs and a Leaflet adapter that embeds MapLibre GL. Therefore the OpenFreeMap implementation must use `maplibre-gl` with `@maplibre/maplibre-gl-leaflet`; substituting the style URL into `L.tileLayer` is not valid.

Implementation checks required before and during Phase 1:

- Configure the MapLibre worker correctly for the Vite/browser build and include the required MapLibre CSS.
- Confirm package versions and peer dependencies against the repository's Leaflet version (`^1.9.4`).
- Verify MapLibre layer creation, removal and cleanup during repeated basemap switches; avoid leaked WebGL contexts or detached canvases.
- Verify resize handling, attribution, supported zoom range and geographic bounds. The adapter documents limitations around map rotation/pitch and zoom/bounds synchronisation; keep the current Leaflet interaction model.
- Detect WebGL unavailability or renderer failure and fall back to OSM without disabling warning geometry, controls or overlays.
- Keep OpenSeaMap and soundings in their existing independent Leaflet overlay lifecycle and stacking order.

#### OSM proxy policy finding

The current OSM proxy implementation should be rechecked against the official tile usage policy. The repository analysis found that the proxy constructs subdomain hosts rather than using the canonical `https://tile.openstreetmap.org/{z}/{x}/{y}.png` endpoint, and applies a one-day cache lifetime. The official policy requires the canonical endpoint, visible attribution, an identifying User-Agent, browser Referer behaviour, and compliant caching (respect upstream cache headers, or use at least seven days when those headers cannot be read). Treat this as a narrowly scoped provider-delivery correction in Phase 1, with tests for URL construction, request headers and cache behaviour. Do not broaden it into unrelated Worker refactoring.

#### CI and branch findings

At the time of this analysis, PR #280 was open and draft, targeting `main`. Its head was `7471763343a0181ce0c72a910e933b67e3076690`. The branch had diverged from `main` (two commits ahead and one behind); the only changed file was this plan document. CI run #1342 succeeded against that docs-only change, so it is not evidence that application code or the new map integration passes.

The existing `.github/workflows/ci.yml` pull-request branch filter was found to include `main` and `build/integration`, but not `feat/navarea-openfreemap-migration`. Before relying on CI for this PR, inspect the complete workflow and adjust the PR trigger so this feature branch receives the intended checks without changing unrelated workflow behaviour. Record the first application-code CI result separately from the docs-only baseline.

**Required pre-implementation checks:** refresh/reconcile PR #280 with the current `main` safely; confirm the branch head before each write; capture current test, typecheck, build and browser-test baselines; and verify the workflow trigger. Do not modify PR #277 or `build/integration`.

## 3. Non-negotiable constraints

- Remove CARTO Voyager and CARTO Dark Matter from the public basemap choices and stop requesting CARTO tiles after migration.
- Keep exactly the three choices listed in §1; do not add an automatic-match radio option.
- Preserve Leaflet as the primary map and current map interaction. Use MapLibre only as a Leaflet-integrated renderer for OpenFreeMap styles.
- Keep the provider layer separate from NAVAREA warning data and backend persistence.
- Preserve map centre, zoom, selected region, warning markers, clusters, lines, polygons, circles, sectors, displacement geometries, route overlays and selected-warning state when changing the basemap.
- Preserve OpenSeaMap seamarks and ocean-soundings as independent overlays with their existing toggles and stacking behaviour.
- Keep attribution visible and accurate for each provider and overlay.
- Do not introduce paid providers, subscriptions, API keys, new secrets or unnecessary dependencies.
- Do not weaken tile request controls, caching, error handling or proxy host allowlists.
- Do not change Supabase schema/RLS, warning records, production Worker bindings, DNS, hosting or environment settings.
- Do not let light/dark theme changes override a manually selected basemap.

## 4. Appearance and preference behaviour

- Light appearance default: **OpenStreetMap**.
- Dark/night appearance default: **OpenFreeMap Dark**.
- **OpenFreeMap Liberty** remains manually selectable in either appearance.
- OpenStreetMap remains manually selectable in either appearance, including dark/night mode.
- Theme changes may change the basemap only while the preference is in automatic mode. A manually selected basemap must remain selected across theme changes and reloads.
- Remove the automatic-match option from the settings UI if it is currently exposed as a selectable choice; preserve automatic theme-aware defaulting internally if needed.
- Migrate legacy saved IDs `carto-voyager`, `carto-dark` and `auto` deterministically to a supported preference without discarding unrelated overlay settings. Proposed migration: legacy `carto-voyager` → `openfreemap-liberty`; legacy `carto-dark` or `auto` → current appearance default (OSM in light, OpenFreeMap Dark in dark/night). Validate this against the actual preference lifecycle and test it before implementation.

## 5. Phased implementation

### Phase 0 — Baseline and provider feasibility

**Work**
- Re-read repository instructions and current branch state.
- Inspect the complete basemap lifecycle: settings UI, preference persistence, theme listeners, layer creation/switching, Worker tile routes, cache policy and attribution.
- Verify current official OpenFreeMap documentation and service terms: available raster style endpoints, supported zoom levels, attribution requirements, usage limits, commercial/production use, API-key requirements and reliability.
- Verify the OpenStreetMap tile usage policy and current proxy behaviour.
- Use the official documented `@maplibre/maplibre-gl-leaflet` integration for OpenFreeMap vector styles; verify package compatibility, WebGL lifecycle, attribution, resize handling and mobile resource use before broad rollout. No full map rewrite is in scope.
- Measure bandwidth over equivalent journeys: cold load, warm-cache reload, repeated pan/zoom, and switching Liberty ↔ Dark. Record transferred MB, request counts, cache behaviour and device/browser conditions. Compare with the current raster baseline where reliably measurable. Do not claim a percentage saving unless measurements support it.
- Record current screenshots and test baseline where available.

**Verification**
- Source inventory and call-site search for all CARTO IDs, tile URLs and Worker route references.
- Provider documentation and policy evidence recorded in the PR.
- Existing test/lint/typecheck/build baseline captured; any pre-existing failures listed separately.

**Gate:** Do not implement a provider whose terms, endpoint compatibility or no-key/no-cost requirement cannot be verified.

### Phase 1 — Provider configuration and tile delivery

**Work**
- Add OpenFreeMap Liberty and Dark style definitions using the verified `https://tiles.openfreemap.org/styles/liberty` endpoint and corresponding documented Dark style endpoint, rendered through the Leaflet MapLibre integration.
- Keep the existing OSM provider and its current route unless the audit proves a narrowly scoped correction is required.
- If a Worker proxy is required, use the existing tile proxy pattern with strict provider-host allowlisting, safe path/coordinate validation, suitable cache headers and bounded upstream behaviour.
- Remove CARTO provider definitions and CARTO-only proxy routes only after proving no remaining caller depends on them.
- Keep OpenSeaMap and ocean-soundings overlays independent.

**Verification**
- Unit tests for provider definitions, URL construction, zoom limits and attribution.
- Worker route tests for valid tiles, invalid coordinates, disallowed hosts, upstream errors and cache headers where proxy code changes.
- Confirm no CARTO tile request is generated by any supported selection.

### Phase 2 — Settings UI and preference migration

**Work**
- Update both desktop and mobile basemap selectors to show exactly the three approved options.
- Remove obsolete CARTO labels and the automatic-match selectable option.
- Update selected-state synchronisation and accessible labels.
- Implement deterministic migration for legacy saved preferences without resetting unrelated overlay toggles.
- Preserve manual selection across appearance changes, reloads and device-local saved state.

**Verification**
- Regression tests for fresh install, each legacy saved ID, malformed preference JSON, overlay preservation, manual selection and light/dark/night transitions.
- Keyboard and screen-reader checks for both selectors.
- Confirm desktop and mobile selectors always reflect the same active provider.

### Phase 3 — Map continuity and operational resilience

**Work**
- Preserve map centre, zoom, bounds, selected NAVAREA, warning selection and all overlays when the basemap changes.
- Preserve tile buffering and avoid unnecessary duplicate requests during rapid selection/theme changes.
- Provide graceful tile-error behaviour without breaking warning geometry or controls.
- Confirm attribution remains visible and correctly names the active base provider and enabled overlays.

**Verification**
- Browser tests switching through all three maps while warnings and overlays are present.
- Verify centre/zoom and selected warning remain unchanged.
- Test network failure, slow responses and rapid map switching.
- Check no console errors or unhandled promise rejections.

### Phase 4 — Documentation and full regression

**Work**
- Update README and relevant map/provider documentation with current providers, attribution and usage constraints.
- Remove stale CARTO references where they describe active runtime behaviour; preserve historical records where needed.
- Update `PROGRESS.md` and `REVIEW_FINDINGS.md` with decisions, evidence and residual risks.

**Verification**
- Full unit suite, lint/typecheck, production build, Worker bundle and CI.
- Public map browser flow on desktop and mobile viewports.
- Light, dark and night appearance checks.
- Accessibility checks and review of tile-provider usage-policy compliance.
- Fresh independent review of the whole diff; resolve all Critical/Major findings.
- Verify hosted preview only. No production deployment or production setting change as part of this plan.

## 6. Acceptance criteria

The migration is complete only when all are true:

1. The selector exposes exactly OpenStreetMap, OpenFreeMap Liberty and OpenFreeMap Dark.
2. CARTO basemap definitions and active CARTO tile requests are gone.
3. Light default is OSM; dark/night default is OpenFreeMap Dark.
4. Manual basemap choice survives theme changes and reloads.
5. Legacy preference migration preserves unrelated map overlay settings.
6. All existing warning, route, geometry, region, selection and overlay behaviour remains unchanged.
7. Attribution and provider usage comply with current official terms.
8. Tile delivery is resilient and does not introduce an unbounded proxy or excess tile traffic.
9. Tests, lint/typecheck, production build, Worker checks, CI and preview browser checks pass.
10. A documented bandwidth comparison covers cold and warm sessions and style switching; the selected vector approach has no material unexpected increase in transferred data for representative NAVAREA workflows.
11. No production data, database policy, secret, binding, DNS or hosting configuration was changed.
12. `PROGRESS.md` and `REVIEW_FINDINGS.md` accurately record evidence and remaining gaps.

## 7. Explicitly out of scope

- Replacing Leaflet as the primary map framework; MapLibre is permitted only as a Leaflet-integrated basemap renderer.
- Changing NAVAREA warning parsing, ingestion, database schema or geometry.
- Removing OpenSeaMap seamarks or ocean-soundings overlays.
- Changing route planning, warning filters, map controls or unrelated public/admin UI.
- Adding paid map services, API keys, subscriptions or new dependencies.
- Production deployment, DNS/hosting changes or production Worker binding changes.

## 8. Rollout and safety

- Implementation and documentation must remain isolated on `feat/navarea-openfreemap-migration` and delivered through the existing draft PR #280 to `main`. Do not modify PR #277 or `build/integration`. Do not mix this plan with unrelated Priority 3 AI-processing work.
- Keep production untouched until the user explicitly approves a separately verified release.
- Do not delete legacy preference values or routes until migration tests and repository-wide caller searches demonstrate safe removal.
- If provider feasibility fails, stop that provider-specific implementation, record the exact evidence and propose a compatible no-key/no-cost alternative for approval rather than silently changing scope.
