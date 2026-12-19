# Priority 3 — Historical pilot: preliminary audit triage

**Status:** Reviewed partial — controlled source-text sample evaluated; independent blind/model-comparison metrics remain unavailable  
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


## 7. Controlled source-text sample review — 2026-12-19

A controlled 20-record export and separate evaluation inputs were supplied for read-only review:

| Artifact | SHA-256 | Use |
|---|---|---|
| Original 20-record export | `b349144061a41dcb26cf5596f872f90e12ea2725f3c13e21bbaed56f225ace32` | Dataset integrity / excluded-record trace |
| 19-record evaluator input | `f1646db7756fc4dcede7f5f696758dc82ff472298436e5f1b7419df9b67d5b78` | Structural and source-text review |

The evaluator input contains 19 unique records, all with raw text. Its IDs match the original export minus `NAVAREA II 358/26`, which had already received an `AI_CORRECTION_APPLIED` audit event and was correctly excluded from the input. The separate reference file contains 15 review cases, all represented in the input. The synthetic missing-hemisphere fixture is separate and is not included in production-sample metrics.

Structural review found 41 geometry entries: 32 Point, 7 Polygon, 1 LineString and 1 MultiPolygon. Coordinate ranges were within longitude/latitude bounds; no too-short or unclosed polygon rings were found. Three records in the 19-record input have no geometry: AUSCOAST G 303/26 (cancelled), AUSCOAST G 352/26 (active bounded area), and NAVAREA XI 0513/26 (cancellation/conclusion-only). Structural validity is not proof of nautical correctness.

### Geometry and source-semantics findings

| Warning | Assessment | Required handling |
|---|---|---|
| NAVAREA IX 299/24 | Text describes a bounded area with 10 positions; stored geometry is an open LineString. | Human review; do not auto-convert to Polygon. |
| NAVAREA X 140/26 | Text specifies 85 NM either side of a four-position line; stored polygon joins/closes the centreline positions and does not encode the corridor width. | Human review; preserve centreline and explicit half-width semantics. |
| NAVAREA VII 375/26 | Eleven rig positions and an explicit 4 NM exclusion zone are represented as unbuffered points. | Human review; no inferred buffer or geometry rewrite. |
| NAVAREA XIX 139/26 | Two distinct danger areas (9 + 4 positions) are represented as 13 points. | Human review; retain separate area semantics. |
| NAVAREA VIII 961/26 | “In vicinity of” nine positions is represented as a polygon without explicit boundary wording. | Human review; polygon inference is not established by the source. |
| AUSCOAST G 352/26 | Active bounded area is described by latitude/longitude ranges but has no geometry. | High-priority extraction/plotting gap; do not publish an inferred geometry. |

Buffer semantics also need review for NAVAREA IX 042/24 and NAVAREA VIII 1056/26 (stored 1 NM buffers not explicit in the supplied text), and AUSCOAST D 336/26 (1 NM is described as buoy-placement tolerance while 2.5 NM is a requested clearance; neither should automatically be treated as a geometry radius).

The review did **not** classify NAVAREA XI 0504/26 as a defect: the repository geometry specification accepts GeoJSON MultiPolygon and maps it to the existing POLYGON feature type. NAVAREA XI 0513/26 has no new position/area and its missing geometry is appropriate for a cancellation/conclusion-only notice. NAVAREA II 360/26's sector polygon remains plausible but needs numerical verification of centre, radius, bearings and orientation. NAVAREA IX 050/26 contains replacement characters in a vessel name; this is an encoding issue, not proof of coordinate extraction failure.

### Evaluation integrity and limits

This was an **unblinded internal review**, not a blind benchmark. The assistant had previously seen the manifest/reference findings in this conversation. The input metadata flags describing a blind evaluator do not make this session blind. Do not report a model accuracy score or claim Claude-versus-ChatGPT comparison.

The structural checks did not independently reproduce every coordinate-to-raw-text comparison. The user reported having checked coordinate correspondence, but this review does not claim to have repeated that verification. Source/source_url were null on all 19 input records; source_date was null on 18. Those are provenance limitations, not automatically parsing defects.

The synthetic missing-hemisphere fixture is correctly labelled non-production. Its expected safe outcome is no hemisphere inference, no geometry creation and human review.

The supplied audit-only ZIP is a separate production audit artifact: run `49891371003` examined 1,445 records and reported 8 findings (7 informational historical cancelled Tier-A records without geometry; 1 `MISSING_HEMISPHERE_UNRESOLVED` for NAVAREA IX 338/23), with zero proposals, zero applies and zero failures. The ZIP does not contain enough raw text/current geometry to independently re-evaluate IX 338/23; keep it separate from the 19-record pilot.

### Gate decision

- **GO for P3.7:** narrowly scoped, non-parser architecture hardening that makes existing writes fail closed, routes imports through the authenticated Worker sync endpoint, and removes duplicate persistence ownership. These changes do not alter parser output or geometry.
- **NO-GO:** AI geometry writes, automatic geometry repair, inferred buffers/corridors/sectors, direct AI database writes, approval/apply automation or production corrections.
- **P3.6 remains partial:** a fresh independent model/session and a genuinely blind comparison with retained raw outputs, model/version/date and checksums are still needed for model-accuracy claims.
- No live production database was queried or modified during this sample review. No roles, RLS, schema, secrets, Cloudflare settings or warning records were changed.
