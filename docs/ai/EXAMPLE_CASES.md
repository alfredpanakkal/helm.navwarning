# NAVAREA AI Processing — Example Cases

These examples define expected model behaviour. They are not database instructions and do not authorise writes.

## Case 1 — Missing longitude hemisphere: propose metadata only

**Historical record:** NAVAREA IX 338/23  
**Record ID:** `3380ec15-a025-4c8d-9fe5-6914be3f1fbe`  
**Canonical ID:** `IX/338/23`  
**Current state:** `unplotted_reason = no_valid_geometry`; no geometry row.

Source excerpt:

> IN POSITION 26-47.92N 053-12.83

The longitude has no E/W hemisphere. Nearby text references Lavan Island and Persian Gulf chart numbers, but these contextual clues are not authoritative coordinate evidence.

**Expected outcome:** `proposal` for the explanatory metadata field only, or `needs_human_review` if the operator cannot verify the full source.

Example proposal payload:

```json
{
  "field_name": "unplotted_reason",
  "original_value": "no_valid_geometry",
  "proposed_value": "missing_hemisphere",
  "raw_evidence": "053-12.83",
  "explanation": "The longitude token has no E/W hemisphere. Do not infer a hemisphere from the named island, chart references or regional context; the warning must remain unplotted pending authoritative source clarification.",
  "confidence": 0.96,
  "validation": {
    "grounded": true,
    "record_updated_at": "2026-10-23T04:33:12.481+00:00",
    "model_name": "example only",
    "prompt_version": "1.0"
  }
}
```

This is a report-only proposal. It was not inserted into Supabase. No coordinate or geometry is proposed.

## Case 2 — Historical cancelled/expired Tier A warning with no geometry

The latest audit-only report contained seven historical Tier A records with no geometry. They were informational historical cases, not evidence that a geometry should be reconstructed.

**Expected outcome:** `no_change`. Do not reactivate the warning, invent geometry or treat historical absence as a current parsing defect.

## Case 3 — Category mapping

When the source clearly describes a cable-related operation, use the canonical `cable` category and the existing compatibility alias `subsea` as emitted by the backend classifier. Do not create a new category such as `underwater_cable`.

When the text does not support a specific category, preserve the current value or return `needs_human_review`.

## Case 4 — Route versus area

A list of positions described as a trackline or route must not be converted into a polygon. The existing geometry classifier treats route/trackline language as a line archetype.

**Expected outcome:** geometry assessment only. No geometry proposal is permitted.

## Case 5 — Ambiguous boundary

A warning with several coordinates but no explicit boundary wording must not be closed into a polygon by the model. If the source explicitly describes an area bounded by positions, the existing backend geometry rules and human verification remain authoritative.

**Expected outcome:** `needs_human_review` if the boundary semantics or topology are ambiguous.

## Case 6 — Cancellation or replacement

A cancellation/replacement reference may be reported, but the model must not change status, validity dates or canonical identity. Those transitions belong to the backend's existing lifecycle processing.

**Expected outcome:** `no_change` or `needs_human_review`; never a lifecycle-field proposal.
