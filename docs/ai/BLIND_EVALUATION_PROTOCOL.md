# P3.6 — Blind evaluation protocol

**Status:** Prepared; execution blocked pending an independent evaluator and a fresh held-out sample.  
**Applies to:** Read-only evaluation of NAVAREA warning extraction.  
**Production writes:** Prohibited.

## 1. Evaluation boundary

The earlier 19-record sample is excluded from the blind benchmark because its reference findings were visible during the prior review. Do not reuse it, relabel it, or include it in blind metrics.

A separate evaluator must prepare and retain the answer key. The model operator must not see the answer key or prior reference findings before all model outputs are frozen. The same assistant/session must not act as both the blind model and the answer-key scorer.

## 2. Sample preparation

The evaluator selects 20–30 fresh, representative historical warnings that have not been used in the earlier pilot or exposed to the model operator. Include, where available:

- Simple point warnings and multiple-position warnings.
- Explicitly bounded areas and polygon descriptions.
- Circles, arcs and sectors.
- Ambiguous or incomplete coordinates.
- Cancellation and replacement notices.
- Malformed, truncated or conflicting source text.

The evaluator creates two separate artifacts:

1. **Dataset A — model input:** opaque sample IDs and exact source text only, plus only the minimal context required by the approved extraction prompt. Exclude parsed outputs, geometry, audit flags, prior model results and answer-key fields.
2. **Answer key — held separately:** opaque sample ID, human-verified expected fields, exact supporting source evidence, geometry/reference outcome where applicable, uncertainty notes and evaluator identity/date.

Do not commit either dataset or answer key to the public repository. Use a controlled private transfer location.

## 3. Freeze and provenance

Before model execution, record:

- Sample manifest version and record count.
- SHA-256 of Dataset A.
- Source provenance and historical issue date for each record, where available.
- Evaluator identity and answer-key preparation date in the private evaluation record.
- Exact prompt/specification version and model identifiers to be tested.

The answer key must remain inaccessible to model operators until all outputs are locked.

## 4. Model execution

1. Use the same Dataset A, extraction specification, prompt version and output schema for each model.
2. Run each model independently; do not show one model's output to another.
3. Do not include the answer key, existing parsed fields, geometry or earlier pilot findings in model context.
4. Retain raw model outputs exactly as returned, including invalid or incomplete responses.
5. Record model/version, execution date, prompt hash, input hash and output SHA-256.
6. Freeze and hash every model output before answer-key reveal.
7. Do not retry selectively. If a retry policy is used, define it before execution and apply it uniformly.

The evaluation is read-only. Do not insert proposals, update warnings, alter geometries, approve records or invoke the protected apply workflow.

## 5. Scoring

The evaluator scores each warning against the held answer key after output freeze. Report per-field results and denominators; do not hide missing/ambiguous ground truth inside an aggregate score.

| Metric | Scoring basis |
|---|---|
| Warning identity | Correct record/sample association |
| Category | Exact canonical category match |
| Coordinates | Numeric position, hemisphere and order against verified source |
| Geometry | Correct feature type, topology and source-described spatial semantics |
| Dates/validity | Correct issue, start/end and UTC interpretation where specified |
| Schema validity | Output conforms to the required schema and allowed values |
| Unsupported inference | Any value not directly supported by source evidence |
| Review routing | Ambiguous or consequential cases correctly escalated |
| Completeness | Required fields present without fabricated defaults |

Report counts, denominators, exact-match rates and error examples for each metric. Separate unscorable cases from incorrect cases and explain why they are unscorable. Do not produce a single headline accuracy score unless its calculation and coverage are explicit.

## 6. Error severity

Classify each discrepancy:

- **Critical:** could materially change navigational interpretation, such as incorrect position, geometry, validity or cancellation state.
- **Major:** materially incorrect category, affected area semantics or required warning metadata.
- **Minor:** non-safety-critical formatting or schema issue that does not alter meaning.
- **Unscorable:** source or reference evidence is insufficient for a defensible judgement.

Every Critical and Major case requires a documented explanation and recommended remediation. No geometry correction is automatically applied.

## 7. Acceptance and report

The final report includes:

- Dataset and output hashes.
- Model/prompt versions and execution metadata.
- Per-metric counts and denominators.
- Critical/Major/Minor/Unscorable error tables.
- Unsupported inference examples.
- Inter-rater disagreement or evaluator limitations.
- Comparison methodology if multiple models are tested.
- Go/no-go recommendation and residual risks.

P3.6 is complete only when the independent evaluator confirms the held answer key was not exposed before output freeze and the scoring report is reproducible. Until then, report P3.6 as **blocked / partial**, with no blind accuracy claim.
