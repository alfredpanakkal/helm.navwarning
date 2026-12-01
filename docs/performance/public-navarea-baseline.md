# Public NAVAREA Portal Performance Baseline

**Audit date:** 2026-11-16  
**Repository:** `alfredpanakkal/helm.navwarning`  
**Production origin:** `https://navarea.helmology.com/`  
**Measured Pingdom origin:** `https://helmwarning.vercel.app/`  
**Scope:** Public `/` portal only. The authenticated `/admin` and `/console` surfaces are out of scope.

## Architecture verified from the repository

- `index.html` is the public vanilla-JavaScript page.
- `public/assets/js/public.js` owns Leaflet initialization, warning rendering, filters, and page interaction.
- `public/assets/js/supabase.js` owns the public Supabase client and warning queries.
- `public/assets/js/onboarding.js` owns the first-visit guide.
- `console.html` mounts the separate React console. This work must not move public portal functionality into the React console or alter the admin boundary.
- The public map reads `nav_warnings_active_spatial`; the view is documented as active Tier-A geometry, one row per geometry. Raw bulletin text is hydrated from `nav_warnings`.

## Supplied lab measurements

### PageSpeed Insights (2026-11-16)

| Metric | Mobile | Desktop |
|---|---:|---:|
| Performance | 65 | 95 |
| Accessibility | 92 | 95 |
| Best Practices | 96 | 100 |
| SEO | 100 | 100 |
| FCP | 1.4 s | 0.3 s |
| LCP | 5.4 s | 0.9 s |
| TBT | 60 ms | 10 ms |
| CLS | 0.211 | 0.11 |
| Speed Index | 5.2 s | 1.2 s |

The PSI profiles use different emulation/throttling settings; the mobile/desktop gap is directional, not a controlled code-only comparison. No CrUX data was present in the supplied report.

### DebugBear (2026-11-16, US East, 12 Mbps, 70 ms RTT)

- Full TTFB: 410 ms; FCP: 815 ms; LCP: 1.44 s.
- TBT: 414 ms; CPU time: 2.16 s; TTI: 4.92 s; visually complete: 8.82 s.
- CLS: 0.25; page weight: 642 KB.
- Reported blocking tasks: `public.js` 328 ms; `onboarding.js` 86 ms.
- Reported Supabase spatial-view response: 316 KB for `nav_warnings_active_spatial`.
- Reported OSM and OpenSeaMap tile traffic; the identified LCP element was a Leaflet tile. This does not establish that a particular fixed tile should be preloaded.

The report did not provide the spatial query's row count, full timing breakdown, or a reliable distinction between compressed transfer bytes and decoded resource size in the pasted summary.

### Pingdom HAR (2026-11-16)

Source: supplied HAR export for test `6878a88e86400000`.

- 11 requests, all HTTP 200.
- Document onLoad: 187 ms; fully loaded: 358 ms.
- The HAR contains the document, CSS, Leaflet JS, public JS, onboarding JS, the Supabase UMD library and favicon.
- It contains **no Supabase PostgREST data request and no map tile request**. It therefore measures the static shell and assets, not the asynchronous warning/map-ready experience.
- The document and same-origin assets were Vercel cache HITs with `public, max-age=0, must-revalidate`; the Supabase UMD library was served from unpkg with a one-year cache lifetime.
- The measured document host was `helmwarning.vercel.app`, whereas the PSI/DebugBear target was `navarea.helmology.com`. A live scrape on 2026-11-16 confirmed both return HTTP 200 and serve the same public `/assets/js/public.js` content (129,723 characters after normalizing host references); both HTML documents also advertise `https://navarea.helmology.com/` as the canonical URL. This verifies the public JavaScript bundle is identical across the two production hostnames. For controlled before/after testing, still use one hostname consistently to avoid edge-routing differences.

## Verified code findings

1. `fetchActiveWarnings()` currently starts a broad `nav_warnings` text hydration query for every row with `status='active'`, selecting `raw_text`, `issued_at`, `parsing_method`, and `qa_flags`.
2. In parallel, it reads the spatial view in sequential PostgREST pages of 1,000 rows, ordered by `geom_id`.
3. The merge function only publishes rows represented by the spatial view with `triage_tier === 'A'`. Therefore, broad text hydration can retrieve text for active records that are not part of the public Tier-A map dataset. The revised query should restrict raw-text hydration to active Tier-A rows and cache only the Tier-A records represented by the public spatial view.
4. The public loader awaits the network query before rendering the Data Bank/cards and map warnings. There is currently no persistent public snapshot cache.
5. `initMap()` calls `filterMapByNavArea()` before warning data has loaded; `loadWarnings()` calls it again after the data fetch. The map-fit state explicitly anticipates the pre-data call. Avoid duplicate work without changing the initial selected NAVAREA or fit behaviour.
6. The first-visit onboarding is loaded as a deferred script and opens on DOMContentLoaded if not completed. Any deferral must preserve the first-visit experience and its keyboard/focus behaviour.
7. The default OSM layer is requested directly from `tile.openstreetmap.org`; alternate CARTO layers use the existing same-origin tile proxy. OpenSeaMap and Esri overlays are separately configured.

## Safety and correctness constraints

- Cache only the public snapshot returned from the spatial view after Tier-A filtering and its matching text hydration. Never cache admin, review-queue, Tier-B or Tier-C data.
- A successful refresh replaces the complete snapshot; never merge old and new records.
- A cancelled, expired or superseded warning must disappear from the next successfully refreshed snapshot.
- If refresh fails, a cached snapshot may remain visible only with an explicit cached/stale indicator and its last successful cache timestamp in UTC.
- Never present cached data as live or verified-current. Preserve the original bulletin and all existing coordinate/geometry validation.
- Preserve Data Bank full-text search, all 21 NAVAREAs, multi-geometry grouping, warning detail loading, filters, and manual refresh.
- No service worker, backend/schema migration, new Vercel function, hosting migration, framework migration, or redesign is in scope.

## Validation status

- The GitHub Actions run for the initial PR #202 implementation (run #635) passed TypeScript, Vitest, the Vite bundle build, and the focused public-portal Playwright acceptance suite (Chromium). Re-run these checks after any subsequent PR changes. The broader console UX smoke suite remains a separate maintainer regression check.
- A dedicated public-portal Playwright suite covers first visit, repeat-visit cached rendering, Tier-B/Tier-C exclusion from IndexedDB, failed-refresh fallback, full-text search, warning details, successful empty-snapshot replacement, and no resurrection after a later failed refresh.
- The browser suite uses a controlled Supabase REST fixture. It validates application behaviour deterministically; it is not a live production-data or map-tile test.
- Manual preview verification is still required for offline startup, actual map rendering and all 21 NAVAREAs, mobile/desktop layout, and warning/filter interactions.
- Obtain comparable mobile/desktop before-and-after runs against the same production hostname and test profile. Measure actual PostgREST request(s), row counts, transfer sizes, and warning-ready time; Pingdom's supplied HAR cannot provide these.


## Changes implemented on `perf/public-navarea-performance-pr202`

The implementation keeps the existing public vanilla-JS + Leaflet portal and the separate React admin console.

- **Public data query:** the spatial view remains authoritative and is still paginated at 1,000 rows. Bulletin text is fetched in parallel, also paginated, but now restricted to `status='active'` and `triage_tier='A'`; Tier-B/Tier-C review records are not hydrated by the public query.
- **Initial rendering:** removed the pre-data `filterMapByNavArea()` pass from `initMap()`; the first warning-layer plot happens after the first available public snapshot is rendered.
- **Unused startup payload:** removed the 8.3 KB source block of hard-coded demo warnings; it had no references and the live loader does not use it as a fallback. This avoids shipping and parsing unused sample warning data.
- **Repeat visits:** added an in-memory + IndexedDB public snapshot cache, with a schema version and a single complete-snapshot record. The cache accepts only active Tier-A warnings. A successful complete refresh replaces the record with `put`; a failed/incomplete refresh retains the prior record and returns it as cached.
- **Freshness UI:** a site-wide status strip labels cached data, shows the last successful client refresh timestamp in UTC, and distinguishes “checking”, “could not confirm”, and partial bulletin-text hydration. The indicator is visible on Map and Data Bank tabs. Cached warning counts and map summaries say “cached” / “last-known in-force”, not “live”.
- **First-visit guide:** onboarding setup is scheduled for an idle callback (with a bounded timeout) or a short timer fallback; the existing four-step guide and focus/keyboard behaviour remain unchanged.
- **Connection setup:** added preconnect hints for the configured Supabase project, default OSM tiles, and the default OpenSeaMap seamark overlay; optional Esri layers are not preconnected. No fixed tile is preloaded, and no cache headers were made immutable because the current asset URLs are not content-versioned.
- **Tests:** expanded the existing Supabase merge parity suite for public-tier filtering, text pagination, memory-cache fallback, and full-snapshot replacement. The Playwright REST fixture now honours PostgREST Range headers and verifies text hydration across the 1,000-row page boundary, alongside cached startup, failed refresh, cancellation removal, no resurrection, full-text search, and warning details. GitHub Actions installs Chromium and runs the focused public-portal browser acceptance suite; the broader console UX smoke suite remains separate.

## Review and release status

The initial PR #202 implementation passed GitHub Actions run #635 (TypeScript, Vitest, Vite build and focused Playwright suite). The audit follow-up changes require a new CI run. No new PSI/DebugBear measurement has been performed, so no performance improvement is claimed.

Before merge:

1. Confirm the GitHub Actions run for the latest PR #202 head passes. Run `npm run ux:smoke` separately if a full console regression is required.
2. Run the same scenarios against the Vercel preview. The current preview is protected by Vercel authentication, so it has not yet been inspected in an unauthenticated browser.
3. Verify offline startup, actual map rendering, all NAVAREAs, filters, mobile/desktop layouts and manual refresh.
4. Compare the same mobile PSI/DebugBear profile and hostname against the baseline. Re-run the Pingdom HAR only as a static-shell/network check; it is not a warning-ready or map-ready measurement.
5. Resolve the separate Cloudflare `Workers Builds: navarea` failure; the connected Cloudflare API currently returns 403 for build-log retrieval.



## Follow-up production PageSpeed baseline (2026-12-01)

**Target:** `https://navarea.helmology.com/`  
**Tool:** PageSpeed Insights / Lighthouse 13.6.0  
**Capture window:** 2026-12-01 04:24–04:32 EST  
**CrUX:** No field data available for this URL.

### Lab measurements

Two mobile runs were captured with the same emulated Moto G Power / Slow 4G profile. One desktop run used Lighthouse's desktop profile and custom throttling. Scores can vary between runs; use the individual metrics rather than treating the score as a deterministic regression threshold.

| Metric | Mobile run 1 | Mobile run 2 | Desktop run 1 |
|---|---:|---:|---:|
| Performance | 61 | 66 | 93 |
| FCP | 1.5 s | 1.1 s | 0.3 s |
| LCP | 5.4 s | 5.4 s | 0.9 s |
| TBT | 200 ms | 130 ms | 140 ms |
| CLS | 0.218 | 0.215 | 0.112 |
| Speed Index | 5.3 s | 4.4 s | 1.2 s |

The mobile LCP remained 5.4 seconds across both runs. This is a repeatable lab bottleneck in this capture window, not evidence of real-user Core Web Vitals because CrUX data is unavailable.

### LCP diagnosis

The mobile LCP element was a Leaflet base-map tile:

`img.leaflet-tile` — `/api/tiles/osm/6/45/32`

The first mobile run's LCP breakdown was:

| Subpart | Duration |
|---|---:|
| Time to first byte | 0 ms |
| Resource load delay | 5,750 ms |
| Resource load duration | 130 ms |
| Element render delay | 60 ms |

The resource-load delay dominates. The tile download and element render are comparatively short. Lighthouse reports that the request is discoverable in the initial document and recommends high fetch priority; this does not establish that a fixed tile URL is safe to preload. The current map's first-fit and data-loading behaviour must be understood before changing when or which tile is requested.

Desktop LCP breakdown was 10 ms TTFB, 610 ms resource-load delay, 120 ms resource-load duration and 410 ms element-render delay.

### Other measured diagnostics

- **Mobile layout shift:** `.public-warning-workspace` accounted for approximately 0.203 of the 0.218 CLS in the expanded Lighthouse breakdown. The desktop report attributed approximately 0.106 to `.map-container`. Investigate actual size/position changes before adding layout reservations or CSS overrides.
- **Unused JavaScript:** the mobile report estimated approximately 135 KiB of savings across `main-AH28PBp8.js` (45.5 KiB), Leaflet (24.0 KiB), `public.js` (21.8 KiB), and the Supabase UMD bundle (43.7 KiB). The public HTML loads `/src/features/voyage-planner/public-entry.ts` as its module entry; confirm the final build manifest mapping before considering any feature-level deferral.
- **Render-blocking CSS:** estimated savings varied between 140 ms and 560 ms across the mobile/desktop reports. The measured stylesheets were Leaflet, tokens, components, onboarding and Voyage Planner CSS. Do not split or defer them solely from this variable estimate.
- **Touch targets:** the report identified onboarding step buttons and 26×26 px public warning markers as failing touch-target size/spacing checks. This is a concrete accessibility follow-up; retain the visual marker size if desired, but assess a larger hit area separately.
- **CrUX:** no real-user field data was available, so lab results must not be presented as population-level performance.

### Console measurement status

The authenticated React console was not measured. The unauthenticated `/console` PageSpeed attempt did not complete, and the CI run confirmed that `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` are not configured. The public page loads its own Voyage Planner module; `console.html` separately loads `src/main.tsx`. Do not claim that console route code affects public-page initial load or implement route-level splitting without a successful authenticated console measurement.

### Optimization decision

No source-code optimization is included in this measurement update. The data establishes an LCP delay and unused-JavaScript opportunity, but does not yet prove a safe minimal fix. Do not preload a fixed OSM tile, change map first-fit behaviour, alter tile providers, or split CSS based on this report alone. Investigate the delayed first tile and the public planner entry as separate, evidence-led follow-ups.

**Report:** [PageSpeed Insights — public NAVAREA portal](https://pagespeed.web.dev/analysis/https-navarea-helmology-com/5fumtq5gf2vqw3n0p9594k?form_factor=mobile)

