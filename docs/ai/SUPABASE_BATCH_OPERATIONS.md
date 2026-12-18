# NAVAREA Supabase Batch Operations

**Version:** 1.0  
**Current operating mode:** Read-only analysis and proposal reports  
**Production write mode:** Disabled pending explicit least-privilege approval

## 1. Purpose

Define how Claude or ChatGPT can review existing NAVAREA warnings in batches without introducing an application AI endpoint, model API key, inference server or new admin console.

The AI model is an external operator. Supabase remains the source of truth. The public Helm.Warning application only reads stored, validated warning data.

This process is for second-pass review of existing records. It is not the ingestion path for new bulletins.

## 2. Existing backend operations

The separate `Helm.Warning.Backend` repository already owns:

- Scheduled source collection and region-aware parsing.
- Manual raw-text ingestion through `.github/workflows/manual-ingest.yml` and the existing queue.
- Master/geometry synchronization through the existing atomic database contract.
- Scheduled `audit_only` checks.
- Existing Gemini-backed `propose_corrections` mode.
- Human approval and protected `apply_approved` workflow.

Do not duplicate these jobs in the frontend repository. Do not trigger a new AI call when a user opens a warning.

The existing backend parser is Gemini-first for configured regions, with deterministic fallback; NAVAREA II is rule-first. This remains unchanged in Priority 3. Removing or replacing the existing ingestion-time Gemini call is a separate decision.

## 3. Database access preflight

Before every external AI batch:

1. Check the active SQL role with `SELECT current_user;`.
2. Check that the identity is genuinely read-only.
3. Confirm it cannot insert/update/delete audit/proposal records or modify warning/geometry tables.
4. If the role is `postgres`, `service_role`, table owner or another broad administrative role, stop. Do not use that connection for AI processing.
5. Use a restricted read-only connection or a controlled export.

The ChatGPT Supabase SQL connection inspected for this project currently executes as `postgres`. This is not a least-privilege AI identity. A prompt cannot restrict the permissions of that role.

## 4. Batch selection

Select warnings only when they are:

- Explicitly identified by an existing audit report.
- New or changed since the last reviewed source snapshot.
- Flagged by a human for review.
- Part of a specific historical sample requested for evaluation.

Do not run an unconditional full-table AI scan on every session.

For each selected warning, read:

- `nav_warnings.id`, `canonical_id`, `source_id`, `navarea`, `warning_id`.
- `raw_text`, `categories`, `triage_tier`, `data_quality`, `unplotted_reason`.
- `status`, validity fields and `updated_at` for context only.
- Related `raw_messages` evidence where available.
- Related `nav_warning_geometries` rows for read-only comparison.

Never use a different warning's source text as evidence.

## 5. Batch size and execution

- Start with 10 warnings per batch.
- Maximum 20 warnings per batch unless the operator has checked model context and output limits.
- Process each warning independently.
- Do not assume warnings in the same batch share a source, event or cancellation relationship.
- Do not use parallel model calls unless each result is independently traceable and the connector supports safe read-only access.
- Stop and report an error if source records cannot be read consistently.

## 6. Idempotency and resume

The current AI kit is report-only, so batch state is kept in the generated report rather than written to Supabase.

Record per warning:

- Stable database record ID and canonical ID.
- Source ID and NAVAREA.
- `updated_at` snapshot.
- SHA-256 of exact `raw_text`, if reliably computable.
- Prompt version and model name.
- Outcome and reason.

On resume:

- Same `updated_at` and source hash: reuse the previous result unless a human requests a re-review.
- Changed `updated_at` or source hash: re-read and reprocess.
- Missing hash: mark unavailable; do not invent one.
- Interrupted batch: continue only records without a completed result.
- Model/connector failure: record a failed item in the report; do not create a database status row.

## 7. Allowed result types

The model may output:

- `no_change`
- `proposal`
- `needs_human_review`
- `insufficient_source`

Only the existing backend allowlist may appear in a proposal:

- `categories`
- `triage_tier`
- `data_quality`
- `unplotted_reason`

Geometry, source identity, canonical identity, raw text, dates, status and lifecycle fields are not proposal targets.

## 8. Current persistence boundary

The AI operator returns JSON only. It must not:

- Insert a `parsing_audit_runs` row.
- Insert into `parsing_correction_proposals`.
- Update proposal status.
- Update `nav_warnings` or `nav_warning_geometries`.
- Delete, truncate or alter any record.
- Invoke the correction-apply function.
- Change RLS, grants, schema or database roles.

The existing backend proposal/apply workflow remains available. Its `propose_corrections` mode uses the existing Gemini backend path; its `apply_approved` mode only applies explicitly approved proposals after revalidation.

## 9. Failure and recovery rules

| Condition | Required response |
|---|---|
| Supabase role is privileged | Stop; use restricted read-only role/export |
| Raw text missing | `insufficient_source`; no proposal |
| Source text changed during review | Discard result and re-read |
| Updated-at snapshot unavailable | No proposal |
| Exact evidence not found | No proposal |
| Ambiguous coordinate/geometry | `needs_human_review` |
| Model output invalid JSON | Retry once with schema correction; otherwise mark failed |
| Batch partially completed | Resume only unfinished records |
| Existing human-approved value conflicts | Preserve it; escalate |
| Existing pending proposal already covers same field | Do not create a duplicate; report it |

## 10. Future write enablement

A direct write path is not included. See `WRITE_GATE_DESIGN.md`.

A restricted role or narrowly scoped proposal-submission RPC is a production security change. It requires explicit user approval, a reviewed migration and verification that the AI identity cannot write any other table or apply corrections.
