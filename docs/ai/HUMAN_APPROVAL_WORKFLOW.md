# NAVAREA Human Approval and Correction Workflow

**Version:** 1.0  
**Approval owner:** Authorised human operator  
**AI authority:** Analyse and propose only; never approve or apply

## 1. Workflow overview

```text
audit_only
   |
   v
Review findings
   |
   v
propose_corrections (existing backend path)
   |
   v
Pending proposals
   |
   v
Human source/evidence review
   |                 |
   v                 v
approved           rejected
   |
   v
apply_approved (confirm_apply=true)
   |
   v
Revalidation + atomic update + audit record
   |
   v
Post-apply audit
```

External Claude/ChatGPT output is a report-only proposal until a separately approved restricted write gate exists. It does not automatically create a pending database row.

## 2. Stage 1 — Audit only

Run the existing backend workflow in `audit_only` mode.

- This mode reads current warnings and produces an audit report.
- It does not apply corrections.
- Review issue counts, warning IDs, raw evidence and validation findings.
- Distinguish informational historical cases from actionable defects.

Do not infer that every warning without geometry is defective.

## 3. Stage 2 — Proposal generation

The existing backend `propose_corrections` mode uses its configured backend AI path and writes proposal rows through the trusted backend connection.

For Claude/ChatGPT:

- Use the shared AI Processing Kit.
- Use a genuinely read-only connection or controlled export.
- Produce proposal JSON only.
- Do not insert proposal rows with the current `postgres` connector.
- Compare external proposals with existing pending proposals to prevent duplicates.

The existing proposal table accepts only the four allowlisted fields. Geometry, lifecycle and source identity remain outside scope.

## 4. Stage 3 — Human review

An authorised reviewer checks each pending proposal against the original warning and source evidence.

For each proposal:

1. Open the exact warning record and original raw text.
2. Verify the proposal's warning ID, canonical ID and source.
3. Confirm `raw_evidence` is an exact substring of that warning's raw text.
4. Confirm the original value matches the current database field.
5. Confirm the proposed value follows the taxonomy and backend validator.
6. Confirm `validation.record_updated_at` matches the current warning `updated_at`.
7. Review any existing geometry, status, validity or cancellation context without changing those fields.
8. Check for duplicate or conflicting proposals.
9. Set status to `approved` or `rejected` through the authorised human review path and record reviewer identity/time where supported.

Never approve a proposal because its JSON is valid or its confidence is high. Navigational meaning and source evidence must be checked.

## 5. Stage 4 — Apply approved proposals

The existing GitHub Actions workflow is the only approved correction-application path.

Requirements:

- Select `apply_approved` mode.
- Supply the exact proposal UUIDs.
- Set `confirm_apply=true`.
- Use the protected `production-corrections` environment.
- Do not expose or copy the backend service-role secret.
- Review the workflow summary for applied, stale, failed and rejected items.

The script revalidates every proposal, checks the warning snapshot and original field value, applies through the atomic `admin_save_nav_warning` RPC and marks the proposal applied only after success.

If a proposal is stale, do not override it. Re-run audit/proposal generation against the current warning.

## 6. Proposal status meanings

| Status | Meaning |
|---|---|
| `pending` | Awaiting human review |
| `approved` | Human approved; not yet applied |
| `rejected` | Human rejected |
| `applied` | Atomic correction and audit write succeeded |
| `stale` | Warning changed or original value no longer matches; re-audit required |
| `failed` | Validation or application failed; inspect error and do not retry blindly |

## 7. Stage 5 — Post-apply verification

After an apply run:

- Confirm each expected proposal is `applied`.
- Inspect the corresponding `nav_warning_audits` record.
- Re-read the warning and confirm only the approved field changed.
- Confirm original raw text and geometry remain unchanged.
- Run `audit_only` again on the affected warning IDs.
- Record the workflow run, proposal IDs, results and any remaining review flags in the project progress log.

## 8. Non-negotiable rules

- AI never approves or applies its own proposal.
- No direct AI writes to `nav_warnings` or `nav_warning_geometries`.
- No AI changes to status, validity dates, cancellation or supersession.
- No bulk apply without explicit human approval and `confirm_apply=true`.
- No bypass of the protected production environment.
- No deletion of original warnings, source text, geometry or audit history.
