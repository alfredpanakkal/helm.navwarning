# NAVAREA AI Proposal Write Gate — Design Only

**Status:** Not implemented; production security approval required  
**Purpose:** Future least-privilege path for Claude/ChatGPT to persist correction proposals

## 1. Current state

The live database has:

- RLS enabled on `parsing_audit_runs` and `parsing_correction_proposals`.
- No anon/authenticated SELECT or INSERT policies for those tables.
- Service-role INSERT privilege for the backend workflow.
- The current ChatGPT SQL connector executes as `postgres`.

The current connector is privileged. It must not be used for model-driven production writes. The current AI Processing Kit is read-only and returns proposal JSON only.

## 2. Desired security model

A future implementation should separate these identities:

| Identity | Intended permission |
|---|---|
| Public application | Existing public read access only |
| Authenticated admin | Existing explicitly approved admin actions; no broad proposal-table mutation |
| Backend service role | Existing backend ingestion and protected apply workflow only |
| `postgres` / table owner | Human-controlled database administration; never used by AI |
| Future `navarea_ai_reader` | SELECT on only the minimum warning/source fields required for analysis |
| Future `navarea_ai_proposer` | EXECUTE on one validated proposal-submission operation only; no direct table writes |

The model must not receive the service-role key, postgres password or broad database credentials.

## 3. Preferred submission interface

If approved, expose one narrowly scoped database function, conceptually:

`submit_navarea_ai_proposals(batch_json)`

The function would:

1. Authenticate the dedicated AI proposer identity.
2. Enforce a small maximum batch size.
3. Validate the batch and per-record IDs.
4. Re-read the current warning row and `updated_at`.
5. Verify the source hash and exact evidence against the current raw text.
6. Enforce the existing four-field allowlist.
7. Validate proposed values using the same rules as the backend audit script.
8. Create a partial proposal audit-run record with the batch metadata.
9. Insert proposal rows with `status = pending` only.
10. Return inserted/skipped/rejected counts and stable IDs.

The function must not update `nav_warnings`, `nav_warning_geometries`, `raw_messages`, source registries, lifecycle fields or proposal approval status.

## 4. Database hardening requirements

Any eventual implementation must:

- Use a dedicated database role with no table ownership or superuser privileges.
- Grant only the minimum SELECT access required for analysis.
- Grant EXECUTE only on the proposal-submission function.
- Revoke direct INSERT/UPDATE/DELETE/TRUNCATE/DDL access to application tables.
- Pin a safe `search_path` inside any `SECURITY DEFINER` function.
- Validate every input inside the function; never trust model-generated SQL or claims.
- Enforce `status = pending` server-side.
- Reject unsupported `field_name` values.
- Reject stale `updated_at` snapshots and non-matching evidence.
- Prevent duplicate proposals for the same warning, field and source revision.
- Keep the existing human approval and protected apply workflow separate.
- Add database tests for privilege boundaries, invalid values, stale records, duplicate batches and cross-warning evidence.

A prompt or application-side check is not a substitute for these database permissions.

## 5. Approval and operational requirements

This design requires a production database migration/role/grant/function change and a separately configured connector identity. It may require a new database credential, which must be created and stored by the user in the appropriate secret manager.

Do not create the role, apply the migration, change RLS/grants or configure a production connector as part of the current Priority 3 implementation without explicit approval.

## 6. What happens until approval

- Claude/ChatGPT read approved exports or use a genuinely read-only connection.
- The model returns structured proposal JSON.
- A human reviews the proposal report.
- Existing backend Gemini `propose_corrections` remains the only current automated proposal writer.
- Approved proposals continue through the existing `apply_approved` workflow.

No new AI API key, inference server, Worker endpoint or frontend is needed for this future write gate. The required change is least-privilege Supabase access.
