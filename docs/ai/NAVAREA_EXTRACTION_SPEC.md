# NAVAREA Warning Extraction and Review Specification

**Version:** 1.0  
**Source of truth:** Current `Helm.Warning.Backend` parser, taxonomy and Supabase schema  
**AI write authority:** None

## 1. Record identity and provenance

Treat these fields as identifiers or source provenance, not model-generated values:

- `nav_warnings.id` — database record UUID.
- `canonical_id` — stable warning identity used by the application.
- `source_id` — source registry identity.
- `navarea` — source NAVAREA region.
- `warning_id` — source warning number/identifier.
- `raw_text` — original warning text.
- `updated_at` — concurrency snapshot.

Never create or rewrite these fields. If they disagree, report the conflict for human review.

The original source text is immutable. Parsed fields must remain traceable to the original source.

## 2. Canonical 16-category taxonomy

Use the existing canonical category keys from the backend classifier. Do not invent new categories or use display labels as stored values.

| Canonical key | Existing legacy compatibility alias |
|---|---|
| `service_status` | `electronic` |
| `uxo` | `military` |
| `sar` | `general` |
| `mil_fire` | `military` |
| `security` | `general` |
| `weather` | `general` |
| `ice` | `general` |
| `drift` | `drifting` |
| `wreck` | `subsea` |
| `cable` | `subsea` |
| `survey` | `subsea` |
| `rig` | `offshore` |
| `aton` | `aton` |
| `restricted` | `general` |
| `ops` | `subsea` |
| `general_chart` | `general` |

The backend classifier emits canonical categories first and compatibility aliases after them, without duplicates. When assessing a `categories` proposal, compare against this mapping and the current backend classifier. Do not remove a legacy alias merely because it looks redundant.

## 3. Other proposal fields

The existing proposal validator supports:

- `triage_tier`: `A`, `B` or `C`.
- `data_quality`: `EXPLICIT`, `INFERRED`, `AMBIGUOUS` or `INVALID`.
- `unplotted_reason`: a non-empty explanatory value from the existing backend vocabulary. Preserve established values unless the source supports a more precise reason. Examples observed in production include `no_valid_geometry` and `missing_hemisphere`.

The proposal validator is stricter than this descriptive document. The backend validator and database schema remain authoritative.

## 4. Non-proposable fields

Do not propose writes to:

- `id`, `canonical_id`, `source_id`, `navarea`, `warning_id`.
- `raw_text`, `title`, `area_text`, `source_url`.
- `issue_date`, `valid_from`, `valid_to`, `status`.
- Any column in `nav_warning_geometries`.
- Raw-message content or checksums.
- Human approval, audit-run status or proposal status.

The model may report a suspected problem in one of these fields, but it must return `needs_human_review` rather than a write proposal.

## 5. Coordinate interpretation

- A coordinate is grounded only when its numeric components and required hemisphere/direction are present in the source.
- Latitude must be within -90 to +90 degrees; longitude within -180 to +180 degrees.
- The existing backend parser uses GeoJSON coordinate pairs in `[longitude, latitude]` order. Do not confuse this with the human-readable NAVTEX/NAVAREA notation that usually states latitude before longitude.
- A missing hemisphere is unresolved. Do not infer it from a named island, coast, port, chart reference, region or nearby coordinate.
- Preserve precision present in the source. Do not add precision that was not supplied.
- If a coordinate is ambiguous, contradictory or malformed, do not propose a replacement coordinate.

## 6. Lifecycle and cross-reference interpretation

Cancellation, replacement, expiry and supersession are operational state transitions. The backend handles those relationships. The model may identify a possible reference or contradiction, but must not change `status`, `valid_from`, `valid_to` or canonical identity.

A historical cancelled/expired warning with no geometry is not automatically a missing-geometry defect. Do not resurrect it or generate a geometry.

## 7. Allowed review result

A valid result is either:

- `no_change` with an evidence-based explanation; or
- a proposal for one of the four allowlisted fields, with exact `raw_evidence`, original value snapshot, proposed value, explanation, confidence and record `updated_at`.

Anything involving geometry, identity, lifecycle, source conflict or uncertain coordinate interpretation is a review finding only, not a database proposal.
