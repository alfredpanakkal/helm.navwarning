# Whole-Codebase Review Findings
| F-010 | Minor | `scripts/navarea-pages/productionSeoAudit.mjs`, `scripts/navarea-pages/production-seo-audit.mjs` | The production audit rejected valid extra robots directives (for example `max-image-preview:large`), treated Cloudflare Preview's intentional `X-Robots-Tag: noindex` as a production failure, and did not reject an `X-Robots-Tag: nofollow` header. | Parse robots directives rather than exact-match the string; allow noindex only for a separately configured preview origin while requiring the preview noindex header; reject nofollow in all environments. Added regression tests and clarified the runbook. | Fixed in PR #264; exact production and Cloudflare Preview audit commands passed all 740 pages. Final PR CI is pending. |
| F-011 | Major (resolved) | `package.json`, `package-lock.json`, `bun.lock` | Dependency audit found 18 vulnerabilities (2 critical, 9 high, 7 moderate), primarily through the unused legacy `@vercel/node` development runtime and stale Vite/Zod/Express dependency versions. | Removed unused `@vercel/node`; updated Express 4.22.3, Vite 6.4.6 and Zod 4.6.7 within existing major lines; applied compatible transitive fixes and regenerated npm/Bun lockfiles. Added `npm audit --audit-level=moderate` to CI. | Fixed in PR #265, merged into `build/integration` as `44f719dc8535cd0351686eff99f8be56ef118c06`; CI run #1215 attempt 2 passed and npm audit reports zero vulnerabilities. |

Review scope: repository architecture, Worker routing, public warning-page rendering, SEO generation, admin API boundaries, client API call sites, security-sensitive utilities, package/runtime configuration and contributor documentation.

Review method: read-only source review and repository-wide code searches, supplemented by GitHub Actions verification. No independent subagent or separate-session reviewer and no `/code-review` or `/security-review` command is available in this environment; this review was performed directly using the repository's `security-and-hardening` guidance.

## Findings

| ID | Severity | File / line | Problem | Fix / decision | Status |
|---|---|---|---|---|---|
| F-001 | Critical | `worker/index.ts:179-183` | Every warning-detail URL was rewritten to the intentionally noindex `/warning-shell`, even when prerendered HTML existed. This broke direct warning pages and caused Google to see noindex. | Serve the generated asset first; use the noindex shell only on asset 404. Added Worker regression tests and a local Wrangler runtime smoke test. | Fixed in PR #253; included in final integration PR #262, merged to main and production-verified on 2026-12-18. |
| F-002 | Major | `scripts/navarea-pages/navareaConfig.mjs:429-456` | Untrusted `canonical_id` text was interpolated into HTML title/social metadata and breadcrumb JSON-LD. A malformed identifier could inject markup or terminate the JSON-LD script element. | Escape title metadata; serialize JSON-LD from an object and escape script-sensitive characters. Added hostile-identifier regression test. | Fixed in PR #256; included in final integration PR #262, merged to main and production-verified on 2026-12-18. |
| F-003 | Major (under architectural reassessment) | `worker/index.ts:33-45,143-146`; `src/services/api.ts:934-1023`; `src/components/CsvUploaderView.tsx:611,747`; legacy Express handlers | The Worker does not dispatch `/api/pipeline/parse-markdown`, `/api/pipeline/bulk-ingest-ai` or `/api/pipeline/bulk-audit-ai`; legacy implementations exist in Express and console call sites have been identified. This is a route-parity gap, but it has not yet been established that these capabilities remain necessary. Existing automated ingestion, manual paste, deterministic parsing and the parsing-audit workflow may cover the required operations. | Revised Priority 3 (`PLAN.md`) requires a read-only caller/capability audit before deciding whether each route/UI should be KEEP, REPLACE, REMOVE or DEFER. The intended AI operating model is Claude or ChatGPT as external batch operators using their existing direct Supabase connections; no AI API integration, inference server or new console is planned by default. If a route is retained, it must meet authentication, validation, request-size and production-grade rate-limiting requirements. | P3.1–P3.2 decision complete; removal implemented in stacked PR #274, CI pending. Keep deterministic Markdown/file imports and the separate Gemini diagnostic. |
| F-004 | Minor | `api/admin/login.ts` and eight other API handlers | Nine API handlers combined wildcard origins with `Access-Control-Allow-Credentials: true`, an invalid credentialed CORS combination. | Removed the credentialed CORS header from all nine handlers while retaining non-credentialed wildcard CORS and the existing allowed headers. Added a repository-wide regression test. No arbitrary Origin reflection. | Fixed in PR #261; included in final integration PR #262; CI run #1180 passed and production release completed. |
| F-005 | Minor | `index.html:87-94` | Dataset structured data has no `license` property. The dataset aggregates third-party bulletin content with source-specific reuse terms; the repository software license does not license those bulletins. | Add source-aware `conditionsOfAccess` and `usageInfo`, and document source terms on About. Do not invent a blanket license. | Source-aware `conditionsOfAccess` and `usageInfo` added; blanket license intentionally omitted until source rights are established. Fixed in PR #259 and included in final integration PR #262; production About/Dataset metadata verified. |
| F-006 | Minor | `AGENTS.md`, `README.md`, `DESIGN.md`, `server/auth.ts`, `public/assets/js/navarea-page.js` | Contributor docs and comments still described Vercel as the production host after the migration to Cloudflare Workers. | Update hosting/runtime descriptions to Cloudflare Workers + Static Assets and identify `vercel.json` as legacy metadata. | Fixed in PR #260 and included in final integration PR #262; Cloudflare hosting documentation is on main. |
| F-007 | Major (resolved) | `wrangler.jsonc` | Hosted Workers Preview builds failed because the required top-level `previews` block was missing, despite per-branch Preview configuration already being enabled. | Added an empty `previews` block and a regression test. Verified successful hosted Preview deployment and fetched static warning pages plus the missing-warning fallback. | Fixed in PR #253 and included in final integration PR #262 and production deployment. |
| F-008 | Verification gap | Google Search Console | Private affected-URL samples for the `noindex` and alternate-canonical reports are not available in this repository context. | Use `docs/SEO_RECOVERY_RUNBOOK.md` to inspect the exact affected URLs, validate the live response, compare user/Google canonicals and request validation after deployment. | Open — requires Search Console URL export or connected access. |
| F-009 | Minor | `scripts/navarea-pages/seoPolicy.mjs` | Prefix-only matching missed robots.txt and `_headers` wildcard segments inside a path, so some future `Disallow` or `X-Robots-Tag: noindex` rules could evade the validator. | Added a shared escaped wildcard matcher supporting `*` anywhere and `$` end anchors, plus two regression tests. | Fixed in PR #254 and included in final integration PR #262; CI run #1161 passed. |

## Security review notes

- The warning-detail client hydration code escapes dynamic text before assigning generated markup to `innerHTML`; its region identifier is constrained by a fixed NAVAREA regex.
- Regional warning rendering escapes warning IDs, titles, bulletin text and metadata; generated detail links require a numeric warning/year suffix.
- The Leaflet `dangerouslySetInnerHTML` use renders SVG from the fixed `PRIMARY_SYMBOLS` mapping, not user/database content.
- The public map badge uses a numeric warning count and a fixed freshness label.
- Worker admin mutations call the shared server-side admin verifier; the Worker API dispatches only registered handlers and returns 404 for unknown routes.
- `server/ssrfGuard.ts` contains a permissive empty-allowlist branch, but repository-wide call-site search found no caller of `safeFetch` outside that utility. Treat it as dormant code, not an active production SSRF path; review before reusing it.
- No database schema, RLS, production secrets, CORS settings, rate limits, DNS, or Cloudflare deployment settings were changed.
- Package-manager audit is now enforced in CI with `npm audit --audit-level=moderate`; PR #265's final audit reports zero vulnerabilities.

## Review assessment

Phase 5 Dataset rights documentation is merged in PR #259. Phase 6 Cloudflare hosting documentation and the read-only production audit/runbook are merged in PR #260. F-004 CORS policy correction and regression test are merged in PR #261. F-011 dependency remediation is complete in PR #265; npm audit reports zero vulnerabilities and both lockfile install paths pass. Google Search Console validation remains pending because the affected URL samples/account are unavailable.

No Critical or Major finding within the approved SEO/warning-page implementation remains unfixed in its respective PR. F-003 is a Major architectural finding under reassessment. The absence of three legacy AI routes does not by itself justify restoring them. Priority 3 (`PLAN.md`) first verifies their callers and unique capabilities against existing ingestion, manual parsing, deterministic parsing and audit workflows, then makes an evidence-backed KEEP / REPLACE / REMOVE / DEFER decision. Claude and ChatGPT are intended to operate as external batch processors through existing Supabase connections, not through a new application AI integration. Any endpoint ultimately retained must still meet the required security controls; no unthrottled AI endpoint was exposed. The hosted Preview configuration finding (F-007) is fixed in PR #253. The required `previews` block is merged in `build/integration`; fresh Phase 5 and Phase 6 replacement branches are based on that integration state.


## Production release verification — 2026-12-18

- Final integration merged as `b8b6ec88afc61f22b6ac7cb63093d160d50b0227`; current main head `95fb50fe6883ae015dea7d92ddbf23d99b09fa12` is the subsequent snapshot-refresh commit.
- Cloudflare production deployment `748bb2a1-32bd-425c-98f3-dc737eb702d8`, Worker version `449e01f9-4ed5-4d7d-a46f-2538adfda4d3`, succeeded.
- Production robots, sitemap, homepage, warning detail and About endpoints were fetched. A 10-minute telemetry window showed six production requests, all 200, and zero Worker event errors.
- Remaining operational limitations: the full `seo:production-audit` CLI command was not executed; Google Search Console recovery has not been performed; JavaScript-driven live map data was not manually verified in a real browser.
- F-003 remains Major/open because safe route restoration requires a Cloudflare rate-limiting binding. No unthrottled AI endpoint was exposed and no Cloudflare environment/security setting was changed.


## Current disposition — 2026-12-18

- Final integration PR #262 is merged to main; production Worker deployment and representative public routes were verified. Post-release documentation PR #263 is also merged.
- F-001, F-002, F-004, F-005, F-006, F-007 and F-009 are resolved in the production release.
- F-010 is fixed in PR #264. Production and hosted Preview audits both passed the full 740-page inventory; preview mode requires Cloudflare's noindex response header while preserving production canonicals and indexable HTML robots metadata.
- F-011 is resolved in PR #265, merged into `build/integration`; npm audit reports zero vulnerabilities, both npm/Bun install paths pass, and CI enforces the audit threshold.
- F-003 remains the only open Major functional finding in the Worker API. The deployed Worker has only the Static Assets binding; adding a rate-limiting binding changes production security/environment configuration and requires explicit approval. No unthrottled AI endpoints were exposed.
- F-008 remains an operational verification gap: Google Search Console URL Inspection and Validate Fix require the private affected-URL list and account access.
- The full npm audit was rerun after dependency remediation in PR #265 and reported zero vulnerabilities. No `--force` updates were used.
- GitHub Actions runner requests to the production sitemap returned HTTP 403 from Cloudflare. The exact production audit command passed from the isolated Node workspace; the external audit was therefore removed from mandatory GitHub Actions CI to avoid treating a runner/WAF restriction as a site defect.
- No independent reviewer/subagent or `/code-review`/`/security-review` tool was available. This remains an author-side review, not an independent security assessment.
- Build succeeds with existing non-fatal warnings for a browser-externalized `crypto` import, mixed dynamic/static imports, and a console chunk above 500 kB. These were not introduced by the remediation and are recorded as residual performance/build warnings.


## Priority 3 plan revision — 2026-12-19

F-003 is not being treated as an automatic Worker route-restoration task. See `PLAN.md` for the revised audit-first plan. Route/UI decisions are pending evidence from caller, workflow and capability analysis. No code, production setting, database schema or warning data was changed by this planning update.


## Priority 3 audit findings — 2026-12-19

The following findings were verified during P3.1. They are open implementation items, not claims that fixes have already been applied.

| ID | Severity | File / line | Problem | Required fix | Status |
|---|---|---|---|---|---|
| F-012 | Major | `src/lib/supabaseServer.ts` | `syncWarningsToSupabase` previously ignored the returned Supabase `.rpc()` error and fell back to direct master/geometry table writes when the RPC threw. | PR #272 checks the returned `error`, propagates thrown errors to the outer failure result, and removes the non-atomic fallback. Regression tests cover returned errors, thrown errors and successful RPC. | Implemented in PR #272; CI #1239 passed; hosted PR preview unavailable |
| F-013 | Major | `src/services/api.ts`; `api/supabase/sync.ts` | `saveImportedWarningsToSupabase` previously called the Express-only `/api/supabase/save-warnings` route and then attempted direct browser writes on failure. | PR #272 routes persistence through `/api/supabase/sync` with `getAdminHeaders()`, checks HTTP/application success and removes the direct browser-write fallback. The obsolete Express route remains for the separate F-014 caller-removal slice. | Implemented in PR #272; CI/Preview verification pending |
| F-014 | Major | `src/components/ManualParserView.tsx:79-168,236-297`; `worker/index.ts:33-45`; `server.ts:1803-2320` | The console manual parser calls Express-only `parse-manual`, `parse-jhod` and `parse-jhod-batch` handlers that are not registered in the production Worker. It falls back to client-side parsing and then invokes the unsafe import-save helper. The separate backend already provides a region-aware manual-ingest workflow. | Replace the duplicate console parser with concise instructions/link to the existing backend manual-ingest workflow. Remove the unused Express-only parser routes and wrappers after caller verification. | Open — P3.7 |
| F-015 | Minor | `src/App.tsx`; `src/components/CsvUploaderView.tsx` | The App callback repeated the import component's persistence after the component had already saved the batch. | PR #272 makes the App callback local-state-only; the import component retains the awaited persistence operation. | Implemented in PR #272; CI/Preview verification pending |
| F-016 | Major | `Helm.Warning.Backend/migrations/20261026_parsing_audit.sql:73-81`; live Supabase RLS metadata | The audit/proposal tables have RLS enabled with no anon/authenticated policies. The connected SQL tool executes as `postgres`, which bypasses those restrictions. Giving Claude/ChatGPT this connection for direct writes would grant broad production database authority rather than proposal-only access. | Keep AI operators read-only and have them emit structured proposals. Direct AI writes require a dedicated restricted role or narrowly scoped RPC, separately reviewed and explicitly approved before any production security change. | Blocked — explicit production security approval required |
| F-003 | Major (under architectural reassessment) | `worker/index.ts:33-45,143-146`; `src/services/api.ts:934-1023`; `src/components/CsvUploaderView.tsx:611,747`; legacy Express handlers | The three AI bulk routes are absent from Worker dispatch. Their Express handlers are local-development-only: Markdown AI returns generated warning candidates with synthetic identifiers/default timestamps; bulk AI ingest returns candidate objects without persistence; bulk AI audit returns transient annotations without a persistent audit/proposal record. Existing backend ingestion and parsing-audit workflows cover the durable processing responsibilities. | Initial recommendation: remove the three AI bulk routes and associated AI console actions; retain deterministic Markdown/file import utilities and the backend audit workflow. Formal KEEP/REPLACE/REMOVE/DEFER decisions are recorded in P3.2 before implementation. | Open — P3.2 decision matrix / P3.7 implementation |

### P3.1 security boundary

No AI proposal was inserted, approved, applied or deleted during this audit. The 13 existing pending proposals, 1 approved proposal and 5 applied proposals were left unchanged. No production SQL mutation, migration, RLS change or credential access was performed.


## P3.2 route dispositions — 2026-12-19

The formal matrix is `docs/ai/ROUTE_DECISION_MATRIX.md`.

- **F-003:** decision complete — REMOVE the three legacy AI bulk routes and associated AI controls. Keep deterministic Markdown/file import. Implementation remains P3.7.
- **F-014:** decision complete — REPLACE the console manual parser with the backend manual-ingest workflow link; remove its Express-only route wrappers after caller removal. Implementation remains P3.7.
- **F-013:** decision complete — REPLACE `/api/supabase/save-warnings` and browser fallback with the existing admin-authenticated `/api/supabase/sync` route. Implementation remains P3.7.
- **F-012/F-015:** fixes remain P3.7 (atomic RPC fail-closed and single persistence owner).
- **F-016:** remains blocked pending explicit approval for a restricted production database role or narrowly scoped RPC. No direct AI writes are permitted in the interim.


## P3.3 AI Processing Kit review — 2026-12-19

The seven model-neutral documents under `docs/ai/` define read-only batch analysis and output proposals only. They explicitly prohibit direct database mutations through the current `postgres` connector, limit proposal fields to the existing backend allowlist, and preserve human approval and the protected apply workflow. F-016 remains blocked until a restricted production write identity/RPC is explicitly approved.


## P3.4 Supabase write-gate disposition — 2026-12-19

- F-016 remains **Blocked** for direct AI production writes. The current SQL connector is `postgres`; RLS on audit/proposal tables is not a boundary for that role.
- The read-only batch lifecycle and future least-privilege design are documented in `docs/ai/SUPABASE_BATCH_OPERATIONS.md` and `docs/ai/WRITE_GATE_DESIGN.md`.
- No production role/grant/RLS/function change was made. A restricted reader/proposer identity requires explicit approval before implementation.


## P3.5 validation and approval controls — 2026-12-19

- F-016 remains blocked pending explicit production security approval; P3.5 does not change RLS or database roles.
- The validation matrix now records the exact backend proposal allowlist, allowed values, evidence and snapshot requirements, and the existing apply workflow's human-approval gate.
- No AI operator can approve or apply proposals. Geometry, lifecycle and source-identity corrections remain outside the proposal allowlist.


## P3.7 persistence hardening — PR #272 (2026-12-19)

- F-012, F-013 and F-015 have implementation changes in PR #272 against `build/integration`.
- The RPC result's `error` is now checked; both returned and thrown failures exit through the existing error result. The direct master-row and child-geometry fallback has been removed.
- Import persistence now uses the authenticated Worker `/api/supabase/sync` route and has no browser-side table-write fallback.
- The App commit callback now updates local state only, avoiding the duplicate persistence call.
- Added unit tests for RPC failure/success and import routing/fail-closed behavior.
- PR #272 is open. Do not mark these findings resolved until CI and hosted Cloudflare Preview verification pass.


### PR #272 verification — 2026-12-19

- CI run #1239 passed both jobs. TypeScript, Vitest, production build, Wrangler bundle, sitemap, local Worker smoke, SEO policy, 48 public browser tests and 8 authenticated console reflow/accessibility tests passed; Bun frozen-lockfile passed.
- The CI run tested the application/test changes. Subsequent commits on the PR branch changed documentation only.
- Hosted Cloudflare PR preview remains unavailable because the existing Workers Build trigger includes only `main`. Do not change this Cloudflare setting without explicit approval.
- F-012/F-013/F-015 are implemented and CI-verified but remain pending final preview-gate disposition; do not mark fully resolved yet.


## P3.7 manual workflow route cleanup — PR #273 (2026-12-19)

- F-014 implementation is prepared in stacked PR #273: ManualParserView is replaced by a backend manual-ingest workflow link; the App fallback and manual/JHOD client wrappers are removed; the three Express-only manual/JHOD handlers are removed.
- F-013's obsolete Express `/api/supabase/save-warnings` handler is removed after PR #272 migrated the only app caller to authenticated Worker `/api/supabase/sync`.
- Added a source-policy regression test for the removed routes/wrappers and retained workflow link.
- The existing backend workflow and parser remain unchanged. Shared JHOD contract/corpus files and the ECDIS editor are retained because other tests/components use them.
- PR #273 is stacked on PR #272; CI is pending. Do not merge or retarget it before PR #272 is integrated.
- F-003 remains open for the separate removal of the three AI bulk routes and AI-only CSV/Markdown controls. Deterministic Markdown and structured file-import functionality must be retained.


## P3.7 AI bulk route/UI removal — PR #274 (2026-12-19)

- F-003 route decisions are implemented: remove the three Express-only AI bulk/Markdown endpoints and their client wrappers.
- Removed the default AI bulk tab, AI batch audit action, rejected-item triage/override UI, and Markdown Gemini engine/model selector.
- Deterministic `parseMarkdownToWarnings` and the existing Markdown samples remain; CSV/TSV/Excel, GPX, ZIP/S-124 and FreeOpenAPI import paths remain.
- The separate `/api/admin/test-gemini` diagnostic and existing backend parsing/audit workflows remain.
- Added `api/legacyAiBulkRoutesPolicy.test.ts` to prevent the removed routes/wrappers/UI from returning and verify deterministic Markdown stays.
- PR #274 is stacked on #273/#272; CI is pending. No production Worker routes or Cloudflare bindings were added.


### P3.7 CI verification update — 2026-12-19

- F-014/manual workflow cleanup in PR #273: CI #1246 passed both jobs, including all 8 authenticated console reflow/accessibility tests.
- F-003/AI bulk route and UI cleanup in PR #274: CI #1254 has passed Bun, TypeScript, Vitest, build, Worker bundle, sitemap, local Worker smoke, SEO and 48 public browser tests; authenticated console tests are pending.
- One public snapshot-cache browser test timed out intermittently in earlier attempts; it passed in the latest PR #273 and #274 attempts.
- Keep PRs open and stacked; no merge or production change has been made.


## Priority 3 implementation merge disposition — 2026-12-20

### Resolved by merged PRs

- **F-012 — RPC fail-closed handling:** resolved by PR #272. Returned Supabase RPC errors and thrown exceptions are treated as failures; non-atomic direct master/geometry fallback is removed.
- **F-013 — import persistence route:** resolved by PR #272. Imported warning persistence uses the existing authenticated Cloudflare Worker sync route; browser-side direct table-write fallback is removed.
- **F-015 — duplicate persistence ownership:** resolved by PR #272. The import component/service owns the awaited persistence operation; the App callback updates local state only.
- **F-014 — legacy manual parser path:** resolved by PR #273. The duplicate console parser and obsolete Express-only manual/JHOD routes/client wrappers are removed; the existing backend manual-ingest workflow is linked instead.
- **F-003 legacy AI bulk routes/UI:** resolved for the approved removal scope by PR #274. Express-only AI bulk routes and their AI-only console controls/wrappers are removed. Deterministic Markdown and structured file imports, the Gemini diagnostic and backend ingestion/audit workflows are retained.

### Verification and residual limitations

- PR #272 CI run #1244, PR #273 run #1252 and PR #274 run #1255 all completed successfully. Both Node/TypeScript and Bun frozen-lockfile jobs passed for each PR.
- The final stacked PR's CI included TypeScript, Vitest, production build, Worker bundle, sitemap, local Worker smoke, SEO policy, public browser and authenticated console browser checks.
- No post-merge push workflow was returned for the final merge commit. The final merge commit's combined status exposed only a pending legacy Vercel status; Vercel is not the active deployment platform and is excluded from this verification.
- Cloudflare hosted PR previews are not configured for feature branches; local Worker smoke is the available CI evidence. No Cloudflare build trigger or production configuration was changed.
- P3.6 remains partial because the 19-record review was unblinded. Independent blind model evaluation remains outstanding.
- No production Supabase data/schema/RLS/role, backend repository, secrets, DNS, Cloudflare production setting or warning data was changed. `main` remains untouched by this merge sequence.


## P3.8 whole-codebase review — 2026-12-20

| ID | Severity | File / line | Problem | Fix / decision | Status |
|---|---|---|---|---|---|
| F-017 | Major | `worker/index.ts:84-130,211` | Worker API request parsing buffered unbounded request bodies with `request.text()`; a large request could consume excessive memory before handler validation. | Added a 2 MiB streaming body limit, early Content-Length rejection, HTTP 413 response and regression coverage for streamed bodies. | Fixed in PR #276; latest full CI verification pending. |
| F-018 | Major | Cloudflare zone `helmology.com`, `http_ratelimit` ruleset; `api/supabase/sync.ts`, `api/admin/test-gemini.ts` | Retained Worker admin routes have no production-grade route-specific rate limiting. Read-only inspection of the zone ruleset found only the leaked-credential check, not a sync or Gemini diagnostic limit. | Add an approved Cloudflare zone-level rate-limit rule or an approved Worker rate-limiting binding. In-memory isolate throttling is not an acceptable substitute. | Open — requires explicit approval because it changes production Cloudflare security settings. No setting was changed. |
| F-019 | Major | `server.ts:250,981-1008` | Local Express `/api/supabase/sync` ignored the submitted request payload and synchronized its in-memory snapshot, unlike the Cloudflare Worker path. | Added the shared sync-payload parser and a 2 MiB route-specific Express JSON parser; submitted warning arrays now take precedence, with in-memory fallback only when the payload is absent. | Fixed in PR #276; latest full CI verification pending. |
| F-020 | Major | `api/supabase/sync.ts:44-55`; new `api/supabase/syncPayload.ts` | Malformed collections were silently coerced to empty arrays, and warning records without usable identifiers could be skipped while the endpoint reported success. | Added shared runtime validation for object payloads, array collections, warning identifiers, raw-text type and spatial geometry container shape. Invalid payloads return HTTP 400. | Fixed in PR #276; latest full CI verification pending. |
| F-021 | Major | `src/lib/supabaseServer.ts:226,327`; `src/services/api.ts:745`; `src/components/CsvUploaderView.tsx:570-576` | If a later per-warning RPC failed after earlier RPCs succeeded, the catch path returned zero and the UI did not disclose the confirmed partial write. | Preserve confirmed successful warning/geometry counts, return counts on failure, pass them through the client and update local state/message for the successfully persisted prefix. Retry remains safe because the RPC upserts by warning identity. | Fixed in PR #276; latest full CI verification pending. |

### Review limitations

- No fresh-context subagent or separate-session reviewer is available in this environment. The code was reviewed directly against the plan and repository guidance; this is not an independent review.
- No `/code-review` or `/security-review` command is available. Cloudflare Worker runtime and Supabase guidance were consulted.
- The only unresolved Major finding is F-018, which requires explicit approval for a production Cloudflare security-setting change.


## P3.8 remediation status update — 2026-12-20

PR #276 merged as `1518bb492772f03d2f4394d18e61797d0e0fc01b`. CI run #1273 completed successfully for both Node/TypeScript and Bun jobs. Cloudflare reported the PR preview deployed. Vercel preview failure is ignored because Vercel is not the active hosting platform.

| ID | Severity | File / line | Problem | Fix / decision | Status |
|---|---|---|---|---|---|
| F-017 | Major | `worker/index.ts:84-130,211` | Unbounded Worker API request-body buffering. | 2 MiB streaming cap, Content-Length precheck, HTTP 413 and regression test. | **Fixed and CI-verified in #276.** |
| F-018 | Major | Cloudflare zone `helmology.com`, `http_ratelimit` ruleset; retained Worker admin routes | No production route-specific rate limit for the sync/Gemini diagnostic admin paths. | Needs an approved Cloudflare zone rate-limit rule or approved Worker rate-limiting binding. No production security setting changed. | **Open — explicit approval required.** |
| F-019 | Major | `server.ts:250,981-1008` | Local Express sync ignored submitted payload and synced memory snapshot. | Shared payload parser; local route now uses submitted collections and uses memory only when the request body/collection is absent; 2 MiB route parser. | **Fixed and CI-verified in #276.** |
| F-020 | Major | `api/supabase/sync.ts`, `api/supabase/syncPayload.ts` | Malformed sync collections/records were silently accepted/coerced. | Shared runtime validation rejects invalid object/array shapes, warning IDs, raw text and spatial geometry container. | **Fixed and CI-verified in #276.** |
| F-021 | Major | `src/lib/supabaseServer.ts`, `src/services/api.ts`, `src/components/CsvUploaderView.tsx` | Partial per-warning RPC writes were reported as zero and not disclosed to users. | Preserve successful counts, return them to client, update local state for persisted prefix and explain safe retry; regression tests added. | **Fixed and CI-verified in #276.** |

### Review limitations

- No fresh-context reviewer/subagent or separate-session reviewer is available in the current connected environment. This direct review is not independent.
- No `/code-review` or `/security-review` command is available.
- The full repository still needs an independent review before merging the integration branch into `main`.
- F-018 remains open because implementing it would modify production Cloudflare security configuration and explicit approval has not been given.
- P3.6 remains pending a new blind sample and independent answer-key preparation/scoring.


## F-018 — rate-limit remediation status (2026-12-20)

- **Status:** Implementation prepared in PR #278; production activation pending explicit approval.
- Live zone inspection found the existing Free-plan zone `http_ratelimit` rule is already occupied by leaked-credential protection. No second zone-level rule was added.
- PR #278 adds Worker Rate Limiting bindings for `POST /api/supabase/sync` (5/60s/IP) and `POST /api/admin/test-gemini` (3/60s/IP), with fail-closed handling for missing/failing bindings and 429 for exceeded thresholds.
- TDD: test-only run #1287 failed on the expected four unimplemented behaviours; run #1289 passed the first implementation suite. Run #1290 includes two additional regression tests and is the final verification run for this head.
- Important limitation: Cloudflare Worker Rate Limiting counters are approximate and per-location. This mitigates per-IP bursts but is not a strict global quota. A hard global cap would require a Durable Object-backed limiter.
- No production zone ruleset or security settings were changed. Keep F-018 open until the implementation is reviewed, production activation is explicitly approved, and deployment is verified.


## F-018 — integration merge update (2026-12-20)

- PR #278 merged into `build/integration` at `f0a88b72a35aabad7118f0df797a1a1f0a9651d5`.
- CI run #1293 passed both jobs on final PR #278 head: 54 Vitest files, 526 passed and 1 expected failure; production build, Worker bundle, SEO, local Worker smoke, public portal browser tests and authenticated console accessibility tests also passed.
- Cloudflare preview build completed successfully, but no preview URL was provided by the current preview configuration; no manual browser test is claimed.
- **Production activation pending explicit approval.** Do not close F-018 as production-resolved until approved deployment and endpoint verification. Existing production zone ruleset remains unchanged.
- Worker Rate Limiting is approximate and per-location, not a hard global quota. Keep this limitation in the residual-risk record.


## Fresh CI finding — 2026-12-25

| ID | Severity | File / line | Problem | Fix / decision | Status |
|---|---|---|---|---|---|
| F-022 | High | `package.json`, `package-lock.json`, `bun.lock` | Fresh CI run #1303 failed at `npm audit --audit-level=moderate`: PapaParse 5.7.0 is affected by GHSA-2m3w-6mh6-8j3w (quadratic-time quoted CSV parsing can cause denial of service). | Updated direct dependency and both lockfiles to PapaParse 5.7.2 using the registry-published tarball URL and SHA-512 integrity. No audit threshold was changed and no force update was used. | Fix committed in `1dec8ce`, `27c32a4`, `45219aa`; CI run #1307 completed successfully: npm audit, typecheck, Vitest, build, Worker, sitemap, SEO and both browser suites passed. |

### Review status — 2026-12-25

- Targeted author-side review rechecked the atomic Supabase RPC boundary, authenticated sync client path, shared sync payload validator, Worker request-size cap and rate-limit enforcement, regression tests, legacy-route policy tests, manual-ingest replacement, and the model-neutral read-only AI kit / approval documents.
- No additional Critical/Major defect was confirmed in those inspected modules. This is not a fresh-context independent review and does not satisfy the independent-review gate.
- F-018 remains Major/open: production Worker rate-limit bindings require explicit production configuration/activation approval; Cloudflare's counters are approximate and per-location.
- P3.6 remains partial: a new private held-out sample and independent answer-key custodian/evaluator are still unavailable. The previously exposed 19-record sample remains excluded from blind metrics.
- Local full-repository review, npm install, tests, lint, typecheck and build could not be run from this session because no checkout is mounted and github.com DNS resolution fails in the execution container. GitHub Actions is the executable verification source.


## Fresh warning-sync validation finding — 2026-12-25

| ID | Severity | File / line | Problem | Fix / decision | Status |
|---|---|---|---|---|---|
| F-023 | Major | `src/lib/supabaseServer.ts` (`toFullNavarea`, sync batch preflight); `api/supabase/syncPayload.ts` | The sync payload accepted missing/unknown NAVAREA values. The persistence mapper defaulted a missing region to `NAVAREA I`, accepted arbitrary region strings, and silently skipped a warning with no canonical identifier. This could misfile navigational data or report a successful batch after dropping a record. | Added an explicit allowlist for NAVAREA I–XXI and BALTIC at the shared API validator and persistence boundary. Preflight now rejects missing/invalid NAVAREA and missing/invalid identifiers before the first write; canonical IDs must be strings. Added regression tests and corrected valid fixtures to include NAVAREA. | Implemented on `build/integration`; CI run #1325 (`51750459669`) has passed audit, typecheck, Vitest, build, Worker, sitemap, local Worker smoke and SEO policy; public Playwright passed and authenticated console browser tests remain in progress. |

### F-023 TDD evidence

- Test-first commit run #1314 (`51750174987`) failed five new assertions as expected: missing/unknown NAVAREA was accepted and the persistence layer defaulted/skipped invalid records.
- Implementation run #1320 (`51750298021`) exposed a regex-escaping error; corrected in commit `475b788` / `b424c4b`.
- Run #1323 (`51750337734`) then passed the new rejection tests but exposed one previously valid fixture that lacked the now-required NAVAREA. Added the real region to that fixture in `9a47376`.
- Run #1325 is the first full CI run for the corrected code and fixture. No result is claimed yet.
