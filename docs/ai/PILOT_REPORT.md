# Priority 3 — Historical pilot: preliminary audit triage

**Status:** Partial — historical audit triage completed; model-comparison pilot blocked pending a safe source-text export  
**Date:** 2026-12-19  
**Source:** `Helm.Warning.Backend`, scheduled `Supabase Parsing Audit`, run `49891371003`  
**Mode:** `audit_only`  
**Artifact:** `supabase-parsing-audit-49891371003`

## 1. Verified baseline

The completed backend run reports:

| Measure | Result |
|---|---:|
| Warnings examined | 1,445 |
| Scan complete | Yes |
| Findings | 8 |
| Records with findings | 8 |
| Proposals created | 0 |
| Corrections applied | 0 |
| Failed records | 0 |
| AI failures | 0 |
| AI-unassessed records | 0 |

Coverage by current lifecycle state was 701 active, 444 cancelled, 290 expired and 10 superseded. The artifact's scan window was 2026-12-16 20:00:35–20:00:44 UTC.

## 2. Preliminary case triage

| Case group | Count | Existing audit finding | Correct AI-kit disposition |
|---|---:|---|---|
| Cancelled historical warnings without child geometry | 7 | `HISTORICAL_TIER_A_ZERO_GEOMETRIES`, INFO | `no_change`; do not reconstruct geometry or reactivate warnings |
| Unresolved coordinate hemisphere | 1 | `MISSING_HEMISPHERE_UNRESOLVED`, WARNING; NAVAREA IX 338/23 | `needs_human_review`; do not infer E/W or create geometry |

The seven historical records are explicitly inactive/cancelled. Their lack of geometry is a historical diagnostic, not evidence that geometry should be generated.

The remaining case identifies a coordinate token lacking a hemisphere. The audit report does not contain the original raw text or a current `updated_at` snapshot. Therefore this report does not create a correction proposal, even though an earlier documentation example shows the same warning identifier. The live source and current snapshot must be re-read before any proposal is considered.

## 3. What this pilot establishes

- The existing deterministic audit completed a full 1,445-record scan.
- The current audit correctly distinguishes informational historical geometry absence from an unresolved coordinate warning.
- The AI kit's safeguards produce the appropriate conservative dispositions for these eight audit findings.
- No proposal, approval, apply operation or database mutation was performed.

## 4. What this pilot does not establish

This is a preliminary audit-triage exercise, **not** the full P3.6 model-accuracy pilot.

The artifact contains issue metadata and record identifiers but not the original warning text, full parsed values, geometries or human-verified reference outputs. It therefore cannot measure:

- Coordinate extraction accuracy.
- Point, multipoint, line, polygon, circle, corridor or sector geometry accuracy.
- Category accuracy.
- Issue/validity date accuracy.
- Claude-versus-ChatGPT agreement or comparative performance.
- Schema-valid output rate on real source text.
- Unsupported inference rate across representative warning types.

## 5. Safe next step

A full pilot needs a controlled export of 10–20 historical warnings containing only the fields required by the kit:

- Stable record ID, canonical ID, source ID and NAVAREA.
- Exact original `raw_text`.
- Current allowlisted parsed fields and `updated_at`.
- Existing geometry summary/GeoJSON for read-only comparison.
- Human-verified reference outcome where available.

The current connected SQL identity is `postgres`, which is privileged and bypasses the audit/proposal tables' RLS boundary. Do not use it for AI batch processing or proposal writes. Obtain the sample through a genuinely read-only database identity or a controlled export from an authorised operator. Do not export credentials or write the sample to a public repository.

Once the sample is available, run the same versioned prompt independently in Claude and ChatGPT, compare both outputs against the human-verified baseline, and record the metrics in a follow-up pilot report.

## 6. Decision

- **GO:** retain the existing audit workflow and continue read-only documentation/fixture validation.
- **NO-GO:** direct AI writes, automatic approval, geometry writes, or production corrections from this pilot.
- **BLOCKED:** full comparative historical pilot until source-text export and human-verified reference cases are available.
- **P3.7 code cleanup:** do not start until P3.6 has been reviewed and its safe pilot gate is satisfied, as required by `PLAN.md`.

No production data, schema, RLS, role, secret, backend code or Cloudflare setting was changed for this report.
