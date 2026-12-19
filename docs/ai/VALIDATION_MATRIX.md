# NAVAREA AI Proposal Validation Matrix

**Version:** 1.0  
**Authority:** Existing backend validation script, database constraints and protected apply workflow  
**AI write authority:** None

## 1. Validation stages

Every external AI proposal must pass all applicable stages before a human can approve it.

| Stage | Check | Pass condition | Failure action |
|---|---|---|---|
| Identity | Warning record ID and canonical ID | Both resolve to the same current warning | Reject and investigate identity |
| Provenance | Source ID, NAVAREA and raw text | Source metadata and original text are present and consistent | `insufficient_source` |
| Field allowlist | `field_name` | One of categories, triage_tier, data_quality, unplotted_reason | Reject |
| Evidence | `raw_evidence` | Non-empty exact substring of the same warning's raw text | Reject or human review |
| Snapshot | `validation.record_updated_at` | Exactly matches current `nav_warnings.updated_at` | Mark stale; re-audit |
| Original value | `original_value` | Exactly matches current database value | Mark stale; re-audit |
| Confidence | `confidence` | Numeric value from 0 to 1 | Reject |
| Categories | `categories` | Array of non-empty strings; each token matches the canonical taxonomy/compatibility mapping | Human review or reject |
| Triage | `triage_tier` | A, B or C | Reject |
| Data quality | `data_quality` | EXPLICIT, INFERRED, AMBIGUOUS or INVALID | Reject |
| Unplotted reason | `unplotted_reason` | One of the existing allowed values; do not invent vocabulary | Reject |
| Geometry | Geometry/coordinate change | No geometry write is proposed | Reject proposal; route to human/backend validation |
| Lifecycle | Status, validity, cancellation or supersession | No lifecycle write is proposed | Reject proposal; use backend lifecycle workflow |

## 2. Exact backend field validation

The current backend `validate_proposed_field_value` enforces:

- `triage_tier`: `A`, `B`, `C`.
- `data_quality`: `EXPLICIT`, `INFERRED`, `AMBIGUOUS`, `INVALID`.
- `unplotted_reason`: `no_coordinates`, `parse_failure`, `meta_list`, `text_unavailable`, `empty_stub`, `cancellation_only`, `truncated_clause`, `missing_hemisphere`, `duplicate_of`, `validation_failed`, `no_valid_geometry`; the validator also permits null/empty values, but AI proposals should not use empty values.
- `categories`: backend validator currently checks that the value is a list; it does not fully validate every token against the 16-category taxonomy. Human review must verify non-empty content, canonical keys and compatibility aliases.

The proposal table constrains `confidence` to 0–1 and `status` to `pending`, `approved`, `rejected`, `applied`, `stale` or `failed`.

The AI kit intentionally requires a non-empty evidence substring for every proposal, even though the backend validator only checks evidence when a value is supplied. This is a stricter operator requirement.

## 3. Snapshot and idempotency checks

Before approval:

1. Re-read the warning by `warning_record_id`.
2. Confirm the current `canonical_id` and source identity.
3. Confirm `original_value` equals the current field value.
4. Confirm `validation.record_updated_at` equals current `updated_at`.
5. If supplied, recompute the raw-text SHA-256 and compare it with the recorded source hash.
6. Confirm the evidence substring still exists in the current raw text.
7. Check for an existing pending/approved/applied proposal for the same warning, field and source revision.

Any mismatch makes the proposal stale or duplicate. Re-audit; do not force-apply it.

## 4. Geometry and coordinate gate

Geometry is not in the current proposal allowlist.

- Missing E/W or N/S hemisphere: do not infer; report `needs_human_review`. A metadata proposal may clarify `unplotted_reason = missing_hemisphere` when directly supported.
- Invalid coordinate range/order: no geometry proposal.
- Polygon not explicitly described as a boundary: do not create a polygon.
- Open/self-intersecting polygon ring: reject and request source/manual review.
- Route/trackline: do not convert to an area.
- Circle, corridor or sweep parameters not explicitly stated: do not infer.
- Existing geometry absent on a cancelled/expired historical warning: not automatically a defect.

Use the existing backend parser, geometry classifier and PostGIS validation as the authority.

## 5. Lifecycle gate

AI proposals cannot modify:

- `status`
- `valid_from` / `valid_to`
- cancellation/supersession references
- `canonical_id`
- source identity or raw text

A model may flag a suspected cancellation or replacement relationship, but the backend's lifecycle processing and human verification remain authoritative.

## 6. Mandatory human-review triggers

Always require human review for:

- Missing or ambiguous coordinate hemisphere.
- Conflicting source text or duplicate identifiers.
- Geometry topology, area boundary, circle, corridor or sector ambiguity.
- Any change that could alter navigational interpretation.
- Category proposals not clearly supported by the canonical taxonomy.
- Any stale snapshot, changed raw text or source hash mismatch.
- Any proposal affecting a human-approved value.
- Any model output with unsupported assumptions or missing exact evidence.

## 7. Application gate

Only the existing backend `apply_approved` workflow may apply approved proposals. It:

- Accepts valid proposal UUIDs.
- Requires proposal status `approved`.
- Re-reads the warning and raw text.
- Revalidates the field value and evidence.
- Requires the original `updated_at` snapshot to match.
- Checks the original field value has not diverged.
- Uses the atomic `admin_save_nav_warning` RPC.
- Marks a proposal applied only after the database update and audit row succeed.

The workflow requires `confirm_apply=true` and runs in the protected `production-corrections` environment. AI operators cannot approve or apply proposals.
