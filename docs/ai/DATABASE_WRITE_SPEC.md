# NAVAREA AI Database Access and Write Specification

**Version:** 1.0  
**Current mode:** Read-only analysis and proposal JSON output  
**Production writes by Claude/ChatGPT:** Not permitted

## 1. Current database state

The existing schema already contains the relevant records and audit infrastructure:

- `nav_warnings` — parsed warning master records and original text.
- `nav_warning_geometries` — child spatial geometry records.
- `raw_messages` — raw source-message evidence.
- `parsing_audit_runs` — parsing audit/proposal run metadata.
- `parsing_correction_proposals` — proposed metadata corrections.

The current proposal table includes:

- `id`, `audit_run_id`, `warning_record_id`, `canonical_id`.
- `field_name`, `original_value`, `proposed_value`.
- `raw_evidence`, `explanation`, `confidence`, `validation`.
- `status`, `applied_at`, `applied_by`, `apply_error`, timestamps.

Allowed `field_name` values are constrained by the backend to:

- `categories`
- `triage_tier`
- `data_quality`
- `unplotted_reason`

The backend apply process requires an `updated_at` snapshot in the validation metadata and rechecks the record before applying an approved proposal.

## 2. Why AI writes are disabled

The production audit/proposal tables have RLS enabled and no anon/authenticated read or write policies. The connected SQL tool used during this audit runs as `postgres`. That role is privileged and can bypass RLS.

Therefore:

- Do not let an AI operator use the current `postgres` connection for writes.
- Do not give an AI operator a Supabase service-role key.
- Do not rely on prompt text as a substitute for database permissions.
- Do not attempt to insert into `parsing_correction_proposals` through the current connector.
- Do not update `nav_warnings` or `nav_warning_geometries` directly.

Until a restricted role exists, the AI output is a JSON report only. It is not a database row and must not be described as saved.

## 3. Current permitted operation

A safe AI batch may:

1. Read records through a genuinely read-only connection or a controlled data export.
2. Compare original text with current parsed metadata.
3. Produce structured proposal JSON for the four allowlisted fields.
4. Record the source record's `updated_at` snapshot and exact evidence.
5. Report `no_change`, `needs_human_review` and skipped records.

It may not issue SQL mutations or change any production record.

## 4. Future write gate — design only, not approved or deployed

If direct proposal persistence is later approved, the preferred design is a dedicated database identity with no broad table privileges and one narrowly scoped operation.

Required properties:

- Dedicated least-privilege role; never `postgres` or `service_role` for the model.
- Read access only to the minimum warning/source fields required for analysis.
- A narrowly scoped, validated proposal-submission function or insert-only permission for `parsing_correction_proposals`.
- The function must enforce the four-field allowlist, JSON type/value constraints, exact source evidence, confidence range, warning identity and `updated_at` snapshot.
- The function must always create proposals with `status = pending`; callers cannot set `approved`, `applied` or `failed`.
- No permission to update/delete proposals, apply corrections, alter schema, change RLS or write warning/geometry tables.
- Human approval remains separate.
- The existing protected `apply_approved` workflow remains the only correction-application path.

This design requires a production database role/function/privilege change. It is not included in this phase and must not be applied without explicit user approval.

## 5. Existing approval/apply path

The separate backend repository already provides:

1. `audit_only` for read-only inspection.
2. `propose_corrections` for proposal generation through its existing backend process.
3. Human review/approval of pending proposals.
4. `apply_approved` with explicit confirmation and the protected `production-corrections` environment.
5. Revalidation, optimistic concurrency and an atomic `admin_save_nav_warning` update/audit operation.

Do not bypass this workflow. Do not alter the existing pending/approved/applied proposal rows as part of AI analysis.

## 6. Batch idempotency metadata

Every AI report should carry:

- `batch_id` generated for the report (not inserted into Supabase).
- `prompt_version`.
- `model_name`.
- `started_at` and `completed_at` timestamps.
- Per-warning `warning_record_id`, `canonical_id`, `source_id`, `updated_at` snapshot.
- SHA-256 of the exact `raw_text` where it can be computed reliably.
- Outcome and reason for every warning.

If the source hash cannot be computed, mark it unavailable. Never invent a hash. Reprocess only when the source hash or record `updated_at` changes, or when a human explicitly requests a re-review.


For batch selection, retry and resume rules, see [SUPABASE_BATCH_OPERATIONS.md](SUPABASE_BATCH_OPERATIONS.md). For the approval-gated least-privilege design, see [WRITE_GATE_DESIGN.md](WRITE_GATE_DESIGN.md).

The exact value constraints, evidence/snapshot checks and application gate are detailed in [VALIDATION_MATRIX.md](VALIDATION_MATRIX.md). The human approval and protected apply sequence is in [HUMAN_APPROVAL_WORKFLOW.md](HUMAN_APPROVAL_WORKFLOW.md).
