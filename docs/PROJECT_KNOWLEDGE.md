# Project Knowledge — helm.navwarning

> Durable project knowledge and change history for the Helm.Warning platform.
> Entry point for agents is `AGENTS.md` at the repo root; this file is its
> knowledge appendix. Notes here are context — **live code always wins**;
> re-verify anything time-sensitive before acting on it.

## 1. Architecture facts

- Three entry points: `index.html` (public site, vanilla JS, no URL
  routing — Map/Data Bank/Info are JS tabs on `/`), `console.html`
  (React 19 SPA at `/console` with hash routes), `admin.html` (static
  Supabase login gate → redirects to `/console#/warnings/list`).
- Auth: Supabase Auth; admin = `app_metadata.role` ∈ {admin, superadmin}
  or `is_admin`. Server boundary: `server/auth.ts` `verifyAdminRequest`
  (fail-closed, Bearer JWT). All `api/admin/*` functions use it.
- Production hosting is Cloudflare Workers with Static Assets. `worker/index.ts`
  dispatches the production API handlers directly; `api/*.ts` are application
  handlers, not separately deployed functions. `wrangler.jsonc` owns routing,
  assets and Node compatibility. The Express `server.ts` runtime remains
  local-development only. Frontend reads Supabase directly via PostgREST.
- The Worker implements the previous clean-URL, sources redirect, warning
  detail shell, admin/console entry points and OSM/OpenSeaMap tile routes
  (CARTO was removed in the REMOVE_CARTO_KEEP_OSM execution, PR #281).
  Server-only Supabase and Gemini credentials are Cloudflare Worker secrets;
  never put service-role credentials in Vite variables.
- The daily `/api/scrape-navwarn` cron was removed with the legacy frontend
  scraper (PR #82); ingestion remains backend-driven in the separate
  Helm.Warning.Backend repository and its GitHub Actions.

- Sitemap: `public/sitemap.xml` is regenerated on every Cloudflare build
  with every public route — `/`, `/?tab=info` (`/about` and `/sources`
  301 here since PRs #100/#101), the 21 regional pages
  (`/navarea/I`…`/navarea/XXI`) and one URL per active warning detail
  page (PRs #57–#60); `/admin` and `/console` are `noindex`.

## 2. Verified security/lifecycle state (2026-10-24 audit)

- Admin auth strong (fail-closed, app_metadata only, 401/403). RLS
  migration `20261024_admin_lineage_and_audit_enforcement.sql` — append-only
  audit policies (`nav_warning_audits` no_update/no_delete) and
  `superseded_by` lineage — **confirmed applied to the live DB on
  2026-10-24** (maintainer pg_policies check; legacy authenticated write
  policies dropped, `is_admin()` search_path hardened, RLS enabled on all
  public tables).
- Warning lifecycle solid: scraper never deletes (upsert-only),
  `raw_text` immutable, status whitelist (active/cancelled/expired/
  superseded/unverified), mandatory audit on edits (refused if audit
  unreachable; AUDIT_FAILED on failed audit insert), optimistic locking
  (`expected_updated_at`, 409), rollback-safe NAVAREA move.
- Hygiene state (post PRs #35–#37, 2026-10-24): legacy `/export/*` snapshot
  routes removed, GSC placeholder meta removed, raw 502 passthroughs
  wrapped. Remaining minor: raw Supabase error detail in some admin-only
  scrape paths (intentional operational detail), CORS `*` on Bearer-only
  admin APIs (cosmetic).

## 3. Change history (merged PRs, with root causes)

### PR #29 (merged) — Vercel 500s fixed
All 8 Vercel functions importing shared server modules 500'd on every
request (incl. daily cron → scraper was silently dead). Root cause:
`"type": "module"` → functions run as Node ESM → **extensionless relative
imports** throw `ERR_MODULE_NOT_FOUND` at module load. Fix: explicit
`.js` extensions across 12 files in the serverless graph + osm/openseamap
tile rewrites. Confirmed on preview: `/api/admin/verify` returns 401 JSON.
**Convention: always use explicit `.js` specifiers in any file reachable
from `api/` functions.**

### PR #30 (merged 2026-10-24) — pipeline_runs ledger
Adds `migrations/20261026_pipeline_runs.sql` (parent row per run + child
per source, `parent_run_id`/`retry_of`, status running/succeeded/failed/
partial, counts + stage_errors JSONB, RLS admin-only, no deletes), fail-open
`src/lib/pipelineRunLedger.ts`, instrumentation in
`api/scrape-navwarn.ts`, admin-guarded `GET /api/pipeline/runs`, and a
Pipeline Run Ledger panel in `#/audit` (GenerationInspectorView.tsx).
**`20261026_pipeline_runs.sql` applied to live Supabase (maintainer
confirmed 2026-10-24).** Next: trigger a scraper run and check the
Pipeline Run Ledger panel in `#/audit`.

### PR #56 (merged) — Phase 1 SEO/a11y
Public pages have zero `<img>` tags; the audit's "36 images" = 30 inline
SVGs in index.html + 10 injected by public.js + Leaflet tiles (alt already
provided by Leaflet 1.9.4). Every decorative SVG now carries
`aria-hidden="true" focusable="false"`; rig-pin divIcon marker got
`role="img" aria-label`. Apple-touch-icon link added; PNG uploaded manually
by maintainer (binary pushes through the GitHub text API corrupt bytes
≥ 0x80 — UTF-8 double-encoding). Post-deploy 404 check for
`/apple-touch-icon.png` was ambiguous due to deploy lag; verify.

### Console UX audit fix series (6 PRs, all merged 2026-10-25)
Console audit found 16 issues; fixed as 6 small PRs (issue 13 deliberately
deferred). Maintainer merged each himself after preview checks.

1. **#62 — Routing history & deep-link state (issues 1, 7).** Root cause:
   replaceState-only history + hash carried only tab+status. New pure
   `src/lib/consoleRoute.ts` (grammar + `DataBankRouteState`
   {q,sort,dir,page,navarea} + default-omitting `buildConsoleHash`) +
   16 vitest cases. App: pushState on real view switches vs replaceState
   for in-view edits; symmetric hashchange (absent keys reset, per-tab
   filter ownership); Data Bank state round-trips via optional
   `routeState`/`onRouteStateChange` on `useDataBankModel`/
   `DataBankV2`. Known limitation kept: `sort`/`dir` deep-link params
   only active in custom sort mode.
2. **#63 — Loading truth & safe badge fallback (issues 2, 6).** Unknown/
   missing statuses were rendering green `held_with_geometry`; empty
   bank showed `geoPercent=100`. Fixed: amber NEEDS_REVIEW_CONFIG badge
   (HelpCircle, "Needs Review"), `isLoading` threaded App→DataBankV2→
   (skeleton rows role=status, status bar placeholders), `geoPercent` →
   `—` when bank empty. Skeletons engage only when list empty AND
   loading.
3. **#64 — Dialog & destructive-action safety (issues 4, 5).**
   `WarningEditModal` `requestClose()` (no-op while saving; dirty check
   via `buildPatch()` → confirm discard; wired to Escape/✕/Cancel);
   single-fire guards on ingestion commit (`committedId` keyed to
   `warning_id`), drawer Escape inert while fetching, all 6 list Verify
   buttons (`verifyingIds` Set + `.finally` release).
4. **#65 — Sticky offsets & z-index tokens (issues 3, 8, 16).** Sort strip
   `sticky top-0` was dead (trapped by `overflow-x-auto` ancestor, and
   56px header overlap): hoisted above the scroller,
   `sticky top-[var(--console-sticky-offset)]` (57px). z magic values
   replaced with CSS token scale in index.css: sticky 10 < chrome 50 <
   overlay 60 < fab 65 < overlay-raised 70 (edit modal, was z-[950]).
   Leaflet internal z-scale untouched.
5. **#66 — Copy feedback & focus/name parity (issues 9, 14).** 4 copy
   buttons used raw `navigator.clipboard.writeText` (no feedback,
   swallowed failures) → boolean `copyToClipboard` util (execCommand
   fallback) + "Copied!" feedback keyed per warning id; aria-labels on 12
   icon-only controls + focus-visible rings.
6. **#67 — Verify queue workflow + density floor (issues 15, 10, 11, 12).**
   App rendered WarningDetailModal with no `onVerify`/queue props →
   modal Verify never rendered, queue dead; `currentUnverifiedIndex`
   computed but unconsumed. Fixed: App wires verify/isolation/queue props;
   modal gets `verifyPending` single-fire guard (auto-advance on settle)
   + Prev/Next queue buttons. Density: double page gutter removed
   (DataBankV2 root inside App main padding), v2 rows `py-2 px-3`,
   action strip `mt-1.5`, scroller `max-h-[70vh] min-h-[300px]`,
   mobile cards `p-2.5`. Issue 13 deliberately deferred; legacy table
   path (statically `false`) and page-size options (route-state
   dependent) untouched.

### Compact merged-PR ledger (#31–#61) — one line each; full root causes live in the PR bodies
- **#31** console re-architected into 4 sections (Warnings/Ingest/Trace/System) with permanent legacy hash aliases (old `#/map`, `#/databank` etc. still resolve).
- **#32** read-only Audit Trail tab in WarningDetailModal (lazy fetch).
- **#33 / #34** map + ECDIS editor undo/redo, reset-to-original, diff banners, AMBIGUOUS confirm guard.
- **#35–#38** roadmap-6 cleanup: `/export` snapshot removal, Supabase 502 wrapping, Mistral-reference removal, dead code + orphan components + retired uiFlags.
- **#39–#42** JHOD db-sync silent catch surfaced; legacy authenticated RLS write policies dropped; 5 dead server.ts endpoints removed; parser confidence `VERIFIED`→`RULE_PARSED`.
- **#43** Phase-4 docs tidy — root review reports archived to `docs/archive/`, README/AGENTS current-state rewrite.
- **#45** Tier-1 admin fixes (audited Verify, unplotted_reason, manual supersede lineage, shared contract).
- **#46** P0 safety-regression suite ported to vitest (clean rebuild; #44 was closed unmerged after a CI splice failure).
- **#47** remaining milestone suites ported to vitest.
- **#48–#50** SEO Phase 1: single H1, SOLAS disclaimers, meta/manifest/sitemap, About page + developer section, banner + nav follow-ups.
- **#51** about.html moved into public/ (fixed `/about` 404 after #48).
- **#52–#55** perf series: first-warning render cut; admin-gate CDN scripts deferred; Leaflet 1.9.4 vendored locally + supabase UMD pinned 2.117.3 with SRI; console list rendered before spatial hydration.
- **#57–#59** 21 prerendered NAVAREA regional pages (`/navarea/I`…`/navarea/XXI`); `/sources` registry hub; prerendered warning detail pages + noindex shell fallback.
- **#60 / #61** README public-surface section + sitemap with warning detail URLs; About "Learn more" CTA.
- **#71** stale sitemap line in this file corrected (single-URL claim → per-build regeneration including warning detail URLs).

### PR #68 (merged 2026-10-25) — AGENTS.md + this file
Standard-format agent guide at the repo root plus this knowledge appendix,
so agents get conventions and history from the repository itself.

### Verify semantics series (PRs #73–#75, merged 2026-10-26)

- **#73 — mobile touch targets, safe verify flow, modal a11y
  (console-ux-68).** Coarse-pointer 44px touch layer, 2-tap sign-out
  confirm, {ok,error} verify contract (a failed VERIFY is shown inline and
  the modal no longer auto-advances), useModalBehavior + dialog semantics
  on 7 modals, 9–10px interactive text raised to 12px, and a 390×844
  touch-target/verify-safety Playwright suite. TS2448
  use-before-declaration fixed in cd88c53.
- **#74 — server-truth verify repaint.** Root cause:
  `applyLocalVerified` fabricated status 'active' / confidence 1.0 /
  geometry 'passed' — none of which the E1 verify endpoint stores (it only
  appends 'verified_by_admin' and returns the stored row). Now
  `App.applyServerTruth` mirrors the server-returned status / triage_tier /
  data_quality / qa_flags and re-derives confidence via the newly exported
  `deriveExtractionConfidence`. Local-only (offline/manual) warnings keep
  the optimistic path — there is no server row to mirror.
- **#75 — VERIFY promotes Tier B → A when the Tier A invariants hold
  (decided 2026-10-26).** Step 4b in `api/admin/warning-edit.ts`: on
  `patch.verify`, with no explicit `patch.triage_tier`, a Tier B row is
  promoted to A only when data_quality is EXPLICIT, ≥ 1 geometry exists,
  there is no unplotted_reason and status is not superseded; otherwise the
  verify stays flag-only and the row remains a candidate. The audit row
  records previous_tier → new_tier. `deriveExtractionConfidence` exempts
  'verified_by_admin' from the 0.9 cap (verified Tier A → 1.0), so
  verified rows leave both the review queue (< 0.8) and the card candidate
  check (< 1). Maintainer to run the ux:smoke verify-safety suite and a
  preview Quick Verify on Tier B rows with and without geometry.

## 4. Roadmap & open threads (as of 2026-10-25)

1. ~~Fix the two Vercel 500s~~ (done, PR #29)
2. ~~Confirm live DB protections~~ — `20261024` RLS migration **confirmed
   applied** 2026-10-24 (pg_policies; zero authenticated write policies)
3. ~~PR #30 pipeline_runs ledger~~ — merged 2026-10-24; `20261026`
   migration applied. **Next: trigger a scraper run, check the run ledger
   panel in `#/audit`.**
4. Console UX audit issue 13 — deliberately deferred
5. Post-deploy check: `/apple-touch-icon.png` 404 (deploy lag pattern)
6. Hygiene: legacy `/export/*` snapshot routes removed (PR #35); GSC
   placeholder + raw 502 passthrough wrapped (PR #37)
7. Vercel Hobby deploy budget: 100 deploys/day — exceeded 2026-10-25
   (`api-deployments-free-per-day`); batch pushes on busy days, treat a
   red Vercel PR status as possibly the rate limit
8. Keep-decisions (maintainer, 2026-10-24): **Parser v3 files
   (`triageEngine.ts`, `coordinateLexer.ts`, `parseTelemetry.ts` + its
   scripts) are unfinished but KEPT — wire in later, never delete.**
   Docs are Gemini-only (Mistral removed intentionally). Single-file
   offline export confirmed gone, not wanted.

## 5. Early history (pre-repo era) — reconciled 2026-10-25

Context recovered from the maintainer’s earlier Claude-agent notes
(Sept–Oct 2026, before this GitHub repo existed), cross-checked against
live code and the live Supabase DB on 2026-10-25. Kept as history — not a
description of the current system; live code wins.

- **Origin:** a single-file app generated in Google AI Studio, initially
  served from a Cloud Run URL: Leaflet/OpenSeaMap map, Claude API parsing,
  bulk paste mode, localStorage + CSV export, 21 NAVAREAs. Defects noted
  then: hardcoded calls to a backend that did not exist, leftover Gemini
  references. None of that code survives in this repo; the Vercel + React
  console architecture predates PR #1.
- **First scraping target: HydroBharat (NAVAREA VIII)**, with F12-observed
  endpoints `/o/oauth2/token` and `/o/nho-headless/map/combined`. Verified
  2026-10-25: **no HydroBharat script exists in `scripts/`** (only
  `scrapling_ingest.py`, `navarea-pages/`, test suites, `ux-audit/`). Any
  future direct call to those endpoints must go through the SSRF guard and
  the approved-source registry. The early table `nav_warning_vii_india`
  (“vii” was a typo for NAVAREA VIII) no longer exists.
- **2026-09-30 security hardening** (admin = Supabase Auth
  `app_metadata.role`, admin middleware, SSRF guard, express-rate-limit,
  protected AI/write routes) was done via an AI Studio agent with no
  independent review at the time; current state was independently audited
  2026-10-24 (§2). Still open: the SSRF guard has no dedicated test.
- **Resolved stale claims (verified 2026-10-25):** the
  `public.nav_warnings_map` SECURITY DEFINER view no longer exists (anon
  PostgREST returns PGRST205); the early failed RLS SQL’s
  `public.source_registry` was a naming error — the real table is
  `sources_registry`, which exists and is anon-readable; the deployment
  target is Vercel.
- **Parser lineage:** the 105-rule Parsing & AI-Labeling spec
  (v2.1 → v3.0; JHOD NAVAREA XI rule review 2026-10-11; 11-file parser
  review 2026-10-18) predates the implemented universal parser (#32) and
  the vitest port (#46/#47). The unfinished Parser v3 files are the ones
  covered by the keep-decision (§4 item 8).
- **Still undecided from that era:** domain purchase (none recorded — the
  site remains on `navarea.helmology.com`); map-update UX (pulse the
  marker vs auto-zoom to a new warning — no decision recorded).

## 6. Change history 2026-10-26 → 2026-11-03 (merged, one line each)

- **#76–#80** verify-semantics docs sync; map pin pulse after admin save (#78); atomic `admin_save_nav_warning` RPC + Tier B dashed "Unverified" public rendering (#79); dedicated SSRF guard test suite (#80 — closes the old "no test" thread).
- **#81** sources registry ingestion-reliability badges.
- **#82** legacy frontend scraper removed — ingestion is backend-driven (Helm.Warning.Backend); the `/api/scrape-navwarn` cron is gone from vercel.json.
- **#83–#92** brand series: unified Helm wordmark/favicon, tile mark, theme-aware README logo (`<picture>`), Cinzel 600 wordmark HELM.WARNING + docs/brand SVGs.
- **#93** three watch-state public themes (light / dark / night) in tokens.css.
- **#94–#96** console migrated to Helm.Ports conventions: raw palette classes → `gw-*`/ink tokens, P0 design polish; console index.css now declares the Helm.Ports hard constraints (single accent #2b6e8c, weight-500 cap enforced, shadows neutralized, Inter).
- **#97–#99** public IA: one top nav on all pages, map control stack, sources registry merged into the combined info surface.
- **#100/#101** `/about` merged into the Info tab at `/?tab=info` (`/about`, `/sources` → 301); info tab decluttered (fake "Sources" section removed, static registry is the single source list).
- **#102–#104 (merged 2026-11-03)** console design critique: full-width shell + single 56px header bar (#102); 220px fixed left rail, view-title type scale, map-toolbar dialect reconciliation (#103); WarningEditModal → right-side 560px drawer, settings-popover "Advanced layers" disclosure, popover density fixes (#104). Deferred to a follow-up: Data Bank sticky columns/column-visibility + keyboard shortcuts (60KB grid component, needs runtime testing).

## 7. Competitor Warning Design Study (approved 2026-11-12)

- **Design Study Specification**: [`docs/COMPETITOR_WARNING_DESIGN_STUDY.md`](COMPETITOR_WARNING_DESIGN_STUDY.md)
- **Implementation Checklist**: [`docs/TODO_WARNING_DESIGN_STUDY.md`](TODO_WARNING_DESIGN_STUDY.md)
- **Core Invariant**: 4 independent visual dimensions (Symbol, Colour, Geometry, Cluster).
  - Symbol: 6 primary glyphs (General, Military, Drifting, AtoN, Subsea, Wreck). All 16 internal categories preserved via non-destructive soft mapping.
  - Colour: 3 severity ring states (`--sev-critical`, `--sev-high`, `--accent`), decoupled from category.
  - Geometry: 7 explicit types (Point, Line, Polygon, Circle, Sector, Corridor, Displacement). Multi-zone preserves 1 warning → N labeled zones.
  - Cluster: Numeric dual-ring clusters apply strictly to point markers.
- **Execution**: 5-phase PR rollout (PRs #161–#165) delivering the 6-symbol system (#161), sector arcs/relocation (#162), multi-zone labeled splitting (#163), zoom hierarchy & boundary semantics (#164), and multi-theme contrast & golden validation suite (#165). Tracked in [`docs/TODO_WARNING_DESIGN_STUDY.md`](TODO_WARNING_DESIGN_STUDY.md).

## 8. UI Button Audit Series (PRs #158, #166–#182, merged 2026-11-12)

Comprehensive accessibility, design system alignment, and resilience sweep across all public and console buttons (5 phases, 15 PRs, tracked in `tasks/plan.md` and `tasks/todo.md`):
- **Phase 1 (Attribute Hygiene — PRs #158, #166–#172)**: Explicit `type="button"` across 100% of `<button>` elements in public HTML and React console (0 missing); wired ARIA states (`aria-expanded`, `aria-pressed`, `aria-selected`, `aria-current="page"`, `aria-controls`); accessible names on icon-only buttons; semantic `tablist`/`tab`/`tabpanel` markup for ingestion import tabs (#169).
- **Phase 2 (Moss Palette Alignment — PRs #173, #175–#177)**: Replaced rogue `emerald-`, `indigo-`, `sky-`, and `amber-` classes on buttons with Helm.Ports design system tokens (`var(--accent)` `#2F6B4F`, ink/canvas neutrals, or ghost borders); eliminated `active:scale-95` and `shadow-md` (#177).
- **Phase 3 (Touch Targets — PRs #178–#179)**: Public portal `.btn-sm` elevated to $\ge$ 44px min-dimensions under `@media (pointer: coarse)` (#178); console icon buttons reinforced to 32px natural and 44px coarse hit targets (#179).
- **Phase 4 (Single-Fire Guards — PR #180)**: Prevented duplicate write triggers by wiring `.finally` disable/re-enable to `refreshData` in public portal, connecting `runsLoading` disable guard in generation inspector, and adding confirmation before point deletion in ECDIS feature editor.
- **Phase 5 (Style Consistency Sweep — PRs #181–#182)**: Normalized button font weights to `font-medium` (500 max cap), replaced `rounded-lg`/`rounded-xl` on non-pill buttons with `rounded` (6px default radius), verified zero remaining drop shadows.

## 9. Recent frontend completion (merged 2026-11-30)

The following focused frontend PRs close the latest responsive, dialog-accessibility,
and neutral-theme work. They are complete; retain their regression coverage rather
than rebuilding the features.

- **#217 — 320px public portal reflow regression.** Added Playwright coverage for
  Map, Data Bank, and Info at 320×740, asserting the document does not require
  horizontal scrolling. This is a regression test; it does not itself represent
  a new layout change.
- **#218 — Mobile Review Queue severity clarity.** Added canonical hazard severity
  text (Critical / High / Moderate) to the shared warning hierarchy, distinct from
  extraction confidence. Unknown and null values remain absent rather than inferred.
  Metadata wraps on narrow screens; an authenticated 375px touch regression covers
  overflow and action target sizing.
- **#219 — Edit Drawer modal ownership.** While editing, the Details dialog remains
  mounted for focus restoration and scroll-lock lifecycle, but is inert and hidden
  from assistive technology; the editor is the only active modal. Escape handling
  belongs to the topmost editor. Authenticated 375px coverage exercises focus,
  dismissal, scroll lock, and reflow.
- **#220 — Neutral console theme-token cleanup.** Replaced the remaining three
  active raw slate treatments in stale source/pipeline status, the General category
  badge, and Superseded status with existing semantic tokens. Added regression
  assertions to the existing `themeContrast.test.ts`. No palette definitions or
  theme architecture changed.

**Current frontend baseline:** PRs #217–#220 are merged. The repository's default
branch was verified at `f4e430fdb669e172a9869eccf48c9a4b7e7e4d73` on 2026-12-01.
The 2026-11-30 automated NAVAREA snapshot refresh is a data-artifact commit,
not a frontend implementation change.

**Theme migration note:** The backlog's references to a separate raw-palette
allowlist and `themeTokens.test.ts` do not match the current repository. The
existing guard is `src/theme/themeContrast.test.ts`. PR #220's own inventory
identified and migrated the three active neutral slate treatments. Re-inventory
current usages before proposing any additional token migration; do not create a
parallel test suite or migrate intentional semantic/inverse colours merely to
remove utility classes.

