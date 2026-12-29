# Helm.Warning: remove CARTO, keep OpenStreetMap

Based on reading `alfredpanakkal/helm.navwarning` at commit `97da773`. Nothing has been run, tested or deployed. This replaces `docs/MAP_PROVIDER_MIGRATION_PLAN.md`, which adds OpenFreeMap.

## Do this first, yourself

A CARTO API key is written in plain text in `docs/archive/CODE_REVIEW.md`, and the repo is public. Revoke it in the CARTO dashboard. Deleting the line isn’t enough, because git history keeps it.

## What changes for users

- Dark and night themes will show the light OSM map. Today they switch to CARTO Dark Matter.
- Saved CARTO choices fall back to `auto`, which will mean OSM. Overlay settings stay.
- Esri ocean base (admin), Esri soundings and OpenSeaMap stay as they are.
- Your project rule “never weaken the CARTO proxy” no longer applies once the proxy is gone. Update the project instructions.

## Step 1: public map

File `public/assets/js/public.js`

In `loadMapPreferences`:

```js
// BEFORE
const allowedBaseMaps = ['auto', 'osm', 'carto-voyager', 'carto-dark'];
// AFTER
const allowedBaseMaps = ['auto', 'osm'];
```

In `BASE_MAP_DEFS`, delete the `'carto-voyager'` and `'carto-dark'` entries.

Replace the whole body of `resolveBaseMapId`:

```js
function resolveBaseMapId(preference) {
  return 'osm'; // OpenStreetMap is the only public basemap
}
```

In `window.selectBaseMap`, inside `if (attrEl)`, delete the `if (resolvedId === 'carto-dark')` branch and keep the two light style lines.

File `index.html`

- Delete the `carto-voyager` and `carto-dark` labels in both `basemap-desktop` and `basemap-mobile`.
- Change both “Default basemap follows appearance…” sentences to `OpenStreetMap is the base map.`
- In `.map-attribution`, remove `· CARTO`.

File `public/manual/index.html`: delete the two CARTO table rows.

File `scripts/ux-audit/tests/public-portal-performance.spec.ts`: in the two basemap tests, expect 1 radio, OSM in every theme, and `carto-voyager` and `carto-dark` migrating to `auto`.

**Check:** `npm run build` and `npm run ux:smoke` pass. On a phone in dark mode, the map shows OSM and the Network tab has no `/api/tiles/carto/` requests.

## Step 2: admin map

- `src/config/mapLayers.ts`: delete the `carto-voyager`, `carto-dark` and `carto-positron` objects from `BASE_LAYERS`.
- `src/hooks/useMapLayers.ts`: change `const isDarkBasemap = activeBaseLayerId === 'carto-dark';` to `const isDarkBasemap = false;`.
- `scripts/test_map_rendering_config.test.ts`: change the layer count from 6 to 3 and remove the three CARTO asserts.
- `scripts/ux-audit/tests/do-not-break.spec.ts` and `scripts/ux-audit/capture.ts`: replace the `CARTO Voyager` button steps with a remaining layer. These selectors may already be out of date (unverified).

**Check:** `npm run lint`, `npm test`, and `npx tsx scripts/test_map_rendering_config.test.ts`. The admin map offers only non-CARTO layers.

## Step 3: remove the CARTO backend

Do this only after Steps 1 and 2 are live.

- `api/tiles/index.ts`: remove `carto` from `TILE_PROVIDERS`, the URL matching and the `provider === 'carto'` branch.
- `server.ts`: delete the `/api/tiles/carto/:style/:z/:x/:y` route.
- `worker/index.ts`: remove the `carto` match, its rewrite block and `CARTO_API_KEY`.
- `worker/index.test.ts`: change “fails closed when the CARTO secret is missing” to expect a 404.
- `server/securityHeaders.ts`: remove `https://*.basemaps.cartocdn.com` from `img-src`. Search for other copies of this header.
- `.env.example` and `docs/deployment/cloudflare-workers.md`: remove the CARTO lines.
- After deploying, delete the `CARTO_API_KEY` secret in Cloudflare.

**Check:** `npm test` and `npm run build` pass. `/api/tiles/osm/1/0/0` returns an image.

**Rollback for any step:** `git revert` that step’s commit.

## Step 4: follow OpenStreetMap’s rules

OSM’s servers have no uptime guarantee and can block a site without notice ([tile usage policy](https://operations.osmfoundation.org/policies/tiles/)). The policy also discourages proxies like yours. As a small first fix, in `api/tiles/index.ts`:

- Fetch from `https://tile.openstreetmap.org/...` without the `a`, `b`, `c` subdomains.
- Put your site URL or an email in the `User-Agent`.
- Cache OSM tiles for 7 days (`604800`) instead of 1.

Make the same changes in `server.ts`. Loading tiles straight from OSM would be better, but it needs `https://tile.openstreetmap.org` allowed in your security headers. Treat that as a separate decision.

## Prompt for the executor

Send one step at a time, with this document attached.

```text
Repo: github helm.navwarning. Do not rebuild or refactor unrelated code.
Goal: carry out Step <N> only from the attached plan (remove CARTO, keep OpenStreetMap).
First read every file named in the step and report any mismatch with the plan. Do not edit until you have reported.
Constraints: keep Leaflet, overlays, admin role checks, RLS, rate limits and mobile layout unchanged. Do not add a new map provider.
Acceptance: the step's Check passes.
Report only what you actually ran, with the output. Do not merge or deploy.
```
