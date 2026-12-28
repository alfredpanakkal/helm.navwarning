# NAVAREA AI Processing Guide

**Version:** 1.0  
**Applies to:** Claude and ChatGPT using their existing Supabase connections or read-only data exports  
**Purpose:** Second-pass analysis of existing NAVAREA warning records  
**Write mode:** Disabled

## 1. What this kit is for

Use this guide to review existing parsed NAVAREA warnings in small, traceable batches and produce structured correction proposals for human review.

It is not a new ingestion service and it is not a replacement for the existing backend parser.

The current `Helm.Warning.Backend` pipeline is Gemini-first for configured regions, with strict validation and deterministic rule-parser fallback; NAVAREA II is rule-first. This processing occurs during ingestion. The public map and detailed warning views retrieve stored Supabase data and do not invoke AI.

New raw bulletins and manual pastes must continue through the existing backend ingestion/manual-ingest workflow. Do not create warning records or geometry directly from this kit.

## 2. Security preflight — mandatory

The current Supabase SQL connector inspected for this project reports `current_user = postgres`. The audit/proposal tables have RLS enabled but no anon/authenticated policies. A prompt is not a security boundary: a connection running as `postgres` can bypass RLS.

Before processing:

1. Verify the database role with `SELECT current_user;`.
2. Verify the connection is read-only: it must not have INSERT, UPDATE, DELETE, TRUNCATE, DDL, GRANT or ownership privileges.
3. If the role is `postgres`, `service_role`, a table owner or another broad administrative role, **stop**. Do not use that connection for AI batch processing. Use a read-only export or wait for a separately approved restricted role.
4. Never request, display, copy or store database passwords, service-role keys or other secrets in the prompt or report.

Until a least-privilege connection is provisioned, use exported records or read-only queries under a genuinely read-only identity. Do not attempt a write as a workaround.

## 3. Scope and permitted output

The model may assess only these existing proposal fields:

- `categories`
- `triage_tier`
- `data_quality`
- `unplotted_reason`

It may return one of four outcomes per warning:

- `no_change` — current values are supported.
- `proposal` — one or more allowlisted metadata corrections are directly supported by source evidence.
- `needs_human_review` — ambiguity, conflict or consequential interpretation exists.
- `insufficient_source` — source text or provenance is missing or incomplete.

The model may describe geometry concerns, but must not propose a geometry write. Geometry, source identity, canonical identity, raw text, dates, validity, lifecycle status and cancellation/supersession relationships are not AI-writable fields.

## 4. Batch procedure

1. Start from an existing audit report or an explicitly selected list of warning record IDs. Do not scan and reprocess the entire database on every run.
2. Process 10 warnings per batch initially; do not exceed 20 without checking the available context and output limits.
3. Read each warning independently. Retrieve its original `raw_text`, source metadata, current parsed values, `updated_at`, and related raw-message evidence where available.
4. Read existing geometry only to understand current state. Do not alter it.
5. Compare each proposed value with the exact warning source, not with another warning or external assumptions.
6. Preserve current values when evidence is incomplete or ambiguous.
7. Record the warning ID, canonical ID, source ID, NAVAREA, `updated_at` snapshot and source hash (if it can be computed reliably).
8. Return the JSON report described in `BATCH_PROCESSING_PROMPT.md`.
9. Stop after producing the report. Do not insert proposals, approve proposals or apply corrections.

## 5. Evidence and uncertainty rules

- `raw_evidence` must be an exact, contiguous substring of the original warning text.
- Never invent coordinates, hemispheres, bearings, distances, dates, source IDs or cancellation links.
- Do not infer E/W or N/S from a place name, chart number, nearby port or general geographic knowledge.
- Do not convert a list of positions into a polygon unless the source explicitly describes a boundary and the geometry is valid.
- Do not turn a cancelled or expired warning into an active warning.
- Do not change an existing human-approved value without an explicit, source-grounded reason.
- If the model cannot explain a proposed value using exact source evidence, return `needs_human_review` or `no_change`.

## 6. Proposal lifecycle

The backend already has `parsing_audit_runs` and `parsing_correction_proposals`, plus a protected `apply_approved` workflow. The proposal table has a narrow field allowlist and the apply script revalidates source evidence and the warning's `updated_at` before using the atomic database function.

This kit produces a proposal report only. It does not write those tables. A future direct-write path requires a restricted database role or narrowly scoped RPC and explicit approval for the production security change.

Never set a proposal to `approved` or `applied`. Human approval and the protected backend workflow remain mandatory.

## 7. Outputs

Each batch must produce:

- A summary with batch scope and prompt version.
- One result per requested warning.
- Zero or more allowlisted proposal objects.
- A list of warnings requiring human review.
- A list of skipped records and the reason.
- Explicit confirmation that no database mutation was attempted.

See `NAVAREA_EXTRACTION_SPEC.md`, `DATABASE_WRITE_SPEC.md`, `GEOMETRY_VALIDATION_SPEC.md` and `AI_REVIEW_CHECKLIST.md` before processing.
