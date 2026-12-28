# NAVAREA AI Processing Kit

This folder contains the shared, model-neutral instructions for Claude and ChatGPT.

## Start here

1. [AI Processing Guide](AI_PROCESSING_GUIDE.md) — scope, security preflight and batch procedure.
2. [Batch Processing Prompt](BATCH_PROCESSING_PROMPT.md) — copy-ready prompt.
3. [NAVAREA Extraction Spec](NAVAREA_EXTRACTION_SPEC.md) — category taxonomy and field rules.
4. [Geometry Validation Spec](GEOMETRY_VALIDATION_SPEC.md) — coordinate and geometry review rules.
5. [Database Write Spec](DATABASE_WRITE_SPEC.md) — current read-only boundary and future write gate.
6. [AI Review Checklist](AI_REVIEW_CHECKLIST.md) — human approval checks.
7. [Example Cases](EXAMPLE_CASES.md) — expected model behaviour.
8. [Supabase Batch Operations](SUPABASE_BATCH_OPERATIONS.md) — batch selection, idempotency and recovery.
9. [Write Gate Design](WRITE_GATE_DESIGN.md) — future restricted proposal-write design, not deployed.
10. [Validation Matrix](VALIDATION_MATRIX.md) — exact backend value checks and rejection rules.
11. [Human Approval Workflow](HUMAN_APPROVAL_WORKFLOW.md) — pending, approval, apply and post-apply controls.
12. [Historical Pilot Report](PILOT_REPORT.md) — preliminary triage results and remaining pilot gate.

## Important

The kit is read-only. The current Supabase connector runs as `postgres`; do not use it for AI-driven production writes. The model outputs structured proposal JSON only. Direct writes require a separately approved least-privilege database role or RPC.

This kit is for second-pass review of existing warnings. New warnings and manual pastes continue through the existing `Helm.Warning.Backend` ingestion workflow. The public Helm.Warning application does not invoke AI when users view warnings.


## Console route status after P3.7

The legacy console AI bulk-ingest, AI bulk-audit and AI Markdown endpoints have been removed from the Express development server, together with their browser wrappers and AI-only UI controls. They are not part of the supported operator workflow.

The supported console import paths are deterministic Markdown parsing and structured CSV/TSV/Excel, GPX, ZIP/S-124 and FreeOpenAPI imports. The AI Processing Kit in this directory remains the documented external operator workflow for read-only analysis, human-reviewed proposals and approved writes through the existing controlled backend path. It does not require restoring the removed console endpoints.

The separate Gemini diagnostic and the existing backend deterministic-plus-AI fallback parser remain unchanged. Do not introduce new runtime AI endpoints or direct Supabase writes from the browser.
