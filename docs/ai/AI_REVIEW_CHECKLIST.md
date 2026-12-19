# NAVAREA AI Proposal Review Checklist

Use this checklist before anyone considers a model-generated proposal for the existing backend approval workflow.

## Source and identity

- [ ] Warning record ID and canonical ID match the selected record.
- [ ] Source ID and NAVAREA region match the original source.
- [ ] Original `raw_text` is preserved and has not been modified.
- [ ] Proposal references the correct `updated_at` snapshot.
- [ ] Evidence is an exact, contiguous substring of the same warning's raw text.
- [ ] Source hash is computed from the exact raw text, or explicitly marked unavailable.

## Field allowlist

- [ ] Proposed field is one of `categories`, `triage_tier`, `data_quality`, `unplotted_reason`.
- [ ] No proposal attempts to modify identity, source, title, raw text, dates, validity, status or lifecycle fields.
- [ ] No proposal contains geometry or geometry metadata.
- [ ] Original value exactly matches the current database value.
- [ ] Proposed value conforms to the current backend validator and taxonomy.

## Coordinate and geometry safety

- [ ] No hemisphere was inferred.
- [ ] No coordinate was invented, rounded or assigned from geographic context.
- [ ] Geometry assessment is separate from proposal data.
- [ ] Ambiguous polygons, routes, circles, corridors, sectors and multiple zones are flagged for review.
- [ ] Cancelled/expired warnings were not reactivated or given new geometry.

## Proposal quality

- [ ] Explanation states why the exact source evidence supports the proposed value.
- [ ] Confidence is calibrated; high confidence is not used to hide ambiguity.
- [ ] No evidence from another warning or external assumptions are used.
- [ ] Uncertain cases are marked `needs_human_review` or `insufficient_source`.
- [ ] A `no_change` result is accepted when the existing value is already correct.

## Database and approval controls

- [ ] AI operator used a genuinely read-only connection or an approved export.
- [ ] No SQL mutation was attempted.
- [ ] No proposal was inserted, approved or applied by the AI operator.
- [ ] A human reviewer independently checks the source evidence.
- [ ] Any eventual proposal is inserted only through a separately approved least-privilege path.
- [ ] The existing protected `apply_approved` workflow is used for applying approved changes.
- [ ] Pending, approved and applied proposal rows not in scope were left unchanged.


## Backend validator-specific checks

- [ ] `unplotted_reason` is one of the existing allowed values: `no_coordinates`, `parse_failure`, `meta_list`, `text_unavailable`, `empty_stub`, `cancellation_only`, `truncated_clause`, `missing_hemisphere`, `duplicate_of`, `validation_failed`, `no_valid_geometry`.
- [ ] AI proposal uses a meaningful non-empty `unplotted_reason`; do not use null/empty even though the database validator permits them.
- [ ] `categories` is a non-empty list of valid canonical keys/compatibility aliases. The current backend validator checks only list type, so a human must verify every token.
- [ ] Confidence is between 0 and 1.
- [ ] Proposal status is pending until a human explicitly approves it.
- [ ] Current `updated_at` and original field value still match the proposal snapshot.
