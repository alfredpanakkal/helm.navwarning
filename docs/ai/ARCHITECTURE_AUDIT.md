# Priority 3 — Architecture audit

**Audit date:** 2026-12-19  
**Target repository:** `alfredpanakkal/helm.navwarning`  
**Target branch at audit start:** `build/integration` @ `4404bca01ce442d99d500656baf88578da6b626e`  
**Main at audit start:** `13e07922154970325fb3b0c1d168ecb76bdf7c97`  
**Branch comparison:** 34 commits ahead, 0 behind  
**Related backend repository (read-only inspection):** `alfredpanakkal/Helm.Warning.Backend` @ `fb7b4a4c8a4aab352b5ba82f7cc8c062e30dc3b8`

No application code, production data, schema, RLS policy, secret, Cloudflare setting, DNS record or unmerged PR was changed during this audit.

## 1. Build stopped — baseline

### Repository state

- Read `PLAN.md`, `PROGRESS.md`, `README.md`, `AGENTS.md` and `REVIEW_FINDINGS.md`.
- `CLAUDE.md` is not present at the integration head.
- `build/integration` existed and was already based on current `main` (34 ahead, 0 behind).
- Open PRs #251 (landing page) and #252 (voyage route warning corridor) were preserved; neither is part of Priority 3.
- The integration branch's CI workflow already runs on pushes and pull requests targeting both `main` and `build/integration`.

### Verification baseline

GitHub Actions run #1221 (run ID `50360091893`) on the exact integration head `4404bca` completed successfully:

| Check | Result |
|---|---|
| Node 22 dependency install | Passed — 431 packages installed |
| `npm audit --audit-level=moderate` | Passed — 0 vulnerabilities |
| TypeScript | Passed |
| Vitest | 49 files; 497 passed; 1 expected failure |
| Production build | Passed |
| Wrangler Worker dry run | Passed |
| Sitemap validation | Passed |
| Worker route smoke | Passed |
| SEO policy validation | Passed |
| Public portal Playwright | 48 passed |
| Authenticated console Playwright | 8 passed |
| Bun 1.4.4 frozen-lockfile install | Passed |

The public browser suite logged non-fatal external tile/resource failures in the hosted runner; all 48 browser assertions passed.

A local clone was attempted in this execution environment but failed because it could not resolve `github.com`. Therefore local dependency installation, lint, test and build commands were not run. The exact-commit GitHub Actions results above are the verified baseline; no local run is claimed.

### Related backend baseline

Read-only inspection of `Helm.Warning.Backend` main found:

- Latest Unit tests run #777 on commit `fb7b4a4`: passed.
- Manual-ingest workflow run #50331715991 (2026-12-18): passed; its queue-drain log said the queue was empty.
- Scheduled parsing audit run #49891371003 (2026-12-16): passed in `audit_only` mode; 1,445 warnings examined, 8 issues reported, 0 proposals and 0 applied changes.

## 2. Existing data flow

The actual architecture is split across two repositories:

1. `Helm.Warning.Backend` owns source ingestion, regional parsers, manual-paste processing and Supabase synchronization.
2. `helm.navwarning` owns the public map, warning detail pages and the authenticated maintainer console. It does not scrape sources.

### Automated and manual ingestion

- Backend scheduled workflows collect source bulletins.
- The manual-ingest workflow supports direct `workflow_dispatch` input and drains `public.manual_ingest_queue` on its schedule.
- The current backend parser is Gemini-first for configured regions, with strict schema/coordinate-grounding validation and deterministic rule-parser fallback; NAVAREA II is explicitly rule-first. This processing happens at ingestion time, not when a user opens a warning.
- `scripts/run_paste_queue.py` claims queued rows and delegates processing to the backend's region-aware manual parser.
- The backend parser/sync path writes through its established Supabase synchronization logic; it is separate from the legacy Express import handlers in this frontend repository.
- The manual queue currently contains 3 historical rows: 1 `done`, 2 `failed`. All three were created on 2026-10-23. The latest 2026-12-18 queue drain found no pending rows.

### Parsing audit and corrections

The backend already has `scripts/audit_supabase_parsing.py` and `.github/workflows/supabase-parsing-audit.yml`:

- Weekly scheduled run defaults to `audit_only`; it is read-only and cannot dispatch proposal or apply modes.
- Manual dispatch supports `audit_only`, `propose_corrections` and `apply_approved`.
- `propose_corrections` currently uses Gemini and writes proposal records.
- `apply_approved` requires explicit `confirm_apply=true`, proposal IDs and the `production-corrections` GitHub environment.
- Applying a proposal re-reads the warning, revalidates the proposed value and source evidence, checks optimistic concurrency, and uses `admin_save_nav_warning` for an atomic update plus audit row.

The existing proposal allowlist is deliberately narrow: `categories`, `triage_tier`, `data_quality` and `unplotted_reason`. It does not allow AI proposals to change `canonical_id`, `raw_text`, `source_id`, dates or geometry.

### Live database metadata (read-only)

The connected production project was inspected using SELECT/catalog queries only:

| Table | Current observed rows / state |
|---|---|
| `parsing_audit_runs` | 11 rows: 5 successful proposals runs, 3 partial proposals runs, 2 failed proposals runs, 1 successful apply run |
| `parsing_correction_proposals` | 19 rows: 13 pending, 1 approved, 5 applied |
| `manual_ingest_queue` | 3 rows: 1 done, 2 failed |

RLS is enabled on these tables. `parsing_audit_runs` and `parsing_correction_proposals` have no anon/authenticated SELECT or INSERT access; the service role has INSERT privilege. The SQL connector used for this audit reports `current_user = postgres`. This is privileged database access, not a restricted AI write role.

**Security conclusion:** Do not allow Claude or ChatGPT to issue production mutations through a connection running as `postgres` or another broad service role. The AI Processing Kit must be read-only and produce structured proposal output until a restricted insert-only role or narrowly scoped RPC is explicitly approved and provisioned. RLS must not be weakened to make the existing connector work.

## 3. Frontend repository findings

### Production API routing

- `server.ts` Express routes are local-development-only.
- Production dispatch is the explicit route map in `worker/index.ts`.
- The Worker currently registers `/api/supabase/sync`, which is admin-authenticated and calls the shared synchronization service.
- The Worker does not register the three legacy AI routes or the adjacent manual-parser routes.

### Legacy AI bulk routes and console

| Route | Current implementation and caller | Initial disposition |
|---|---|---|
| `/api/pipeline/parse-markdown` | Express-only Gemini mode called from the Markdown import tab. The deterministic Markdown parser already runs locally. The AI handler creates synthetic identifiers and defaults missing issue/valid dates to the current time. | Remove AI route/mode; retain deterministic Markdown parsing. |
| `/api/pipeline/bulk-ingest-ai` | Express-only Gemini handler called from the default `ai_bulk` import tab. It returns candidate warning objects; it does not persist them. It generates synthetic IDs and fallback metadata, including default issue/valid dates and generic source values. | Remove route and AI bulk-import UI. |
| `/api/pipeline/bulk-audit-ai` | Express-only Gemini handler called from the same console component. It annotates the request-supplied warning batch and returns results; it does not create persistent audit/proposal records. | Remove route and transient AI audit UI; use the backend audit/proposal workflow. |

The AI bulk tab is the default tab in `CsvUploaderView`, although its API routes are not registered in production Worker dispatch. Keep the deterministic Markdown, CSV/TSV, GPX and S-124/file import utilities where they remain useful; do not keep a model selector or AI bulk actions in this console.

### Adjacent manual parser routes

`ManualParserView` calls `/api/pipeline/parse-manual`, `/api/ai/parse-jhod` and `/api/pipeline/parse-jhod-batch`. These handlers are also Express-only and are not in the Worker route map. The component falls back to client-side parsing and then calls the import-save helper.

The backend already has a region-aware manual-ingest workflow with direct workflow-dispatch input. The current frontend repository has no caller of `manual_ingest_queue`. The console's large Gemini/manual parser is therefore a separate, duplicative path. Initial recommendation: replace it with a small instruction/link view to the backend manual-ingest workflow; do not build another AI console or parser.

### Import persistence safety findings

Two independent write-path defects were found:

1. `saveImportedWarningsToSupabase` in `src/services/api.ts` calls `/api/supabase/save-warnings`, which exists only in the legacy Express server, not the Worker. If that route is unavailable it falls back to browser-side table upserts. That fallback writes `nav_warnings` and `raw_messages` directly, does not persist child geometries, and hardcodes `data_quality = EXPLICIT` and `parsing_method = RULE`.
2. `syncWarningsToSupabase` in `src/lib/supabaseServer.ts` awaits `client.rpc('upsert_nav_warning', ...)` without checking the returned `error` field. If the RPC throws, it falls back to direct master-row upsert and separate geometry delete/insert operations. This bypasses the intended atomic master-plus-geometry transaction and can leave partial state.

The Worker already exposes the correct admin-authenticated `/api/supabase/sync` route. The import client should use that route with `getAdminHeaders()`; direct browser writes and the legacy `save-warnings` path should be removed. The shared sync helper must fail closed when the RPC returns or throws an error.

A further duplicate-save path exists: `CsvUploaderView` saves the batch and then calls `onCommitWarnings`, while `App.handleCommitWarnings` also saves the same warnings. The single persistence owner should be the import component/service; the App callback should update local UI state only.

## 4. Initial architectural decisions

These are evidence-based recommendations to be formalised in P3.2:

- Keep backend automated ingestion and its region-specific parsers.
- Keep the backend manual-ingest workflow; no replacement parser or AI UI is needed in the console.
- Keep deterministic Markdown and structured file import utilities, but remove the AI bulk tab, AI audit action and Markdown AI mode.
- Remove the three legacy AI bulk routes; they are not production Worker routes and duplicate the backend's persistent audit/ingestion capabilities.
- Replace the legacy manual parser console with a link/instructions for the existing backend manual-ingest workflow.
- Keep the backend audit-only and approval/apply workflow. Do not allow AI to change geometry, lifecycle-authoritative fields, raw text or source identity.
- Claude/ChatGPT batch analysis is read-only by default and produces structured proposals/reports. Direct Supabase writes are blocked until a dedicated least-privilege database role or narrow RPC is explicitly approved.
- Route all retained file-import persistence through the existing admin-authenticated Worker sync endpoint and atomic database RPC. Fail closed on RPC errors.

## 5. Risks and open items

- 13 correction proposals are currently pending and 1 is approved. Do not apply or alter them as part of this phase.
- Two historical manual queue rows remain failed. They are not pending; do not retry or rewrite them without a separate decision.
- The current Supabase SQL connector is `postgres`; it is not suitable as a production AI write identity.
- A restricted proposal-write role/RPC would require a production security change and explicit user approval. No such change is included in this audit.
- Local commands could not run because this environment could not resolve `github.com`; use the exact-commit CI results until a local worktree is available.
- The backend repository was inspected read-only and was not modified. Its open PRs/branches remain untouched.

## 6. Files and implementation candidates

Current repository files implicated by the audit:

- `worker/index.ts`
- `server.ts`
- `src/services/api.ts`
- `src/lib/supabaseServer.ts`
- `src/App.tsx`
- `src/components/CsvUploaderView.tsx`
- `src/components/ManualParserView.tsx`
- `src/components/__tests__/CsvUploaderViewAccessibility.test.tsx`

No source code was changed in P3.1. P3.2 will formalise the route/UI decision matrix. P3.3–P3.6 will create and validate the read-only AI Processing Kit. P3.7 will implement only the approved cleanup and import-write safety fixes.


## 7. Existing repository contracts cross-checked

The audit also read `docs/PROJECT_KNOWLEDGE.md`, `docs/supabase-backend-contract.md` and `docs/deployment/cloudflare-workers.md`.

- The Supabase backend contract explicitly requires manual imports to use the atomic `upsert_nav_warning` RPC; direct writes to `nav_warnings` or child geometry tables are prohibited because they can leave master and geometry data inconsistent.
- The deployed Worker already exposes the admin-authenticated `POST /api/supabase/sync` endpoint for this purpose.
- The production Worker is not an ingestion runtime. The separate `Helm.Warning.Backend` repository remains responsible for scrapers and manual ingestion.
- The admin Gemini connectivity diagnostic is a separate operational check; it is not a requirement to retain bulk AI parsing routes.
- Parser v3 files are explicitly marked unfinished but intentionally kept in `docs/PROJECT_KNOWLEDGE.md`. Priority 3 must not delete or replace those files.
