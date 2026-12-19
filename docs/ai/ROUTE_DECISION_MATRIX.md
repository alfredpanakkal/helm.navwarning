# Priority 3 — Legacy route and console decision matrix

**Decision date:** 2026-12-19  
**Target repository:** `alfredpanakkal/helm.navwarning`  
**Backend dependency inspected read-only:** `alfredpanakkal/Helm.Warning.Backend`

This matrix formalises P3.2 using the actual Worker dispatch, Express handlers, console callers, Supabase write contract and existing backend workflows. No source code or production data is changed by this decision record.

## 1. Route decisions

| Route / capability | Current caller and implementation | Production Worker status | Decision | P3.7 action |
|---|---|---|---|---|
| `POST /api/pipeline/parse-markdown` | Markdown import tab's optional Gemini mode. Returns candidate warnings; local deterministic Markdown parser already exists. | Not registered; Express-only. | **REMOVE** AI route/mode | Remove route and client wrapper/model selector; retain `parseMarkdownToWarnings` deterministic parser. |
| `POST /api/pipeline/bulk-ingest-ai` | Default `ai_bulk` tab in `CsvUploaderView`. Returns candidate objects; does not persist or create ingestion/audit records. It generates synthetic IDs and fallback source/date metadata. | Not registered; Express-only. | **REMOVE** | Remove route, wrapper, state, tab and AI bulk-import panel. |
| `POST /api/pipeline/bulk-audit-ai` | Bulk audit action in `CsvUploaderView`. Annotates request-supplied warnings and returns transient results; does not create `parsing_audit_runs` or `parsing_correction_proposals` rows. | Not registered; Express-only. | **REMOVE** | Remove route, wrapper, button and transient AI triage UI. Use the backend audit workflow for durable audit/proposals. |
| `POST /api/pipeline/parse-manual` | `ManualParserView` through `App.handleParseManual`; Gemini/hybrid/regex modes. | Not registered; Express-only. | **REPLACE** | Replace the duplicate parser console with a link/instructions for the backend manual-ingest workflow. |
| `POST /api/ai/parse-jhod` | JHOD-specific branch of `ManualParserView`. | Not registered; Express-only. | **REPLACE** | Remove UI/API wrapper/handler; use the backend's NAVAREA XI region-aware manual parser. Preserve parser utilities that have independent callers/tests. |
| `POST /api/pipeline/parse-jhod-batch` | JHOD multi-warning paste in `ManualParserView`. | Not registered; Express-only. | **REPLACE** | Remove UI/API wrapper/handler; direct raw bulletin paste through the backend workflow. |
| `POST /api/supabase/save-warnings` | `saveImportedWarningsToSupabase`; old Express-only save path with legacy schema assumptions. | Not registered. | **REPLACE** | Move callers to the existing `POST /api/supabase/sync` route; then remove this legacy Express handler. |
| `POST /api/supabase/sync` | Admin-authenticated synchronization handler; calls `syncWarningsToSupabase`. | Registered in Worker. | **KEEP** | Make its shared RPC path fail closed; use it for retained file-import writes. |
| `POST /api/admin/test-gemini` | Admin connectivity diagnostic in the System view. | Registered in Worker. | **KEEP** | No change. It is an operational diagnostic, not an AI parsing workflow. |

## 2. Console component decisions

| Component / capability | Decision | Rationale and scope |
|---|---|---|
| `CsvUploaderView` AI bulk tab | **REMOVE** | It is the default tab but calls routes absent from the production Worker. It produces non-persistent, synthetic candidate records. |
| `CsvUploaderView` AI batch-audit action | **REMOVE** | Its output is transient and duplicates the backend audit/proposal workflow. |
| Markdown AI engine selector | **REMOVE** | The deterministic Markdown parser already runs locally. No model call is needed for this format conversion. |
| Deterministic Markdown parser | **KEEP** | Local parsing utility; no AI dependency. |
| CSV / TSV / GPX / S-124 and structured file import | **KEEP** | Separate import utility; retain only after moving persistence through the protected atomic sync route. |
| `ManualParserView` | **REPLACE** | A small information/link view to the backend manual-ingest workflow; no in-console AI model selector or duplicate parser. |
| `IngestionProcedureModal` | **KEEP, preview-only** | It is a local procedure simulator, not the source-ingestion backend. Its callback must not implicitly persist sample/simulated warnings. |
| `WarningDetailModal` audit trail | **KEEP** | Read-only audit history is distinct from bulk AI processing. |
| Admin Gemini connectivity diagnostic | **KEEP** | It verifies the configured diagnostic binding; it must not be repurposed as a parsing endpoint. |

## 3. Existing backend capabilities to keep

The separate `Helm.Warning.Backend` repository already owns:

- Scheduled source collection and region-specific parsing.
- Manual paste through `.github/workflows/manual-ingest.yml` (`workflow_dispatch`) and the existing manual queue.
- Supabase synchronization through the backend's controlled write path.
- Scheduled read-only parsing audit (`audit_only`).
- Explicit `propose_corrections` and `apply_approved` workflows, with proposal validation, human approval and the protected `production-corrections` environment.

These workflows are not moved into the frontend repository. The backend repository is not modified by P3.2.

## 4. AI operator boundary

Claude and ChatGPT may use their existing Supabase connections for read-only analysis and return structured, source-grounded proposal JSON.

They must not issue production `INSERT`, `UPDATE`, `DELETE`, DDL or RLS changes using the current `postgres` connection. The live audit/proposal tables have RLS enabled and no authenticated policies; the connected SQL role is privileged. A dedicated insert-only role or narrowly scoped RPC is a separate production security change and remains blocked pending explicit approval.

The existing correction allowlist remains authoritative:

- `categories`
- `triage_tier`
- `data_quality`
- `unplotted_reason`

AI operators must not propose direct writes to geometry, canonical identity, source identity, raw text, lifecycle status or validity dates. Geometry uncertainty is reported for human review; it is never inferred from place names or chart references.

## 5. Required implementation order

1. Remove AI-only route handlers and console controls.
2. Replace the manual parser view with the backend workflow link.
3. Retain deterministic Markdown and structured file-import tools.
4. Route retained import writes through `/api/supabase/sync` with admin headers.
5. Remove browser-side direct-table fallback and the obsolete `save-warnings` route.
6. Make `upsert_nav_warning` RPC errors fail closed; remove non-atomic fallback writes.
7. Remove duplicate persistence in `App.handleCommitWarnings`.
8. Add regression tests before implementation for the atomic-write failure path, import request routing, no-browser-write fallback and single-save behavior.

No new dependency, AI inference endpoint, model API key, database migration or production RLS change is required for these code changes.


## 6. Parser precedence clarification

The backend parser is not deterministic-first: `shared/gemini_navarea_parser.py` is Gemini-first for configured regions, with strict schema/grounding validation and deterministic rule-parser fallback; NAVAREA II is rule-first. This happens during ingestion. The public map and warning detail views do not invoke AI.

Priority 3 removes the duplicate frontend AI tools but does not remove or replace the backend's existing Gemini ingestion parser/API key. Replacing ingestion-time Gemini with Claude/ChatGPT batch operations is out of scope until the read-only pilot and a restricted proposal-write path have been validated and separately approved.


## 7. P3.7 implementation status — 2026-12-19

### Manual workflow and legacy route cleanup (stacked PR #273)

The implementation branch `refactor/p3-7-manual-workflow-link` is stacked on PR #272 and makes the following changes:

- Replaces the duplicate `ManualParserView` with a minimal `ManualIngestWorkflowView` linking to the verified backend workflow `Helm.Warning.Backend/actions/workflows/manual-ingest.yml`.
- Renames the console navigation entry from “Manual Parser” to “Manual Ingest”.
- Removes the App-level manual parsing fallback and the client wrappers for `parseManualWarning`, `parseJhodWarning` and `parseJhodBatch`.
- Removes the Express-only `/api/pipeline/parse-manual`, `/api/ai/parse-jhod` and `/api/pipeline/parse-jhod-batch` handlers.
- Removes the obsolete Express-only `/api/supabase/save-warnings` handler after PR #272 moved the only application caller to the authenticated Worker `/api/supabase/sync` route.
- Adds a source-policy regression test proving the old route handlers/client wrappers stay removed and the backend workflow link remains present.

The backend manual-ingest workflow itself is unchanged. It supports manual `workflow_dispatch` with optional NAVAREA and `raw_text`, and its scheduled run drains the existing paste queue. The backend repository is not modified.

PR #273 remains a separate implementation slice. The three AI bulk routes and their CSV/Markdown UI controls are still pending the F-003 follow-up; deterministic Markdown and structured file-import utilities remain in scope to keep.


### AI bulk route/UI cleanup (stacked PR #274)

- Removed `POST /api/pipeline/parse-markdown`, `POST /api/pipeline/bulk-ingest-ai` and `POST /api/pipeline/bulk-audit-ai` from the Express development server.
- Removed their browser wrappers and AI-only CSV/Markdown controls.
- Deterministic Markdown parsing remains local; structured CSV/TSV/Excel, GPX and ZIP/S-124 imports remain.
- The Gemini diagnostic endpoint and backend audit/ingestion workflows remain.
- Regression policy test: `api/legacyAiBulkRoutesPolicy.test.ts`.
- PR #274 is stacked on #273/#272; CI pending.
