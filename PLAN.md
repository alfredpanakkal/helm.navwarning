# Priority 3 — NAVAREA AI Processing Architecture

**Status:** In progress — P3.1–P3.5 complete; P3.6 reviewed partial; P3.7 safe persistence hardening in progress  
**Repository:** `alfredpanakkal/helm.navwarning`  
**Working branch:** `build/integration`  
**Protected branch:** `main` — do not modify as part of this phase  
**Plan revision:** 2026-12-19

## 1. Objective

Simplify the NAVAREA warning-processing architecture and establish a safe, repeatable way for either Claude or ChatGPT to perform AI-assisted batch analysis through their existing direct Supabase connections.

The AI tools are external administrative operators. Helm.Warning does not need to host an AI model, call an AI API, provide an AI integration endpoint, or run inference when a user opens a warning.

The application continues to retrieve already-processed warning data from Supabase.

The first task is an audit and specification exercise. Do not begin by restoring the three missing legacy Worker routes or building a new admin interface.

## 2. Confirmed architectural direction

- Keep the existing automated warning ingestion pipeline.
- Keep the existing manual warning paste/ingestion workflow.
- Keep the existing backend parser precedence and its fail-closed validation unchanged during this phase. The current backend is Gemini-first for configured regions, with the deterministic rule parser as fallback; NAVAREA II is explicitly rule-first. The public map and warning detail views do not invoke AI.
- Keep existing geometry validation and human-verification controls.
- Keep the existing parsing-audit workflow, including its `audit_only`, `propose_corrections`, and `apply_approved` modes.
- Allow Claude and ChatGPT to perform optional batch analysis using their existing Supabase connections and the same version-controlled instructions.
- Store AI-generated results as proposals until validation and the required approval process are complete.
- Keep the public application read-only with respect to AI processing: no model invocation when warnings are listed, opened, inspected, or plotted.

No new model provider, inference server, AI API key, AI Worker binding, or application-side AI integration is in scope.

The existing Claude and ChatGPT Supabase connections and their actual permissions must be verified during the audit. Do not assume that a connection grants unrestricted or safe write access.

## 3. Phase execution

### P3.1 — Baseline and repository audit

Inspect the current `build/integration` branch and record its exact commit SHA.

Review:

- `PROGRESS.md` and `REVIEW_FINDINGS.md`.
- Existing ingestion services, scrapers, backend handlers and scheduled workflows.
- Manual paste UI and its API calls.
- Deterministic parsing and current AI fallback behaviour.
- Geometry generation, validation and PostGIS persistence.
- Existing parsing audit script and all three audit modes.
- Supabase tables, views, functions, triggers, constraints and relevant RLS policies.
- Worker route dispatch and legacy Express handlers.
- All code, UI, scripts, workflows and documentation references to the three legacy routes.

Do not expose secrets or retrieve sensitive production credentials. Schema inspection should use existing repository migrations/types and authorised read-only metadata access.

**Deliverable:** baseline record, current data-flow diagram, database/schema inventory and dependency map.

### P3.2 — Decide the fate of the three legacy AI routes and their UI

Audit these endpoints independently:

- `/api/pipeline/parse-markdown`
- `/api/pipeline/bulk-ingest-ai`
- `/api/pipeline/bulk-audit-ai`

For each route, determine:

1. Whether it is used by the current console.
2. Whether any external script, scheduled workflow or operator procedure calls it.
3. What exact capability it provides.
4. Whether the capability is already provided by automated ingestion, manual paste, deterministic parsing, or the existing audit workflow.
5. Whether it writes production data and what protections it has.
6. Whether it is still needed after adopting external AI batch operators connected directly to Supabase.

Assign exactly one decision per route and associated UI: **KEEP**, **REPLACE**, **REMOVE**, or **DEFER**. Record evidence and migration consequences.

Do not restore, register, delete or hide routes/UI during this audit. A missing Worker route is not automatically a requirement to recreate it.

**Deliverable:** route-by-route decision matrix and documented F-003 disposition recommendation.

### P3.3 — Define the shared NAVAREA AI Processing Kit

Create a version-controlled, model-neutral instruction set that both Claude and ChatGPT can follow.

Proposed files:

- `docs/ai/AI_PROCESSING_GUIDE.md` — operator workflow, prerequisites and safety rules.
- `docs/ai/NAVAREA_EXTRACTION_SPEC.md` — warning interpretation and extraction requirements.
- `docs/ai/DATABASE_WRITE_SPEC.md` — permitted reads/writes and exact schema mapping.
- `docs/ai/GEOMETRY_VALIDATION_SPEC.md` — coordinate, area, circle, sector, polygon and spatial rules.
- `docs/ai/BATCH_PROCESSING_PROMPT.md` — copy-ready batch prompt.
- `docs/ai/AI_REVIEW_CHECKLIST.md` — validation, approval and rejection checklist.
- `docs/ai/EXAMPLE_CASES.md` — representative correct, ambiguous and invalid examples.

Generate the schema mapping from the actual current database schema and repository types. Do not invent table names, fields, enum values, category labels or geometry formats.

The specification must include the existing 16-category taxonomy where applicable, original-source preservation, cancellation/supersession relationships, validity dates, provenance, uncertainty handling and strict structured output.

**Deliverable:** complete, reusable AI Processing Kit. It must not require application code or an API key.

### P3.4 — Define safe Supabase batch operations

Establish a repeatable operating procedure for AI tools using their existing Supabase connections.

The procedure must:

- Select only new, changed, explicitly requested or review-flagged warnings.
- Use stable warning IDs and content hashes to avoid duplicate work.
- Process records independently within manageable batches.
- Read the original warning and existing parsed/approved records before proposing changes.
- Preserve original warning text and source metadata.
- Never silently overwrite human-approved data.
- Record model/operator, processing timestamp, prompt/spec version, source hash and outcome where the actual schema supports it.
- Handle cancellation, supersession and changed-source revisions explicitly.
- Resume interrupted batches without duplicating or losing work.
- Report records skipped, proposed, rejected, failed and requiring review.

Prefer existing audit/proposal tables and workflows. Add a staging table, RPC or migration only if the audit proves the current schema cannot safely support proposals. Any such database change requires a separately reviewed migration and explicit approval before production application.

**Deliverable:** documented read/write contract, batch lifecycle and recovery procedure.

### P3.5 — Validation and human approval design

Use the existing deterministic validation and human-verification architecture wherever possible.

At minimum, specify checks for:

- Strict schema conformance and allowed category values.
- Latitude/longitude ranges and coordinate order.
- Coordinate precision and ambiguous coordinate notation.
- Polygon closure, ring structure and geometry validity.
- Geometry type and feature-specific requirements.
- Radius, bearing, sector and boundary consistency.
- Date/time parsing, UTC interpretation, validity and cancellation references.
- Contradictions between source text and extracted geometry.
- Unsupported assumptions, missing values and invented coordinates.

AI output is a proposal, not proof of navigational correctness. Uncertain or consequential geometry must remain unapproved until reviewed. Applying approved proposals must use the existing controlled audit mechanism or a separately approved equivalent.

**Deliverable:** acceptance/rejection rules and human-review checklist.

### P3.6 — Historical-warning pilot

Run a controlled pilot using a representative sample of historical warnings, including:

- Simple point warnings.
- Multiple coordinate warnings.
- Polygon and area descriptions.
- Circles, arcs and sectors.
- Ambiguous or incomplete descriptions.
- Cancellation and replacement notices.
- Malformed source text and conflicting information.

Use existing human-verified results as the comparison baseline where available.

Measure coordinate accuracy, geometry accuracy, category accuracy, date/validity accuracy, schema-valid output rate, unsupported inference rate and review rate.

The first pilot must not write to approved production warning or geometry records. Use read-only analysis and a proposal/staging destination only if its safety and permissions have been established.

Compare Claude and ChatGPT using the same prompt, source sample and evaluation criteria where practical.

**Deliverable:** pilot report, error taxonomy and go/no-go recommendation.

### P3.7 — Implement only approved architecture changes

After P3.1–P3.6 are reviewed:

- Remove only route/UI functionality proven redundant and unused.
- Retain any distinct, actively used administrative capability.
- Update console navigation and documentation only where required.
- Add or adjust proposal storage only if justified by the schema audit.
- Integrate with the existing human approval/audit process.
- Reassess F-003 based on the final route decisions.

If a route is retained and exposed through the Cloudflare Worker, it must have appropriate authentication, request validation, request-size controls and production-grade rate limiting. Do not use isolate-local in-memory throttling as a substitute. Do not provision or change Cloudflare production bindings without explicit approval.

No new AI inference endpoint or provider integration should be introduced under this plan.

**Deliverable:** isolated implementation PR(s) against `build/integration`, each with a narrow scope and documented decision record.

### P3.8 — Regression verification and final review

Verify that:

- Automated source ingestion still works.
- Manual paste and parsing still work.
- Deterministic parser behaviour is unchanged unless an approved fix requires otherwise.
- Existing audit modes and human corrections remain intact.
- AI proposals cannot silently overwrite approved data.
- Duplicate and interrupted batch handling is safe, if implemented.
- No AI request occurs when a user views a warning or map.
- Retained admin endpoints remain protected.
- Removed UI/routes have no remaining callers or workflow dependencies.
- TypeScript, Vitest, production build, Worker bundle, route tests, browser tests and security checks pass.

Update `PROGRESS.md` and `REVIEW_FINDINGS.md` with exact commits, tests, decisions and remaining blockers.

**Deliverable:** verification report and merge-ready PR(s). Keep `main` untouched until the user approves final integration.

## 4. Non-negotiable safety rules

- Never delete original warning records or source text.
- Never silently replace human-approved parsed data or geometries.
- Never publish invented or unverified coordinates.
- Never give an AI operator unrestricted production write access when narrower permissions or a controlled proposal path are available.
- Never apply bulk corrections without explicit approval.
- Never weaken or skip existing tests.
- Never use `npm audit fix --force` or force major upgrades as a shortcut.
- Do not change production Supabase schema/RLS, secrets, Cloudflare settings, DNS or warning data without explicit approval.
- Preserve unrelated open PRs and branches.
- Keep the public warning-viewing experience independent of AI inference.

## 5. Explicitly out of scope

- Running Ollama, llama.cpp or another inference server.
- Cloudflare Workers AI or another hosted inference provider.
- Claude API or OpenAI API integration.
- Adding API keys or AI secrets to the application.
- A new AI bulk-ingestion or AI-audit console solely to operate Claude/ChatGPT.
- Rebuilding the existing scraper, manual paste or deterministic parser.
- Automatic approval of all AI-generated results.
- Restoring the three legacy routes merely to achieve Worker route parity.

## 6. Completion criteria

Priority 3 is complete when:

1. The existing ingestion, manual parsing, deterministic parsing and audit architecture is documented accurately.
2. Every legacy AI endpoint and associated UI has an evidence-backed disposition.
3. Claude and ChatGPT can follow one shared, schema-accurate processing specification using their existing Supabase connections, subject to verified permissions.
4. Batch processing is idempotent, traceable and recoverable.
5. AI proposals are validated and pass through controlled human approval before production application.
6. Public warning views perform only data retrieval and never trigger AI inference.
7. Only justified code/database changes are implemented and reviewed.
8. All required CI and regression checks pass.
9. `PROGRESS.md` and `REVIEW_FINDINGS.md` accurately reflect completion and residual risks.
10. `main` remains unchanged until final integration is explicitly approved.

## 7. Execution rule

Start with P3.1 through P3.3 as read-only audit and documentation work. Do not start P3.7 implementation until the route decisions, actual database schema, write permissions and pilot safety design have been reviewed.

The first milestone is the NAVAREA AI Processing Kit and the route/UI decision matrix—not a new AI backend or admin frontend.


## P3.1 audit amendments — 2026-12-19

The read-only audit in `docs/ai/ARCHITECTURE_AUDIT.md` refines the remaining phases:

- P3.2 must include the adjacent manual parser endpoints (`/api/pipeline/parse-manual`, `/api/ai/parse-jhod`, `/api/pipeline/parse-jhod-batch`) and the legacy `/api/supabase/save-warnings` path, not just the three F-003 AI bulk routes.
- P3.3's shared Claude/ChatGPT kit is read-only by default and emits structured, source-grounded proposal JSON. It must not tell an AI operator to mutate production tables.
- P3.4 direct AI database writes are blocked: the connected SQL tool is `postgres`, and the audit/proposal tables have RLS enabled with no anon/authenticated access. A restricted insert-only role or narrowly scoped RPC would require explicit approval for a production security change.
- P3.5 must follow the backend proposal allowlist (`categories`, `triage_tier`, `data_quality`, `unplotted_reason`). AI proposals must not alter geometry, canonical identity, raw text, source identity or lifecycle dates.
- P3.6 is a read-only historical pilot until a restricted proposal-write path is approved. Existing pending proposals must not be altered.
- P3.7 implementation candidates include removing redundant AI/manual parser UI and Express-only routes, keeping deterministic/file import utilities, moving retained import writes to the existing admin-authenticated `/api/supabase/sync` route, and making the atomic upsert RPC fail closed. No production migration or RLS change is included.


- Preserve the intentionally unfinished Parser v3 files and their existing tests; `docs/PROJECT_KNOWLEDGE.md` records an explicit keep decision. Priority 3 removes only confirmed redundant console/API paths and must not delete parser-v3 work.


## P3.2 route and console decisions — 2026-12-19

The formal evidence-backed disposition is in `docs/ai/ROUTE_DECISION_MATRIX.md`.

- **REMOVE:** `/api/pipeline/parse-markdown` AI mode, `/api/pipeline/bulk-ingest-ai`, `/api/pipeline/bulk-audit-ai`, their console AI controls and client wrappers. Retain deterministic Markdown parsing and structured file-import tools.
- **REPLACE:** legacy manual parser endpoints (`/api/pipeline/parse-manual`, `/api/ai/parse-jhod`, `/api/pipeline/parse-jhod-batch`) and `ManualParserView` with a link to the existing backend manual-ingest workflow.
- **REPLACE:** `/api/supabase/save-warnings` and its client usage with the existing admin-authenticated Worker route `/api/supabase/sync`.
- **KEEP:** backend ingestion, manual queue/workflow, existing Gemini-first parser with deterministic fallback, parsing audit and approval/apply pipeline; frontend deterministic Markdown and structured file import; Worker `/api/supabase/sync`; admin Gemini connectivity diagnostic.
- **P3.7 safeguards:** remove direct browser table-write fallback, make the atomic `upsert_nav_warning` RPC fail closed, remove non-atomic geometry fallback and duplicate import persistence. Add regression tests before implementation.
- No direct AI production writes, new model API integration, new admin AI UI, migration or production RLS change is authorised by this plan.


- Do not remove or replace the backend's existing Gemini ingestion parser/API key in this phase. It runs during ingestion, not when a user views a warning. Replacing ingestion-time Gemini with external Claude/ChatGPT batch processing is a separate decision after the read-only pilot and a safe proposal-write path are established.


## P3.3 AI Processing Kit — 2026-12-19

The model-neutral kit is now authored under `docs/ai/`:

- `AI_PROCESSING_GUIDE.md`
- `NAVAREA_EXTRACTION_SPEC.md`
- `DATABASE_WRITE_SPEC.md`
- `GEOMETRY_VALIDATION_SPEC.md`
- `BATCH_PROCESSING_PROMPT.md`
- `AI_REVIEW_CHECKLIST.md`
- `EXAMPLE_CASES.md`

The kit is deliberately **read-only**. It reviews existing records and emits proposal JSON for the existing four-field allowlist. It does not create warning records, write geometries, insert proposals or apply corrections. The current Supabase connector role is `postgres`; prompt instructions alone cannot constrain it. A restricted role/RPC remains a separate, approval-gated production security change.


## P3.4 safe Supabase batch operations — 2026-12-19

- `docs/ai/SUPABASE_BATCH_OPERATIONS.md` defines read-only batch selection, 10-record starting batch size, source-hash/`updated_at` idempotency, resume and failure handling.
- `docs/ai/WRITE_GATE_DESIGN.md` documents a future least-privilege reader/proposer role and narrowly scoped proposal-submission function.
- The current SQL connector runs as `postgres`; no AI production writes are permitted. The write gate is design-only and requires explicit approval before any production role, grant, RLS or function change.


## P3.5 validation and human approval — 2026-12-19

- `docs/ai/VALIDATION_MATRIX.md` records exact backend proposal value constraints, source evidence and optimistic-concurrency checks, geometry/lifecycle rejection rules and mandatory human-review triggers.
- `docs/ai/HUMAN_APPROVAL_WORKFLOW.md` documents the existing `audit_only` → proposal → human approval/rejection → protected `apply_approved` → post-apply audit sequence.
- The external Claude/ChatGPT kit remains report-only. The backend `apply_approved` workflow is the only correction application path and requires `confirm_apply=true` plus the protected `production-corrections` environment.


## P3.6 preliminary historical audit pilot — 2026-12-19

- Retrieved the completed backend `audit_only` artifact from run `49891371003` (2026-12-16).
- The scan completed across 1,445 warnings and reported 8 findings: 7 informational cancelled/historical Tier-A records without geometry and 1 unresolved missing-hemisphere warning. It created zero proposals and applied zero corrections.
- The preliminary dispositions are recorded in `docs/ai/PILOT_REPORT.md`: seven `no_change`; one `needs_human_review`. No proposal is made because the artifact omits raw text and a current record snapshot.
- This is not the full P3.6 model-comparison pilot. Coordinate/geometry/category/date accuracy and Claude-vs-ChatGPT performance cannot be measured without original source text and human-verified references.
- Full pilot is blocked until 10–20 representative warning records can be supplied through a genuinely read-only identity or controlled export. The current SQL connector is `postgres` and must not be used for AI batch processing or writes.
- P3.7 remains gated on review of the P3.6 pilot and an explicit safe-scope decision. The unblinded sample review permits only the non-parser persistence hardening recorded below; the comparative model-accuracy pilot remains open. No production data, schema, RLS, credentials or backend code was changed.


## P3.6 review gate disposition — 2026-12-19

The controlled 19-record source-text sample and the separate 1,445-record audit-only artifact have been reviewed. The detailed record-level assessment, input checksums, limitations and dispositions are in `docs/ai/PILOT_REPORT.md`.

The sample review is explicitly unblinded in this assistant session. It does not provide a Claude-versus-ChatGPT comparison or a defensible model-accuracy score. P3.6 therefore remains **partial** pending a fresh independent blind evaluation with retained raw model outputs and human-verified references.

The review gate is satisfied only for P3.7 changes that are independent of parser/geometry correctness: atomic RPC fail-closed handling, authenticated import persistence through the existing Worker sync endpoint, and single-owner import persistence. No geometry, parser, lifecycle, schema, RLS or production-data changes are approved by this gate.

## P3.7 implementation scope — 2026-12-19

Proceed with isolated implementation PRs against `build/integration` for:

- F-012: treat both a returned Supabase RPC `error` and a thrown RPC exception as failure; never fall back to direct master/geometry table writes.
- F-013: replace the legacy `/api/supabase/save-warnings` call and browser-side table-write fallback with the existing authenticated `/api/supabase/sync` Worker route.
- F-015: make the App commit callback local-state-only so the import component/service owns the one awaited persistence operation.

The next implementation slice must add regression coverage for returned RPC errors, thrown RPC errors, authenticated Worker sync routing and absence of direct-write fallback. F-014 (manual parser UI/Express route removal) remains a separate follow-up slice to avoid coupling it to persistence safety.

Do not alter warning parsing output, geometry semantics, Parser v3 files, production Supabase configuration/data or Cloudflare production bindings. Keep unrelated PRs and branches intact.


## P3.7 manual workflow route cleanup — PR #273 (2026-12-19)

A second isolated implementation slice is prepared on `refactor/p3-7-manual-workflow-link`, stacked on PR #272:

- Replaces the duplicate manual parser console with a link to the existing backend manual-ingest workflow.
- Removes the manual parser App handler and obsolete client wrappers for the manual and JHOD endpoints.
- Removes the Express-only manual/JHOD parser routes.
- Removes the legacy Express `/api/supabase/save-warnings` route after its only frontend caller was migrated to authenticated Worker sync in PR #272.
- Adds a regression policy test for the route/client removal and the backend workflow link.

The backend workflow and backend parser are retained. No backend repository, production data, schema, RLS, Cloudflare settings or secrets are changed.

F-003 remains open: remove the three legacy AI bulk routes and their AI-only CSV/Markdown UI while retaining deterministic Markdown and structured file-import functionality. Do not remove the existing backend ingestion parser or Gemini diagnostic.


## P3.7 AI bulk route/UI removal — PR #274 prepared (2026-12-19)

The `refactor/p3-7-remove-ai-bulk-routes` branch is stacked on PR #273 and implements the P3.2 REMOVE decisions:

- Removes the Express-only `/api/pipeline/parse-markdown`, `/api/pipeline/bulk-ingest-ai` and `/api/pipeline/bulk-audit-ai` routes.
- Removes their client API wrappers and AI-only request/response types.
- Removes the default AI bulk ingestion tab, Gemini batch audit controls, rejected-item triage/override UI and Markdown AI engine/model selector.
- Keeps deterministic `parseMarkdownToWarnings`, Markdown sample data, CSV/TSV/Excel, GPX, ZIP/S-124 and FreeOpenAPI import paths.
- Keeps the separate Gemini diagnostic endpoint and backend automated ingestion/audit workflows.
- Adds a regression test enforcing the route/UI removal and deterministic Markdown retention.

No Cloudflare routes/bindings, backend services, Supabase data/schema/RLS, credentials or production configuration are changed. CI must pass before this slice is considered complete.
