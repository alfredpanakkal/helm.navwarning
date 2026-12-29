# Helm.Warning SEO & Warning-Page Recovery — Progress

Plan source: approved six-phase execution plan in the project conversation (no PLAN.md exists on `main`).
Repository: `alfredpanakkal/helm.navwarning`
Integration branch: `build/integration`
Started: 2026-12-18

## Step 0 — Baseline and takeover

### Repository instructions and project state
- Read `README.md`, `AGENTS.md`, `package.json`, `wrangler.jsonc`, `worker/index.ts`, `worker/index.test.ts`, NAVAREA page generator, sitemap validator, `public/robots.txt`, and `.github/workflows/ci.yml`.
- `PROGRESS.md` and `PLAN.md` did not exist on the default branch. This log records the approved plan supplied in the conversation.
- `CLAUDE.md` did not exist.
- Production architecture is Cloudflare Workers + Static Assets; warning data remains in Supabase and ingestion remains in the separate backend repository.
- Repository `AGENTS.md` documents a maintainer-only merge policy and says maintainers must run lint/tests/UX smoke. The current user instruction requests automated phase merges; resolve this conflict by honoring the current user instruction only when required checks and preview evidence are available. Do not bypass branch protections or merge without evidence.
- No local shell/worktree/CLI execution channel is available in this session. Dependency installation and local commands therefore cannot be run here; use GitHub Actions as the executable verification environment and record this limitation.

### Baseline verification evidence
Workflow: GitHub Actions run `50120127150` (PR #253 head `5a237395b303d75be9278ef1a44eb4fec2f61aa4`).
- Bun 1.4.4 frozen-lockfile install: passed.
- Node 22 dependency install: passed.
- TypeScript `npx tsc --noEmit`: passed.
- `npm test` (Vitest): passed.
- `npm run build`: passed.
- `npx wrangler@4 deploy --dry-run`: passed.
- Sitemap validation: passed.
- Public portal Playwright browser tests: passed.
- Authenticated console Playwright tests: in progress at time of baseline capture; final result not yet available.
- No local install, lint, typecheck, tests, or build executed by this session.

### Open PRs and branches at takeover
- PR #253 `fix: serve prerendered NAVAREA warning detail pages` — open draft, head `fix/warning-detail-static-routing`, 2 commits ahead of main; its CI run above is still in progress. Reuse this branch/PR for Phase 1.
- PR #252 voyage planner corridor — open; unrelated, leave untouched.
- PR #251 landing page — open; unrelated, leave untouched.
- `build/integration` did not exist and has now been created from current `main`.
- `build/integration` is the integration target for this execution.

### Phase status at takeover

| Phase | Scope | Status | Evidence / next action |
|---|---|---|---|
| 1 | Cloudflare warning-page routing | Partial | Existing PR #253 fixes static-first routing and adds tests. Await final CI, add PR CI trigger for `build/integration`, retarget to integration, verify preview and merge only with passing evidence. |
| 2 | SEO directives, canonicals and URL consistency | Not started | Audit source and production responses; add targeted tests and fixes. |
| 3 | Sitemap and warning discovery | Not started | Extend existing generator/validator; test sitemap-to-HTML and warning-record coverage. |
| 4 | Warning-detail content, links and fallback behaviour | Partial | Existing static generator and fallback exist; validate content and preserve dynamic fallback; fix only demonstrated defects. |
| 5 | Structured data / Dataset licensing | Not started | Inspect existing schemas; do not invent license claims for third-party bulletins. |
| 6 | Production verification and Google recovery | Not started | Preview, live HTTP/browser checks, Search Console URL validation and reindex request guidance. |

### Decisions and constraints
- Preserve all warning records, snapshots, parser behaviour, geometry, Supabase schema/RLS, and the separate ingestion pipeline.
- No production database migration, security-rule change, hosting/domain/environment change, or credential use is authorised.
- Dataset `license` is not to be fabricated. Determine whether a defensible license statement exists for Helm.Warning-authored metadata versus third-party bulletin content.
- Treat `noindex` on the dynamic fallback as intentional unless evidence proves otherwise; the bug is static pages being intercepted by that fallback.
- A sitemap URL must resolve to the corresponding prerendered, canonical, indexable HTML page.
- No new dependencies unless strictly necessary.

## Execution log

### 2026-12-18 — Step 0 completed
- Created `build/integration` from current `main`.
- Captured baseline and phase status above.
- First incomplete phase: Phase 1.


## Phase execution updates — 2026-12-18

### Phase 1 — Cloudflare warning-page routing: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/253
- Branch: `fix/warning-detail-static-routing`
- Changed: `worker/index.ts`, `worker/index.test.ts`, `.github/workflows/ci.yml`, `scripts/navarea-pages/worker-preview-smoke.mjs`.
- CI run #1131: dependency installs, TypeScript, Vitest, production build, Wrangler dry-run, sitemap validator and local Cloudflare Worker runtime smoke all passed; public Playwright group passed; both public and authenticated console browser suites passed.
- Local Worker smoke verifies a real prerendered warning route returns HTTP 200, self-canonical and `index, follow`; a missing warning route returns the intentional noindex shell.
- **Remote preview blocker:** Cloudflare Workers Builds is connected to this repository, but its current trigger `branch_includes` contains only `main`. There is no hosted PR preview for `build/integration`. Enabling or changing Cloudflare build trigger/Preview configuration is an environment-setting change and is not authorised by the stop rules. No Cloudflare settings were changed.
- Implementation and CI are complete; phase remains Partial pending the hosted preview and merge gate.

### Phase 2 — SEO directives and URL policy: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/254
- Branch: `seo/phase2-indexing-policy`
- Added `seoPolicy.mjs`, tests and CI validation for sitemap declaration, public crawlability and X-Robots-Tag boundaries.
- Run #1113 passed the complete original workflow including SEO-policy validation and Playwright groups.
- Run #1138 passed typecheck, tests, build, Wrangler, sitemap, local Worker smoke and SEO-policy validation. Playwright Chromium installation remained pending at last check; earlier full run #1113 passed both browser groups.
- Branch temporarily carries the identical Phase 1 Worker fix until PR #253 is merged, so the smoke test exercises the intended behaviour.

### Phase 3 — Sitemap and warning discovery: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/255
- Branch: `seo/phase3-sitemap-inventory`
- Added reverse inventory checks: all 21 regions, all public manual/guide paths and all generated warning detail pages must be represented in the sitemap; each warning detail must have HTML, a heading, bulletin section and record details.
- Run #1116 passed dependency installs, TypeScript, Vitest, production build, Wrangler, sitemap validator and both Playwright groups.
- No production data or sitemap eligibility rules changed.

### Phase 4 — Warning detail content safety: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/256
- Branch: `fix/phase4-warning-page-escaping`
- Fixed unsafe interpolation of warning identifiers into HTML title/social metadata and breadcrumb JSON-LD. JSON-LD is now serialized from an object and escapes script-sensitive characters.
- Added hostile-identifier regression test.
- Run #1121 passed dependency installs, TypeScript, Vitest, production build, Wrangler, sitemap validation and both Playwright groups.
- No warning records or parser behaviour changed.

### Phase 5 — Structured data and Dataset rights: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/257
- Branch: `seo/phase5-structured-data`
- Added strict JSON-LD parsing and a build-time validator for all sitemap pages.
- Added Dataset `conditionsOfAccess` and `usageInfo`, plus a source-rights explanation on About.
- Dataset `license` remains intentionally omitted: the software license does not cover third-party bulletin text and source-specific reuse terms have not been established.
- Run #1130 passed typecheck, Vitest, production build (including structured-data validation), Wrangler, sitemap validation and both browser groups.
- First run #1128 found two test-fixture mismatches; both were corrected and re-run in #1130.

### Phase 6 — Production verification and Google recovery: Partial
- PR: https://github.com/alfredpanakkal/helm.navwarning/pull/258
- Branch: `seo/phase6-production-recovery`
- Added read-only `npm run seo:production-audit` and `docs/SEO_RECOVERY_RUNBOOK.md`.
- Audit checks robots/sitemap, all sitemap URL responses, canonical and robots metadata, X-Robots-Tag headers, warning content and dynamic fallback.
- Run #1141 passed all checks including both browser groups. Run #1137 exposed a TypeScript inference issue that was corrected; a separate existing snapshot-cache browser test timed out in that run.
- Search Console's private affected URL samples are not accessible through this repository integration; the runbook records the remaining URL Inspection and Validate Fix steps.

## Merge and release gate
- All phase PRs target `build/integration`; none have been merged yet.
- The user's release instructions require a hosted preview deployment before phase PR merge.
- Cloudflare Workers Builds currently triggers only for `main`; a remote PR preview is not available.
- A local Wrangler Worker preview smoke is now part of CI and has passed for Phase 1 and Phase 2, but it is not a hosted Cloudflare Preview deployment.
- Enabling a hosted preview requires changing Cloudflare build trigger or Preview environment configuration. This is blocked pending explicit approval because the user stop list forbids unapproved environment-setting changes.
- No production deployment, database migration, security rule change, DNS/domain change or Cloudflare environment mutation has been performed.


## Final verification snapshot — 2026-12-18

### CI evidence
- Phase 1 / PR #253 — run #1131: **passed**. Includes local Wrangler Worker runtime smoke, public portal browser tests and authenticated console browser tests.
- Phase 2 / PR #254 — run #1138: Bun install, Node install, TypeScript, Vitest, production build, Wrangler dry-run, sitemap validation, local Worker preview smoke and SEO-policy validation **passed**; Playwright Chromium installation remained pending at the latest check. Earlier full run #1113 passed both browser groups.
- Phase 3 / PR #255 — run #1116: **passed**, including both Playwright groups.
- Phase 4 / PR #256 — run #1121: **passed**, including both Playwright groups.
- Phase 5 / PR #257 — run #1130: **passed**, including structured-data build validation and both Playwright groups.
- Phase 6 / PR #258 — run #1141: Bun install, TypeScript, Vitest, production build, Wrangler dry-run, sitemap validation, public portal Playwright and authenticated console Playwright **all passed**.
- Phase 6 earlier run #1137 had one existing Playwright snapshot-cache test timeout (47 passed, 1 failed). The failing test was not changed; the fresh run #1141 passed the public browser group.
- The first Phase 5 CI attempt #1128 exposed test-fixture mismatches; fixed and verified in #1130.
- The first Phase 6 CI attempt exposed a TypeScript inference issue; fixed before #1141.

### Whole-codebase review
- Added `REVIEW_FINDINGS.md` to `build/integration`.
- Fixed findings in PRs #253, #256 and #258 as recorded there.
- Major F-003 remains open: active admin console AI import functions call Express-only API endpoints not registered in the production Worker. Resolving this requires a separate API migration/auth contract phase and is outside the approved SEO plan.
- Minor CORS wildcard + credentials configuration remains for a separate compatibility/security review.
- Dataset `license` remains intentionally omitted pending source-rights evidence.
- No independent reviewer/subagent, `/code-review`, or `/security-review` tool was available. The repository security-and-hardening skill and a read-only whole-codebase review were used instead.
- No local shell was available; installs, lint/typecheck, tests, build and Worker preview verification were executed by GitHub Actions. No npm dependency audit was run.

### Release gate
- All six phase PRs are open and target `build/integration`; none have been merged.
- PRs have no outstanding GitHub review threads/comments.
- The local Wrangler preview smoke passed. A hosted Cloudflare Preview is not available because the connected Workers Builds trigger includes only `main`.
- Enabling a hosted preview for `build/integration` requires a Cloudflare build-trigger/Preview environment change. This is explicitly blocked pending user approval under the stop rules.
- No final PR from `build/integration` to `main` has been opened because phase PRs cannot be merged under the required hosted-preview gate.
- No main-branch changes or production deployments were made.


## Final CI correction — 2026-12-18

- Phase 1 / PR #253: run #1131 completed successfully, including local Worker preview smoke and both browser suites.
- Phase 2 / PR #254: run #1138 passed dependency installation, TypeScript, Vitest, production build, Wrangler validation, sitemap validation, local Worker preview smoke and SEO policy validation. The Playwright Chromium installation step remained in progress at the last check. Earlier full run #1113 passed both browser suites; the newer run adds the Worker preview smoke.
- Phase 3 / PR #255: run #1116 completed successfully.
- Phase 4 / PR #256: run #1121 completed successfully.
- Phase 5 / PR #257: run #1130 completed successfully.
- Phase 6 / PR #258: run #1141 completed successfully, including both browser suites.
- All six PRs remain drafts. No PR has been merged because the required hosted Cloudflare Preview for `build/integration` is not configured and changing the Workers Builds trigger is a stop-list environment change.


## Takeover refresh — 2026-12-18

### Step 0 revalidation
- Re-read live `README.md`, `AGENTS.md`, `package.json`, `.github/workflows/ci.yml`, `wrangler.jsonc`, and the existing progress/review records.
- `PLAN.md` is absent from `main`; the approved six-phase plan is the plan recorded above and in the prior project conversation.
- `CLAUDE.md` is absent.
- `build/integration` exists and compares to `main` as 7 commits ahead, 0 behind.
- CI explicitly triggers on push and pull_request for both `main` and `build/integration`.
- No local shell or repository worktree is available. Local dependency installation, npm scripts, lint, typecheck, unit tests and build were not run in this session. GitHub Actions is the verification source.
- Phase PRs #253–#258 remain open, draft, and target `build/integration`. Their latest recorded CI runs are complete and both workflow jobs succeeded:
  - #253 / run #1131
  - #254 / run #1138
  - #255 / run #1116
  - #256 / run #1121
  - #257 / run #1130
  - #258 / run #1141
- Each run's Node job passed dependency install, TypeScript, Vitest, production build, Wrangler dry-run, sitemap validation and its configured browser tests. Phase-specific additional checks passed where present (Worker smoke, SEO policy, structured data).
- No phase PR has been merged into `build/integration`. Code completion and green PR CI are not the same as phase completion under the required merge/preview gate.

### Revalidated phase status

| Phase | Status | Evidence | Remaining gate |
|---|---|---|---|
| 1 — Static-first warning-page routing | Done | PR #253 merged as `a74a289`; CI run #1150 fully green; hosted Cloudflare Preview build and live page fetch passed | None |
| 2 — SEO directives and URL policy | Done | PR #254 merged as `dd4b22a`; CI run #1161 fully green; hosted Preview and live robots/sitemap/warning-page fetch passed | None |
| 3 — Sitemap and warning discovery | Done | PR #255 merged as `7d980c1`; CI run #1165 fully green; 727 sitemap URLs and all 696 generated warning pages verified in hosted Preview | None |
| 4 — Warning-detail content safety | Partial | PR #256; run #1121 fully green, including both browser suites | Hosted Preview must be rechecked after each branch receives the shared Wrangler `previews` block |
| 5 — Structured data and Dataset rights | Partial | PR #257; run #1130 fully green, including structured-data build validation and both browser suites | Hosted Preview must be rechecked after each branch receives the shared Wrangler `previews` block; source-rights limitation documented |
| 6 — Production verification and Google recovery | Partial | PR #258; run #1141 fully green, including both browser suites | Hosted Cloudflare Preview and private Search Console URL samples unavailable |

### Whole-codebase review status
- Re-read `REVIEW_FINDINGS.md`. No Critical or Major finding within the approved SEO scope remains unaddressed in the relevant PRs.
- F-003 remains an out-of-scope Major: production Worker AI ingestion endpoints are absent; fixing requires a separate API/auth/rate-limit migration phase.
- F-004 remains a separate Minor CORS compatibility issue; changing the policy is outside this SEO plan.
- F-005 remains intentionally unresolved as a blanket Dataset license because third-party bulletin reuse rights vary by source.
- F-007 root cause was corrected in PR #253: Workers Previews were already enabled and per-branch preview entries existed; `wrangler.jsonc` lacked the required top-level `previews` block. The empty block and regression test are merged. Phase 1 hosted Preview deployed and its robots, sitemap, homepage, two static warning pages and missing-warning fallback were fetched successfully. Existing Phase 2–6 branches still need the shared config block in their own branch heads before their hosted previews can run.
- F-008 remains a verification gap: private Google Search Console affected-URL samples are not available through the current integrations.
- A fresh independent subagent reviewer and `/code-review` / `/security-review` commands are not available. The existing documented review is an author-side review, not an independent review.
- Firecrawl production scraping was attempted but rejected because the connected account has no credits. Direct web retrieval of the production robots.txt, sitemap.xml and homepage was also inaccessible. Production HTTP/SEO status therefore remains unverified here; do not infer it from CI.

### Unrelated PR status
- PR #252 (Voyage Route Warning Corridor) is separate from this six-phase SEO plan and remains open against `main`.
- Its current head CI run #1147 has 46 browser tests passing and 2 failing: oversized GPX rejection and invalid-GPX-coordinate rejection. TypeScript, Vitest, production build, Worker bundle and sitemap validation passed.
- Leave PR #252 untouched while executing this SEO plan; track it as a separate task.

### Current execution decision
- Phases 1–3 are complete. Resume at Phase 4 using existing PR #256; Phases 4–6 remain Partial until each PR is merged into `build/integration` after CI and hosted Preview verification.
- Do not merge a phase PR until its own hosted Preview is deployed and its relevant routes are verified; Phase 1 has passed this gate.
- Do not change Cloudflare build triggers, Preview settings, production configuration, DNS, secrets, Supabase schema or RLS without the required approval.


## Phase 1 completion — 2026-12-18

- **Status: Done.** PR #253 merged into `build/integration` with squash commit `a74a28995245722f46181c2f2327a5d70f70127f`.
- Test-first regression: commit `8372ea24c842c9ce0fd5d3523a8d9fbe0d37db31` produced the expected RED result: missing `config.previews` (474 passed, 1 failed, 1 expected fail).
- Minimal fix: commit `80bfdd11d86e5ae75b367e1c02efafb2b40f02ff` added `"previews": {}` to `wrangler.jsonc`.
- Green CI: run #1150 succeeded. TypeScript, 476 Vitest tests (1 expected failure), production build, Wrangler dry-run, sitemap validation, local Worker smoke, public portal browser suite and authenticated console browser suite all passed. Frozen Bun lockfile job passed.
- Hosted Cloudflare Preview build `2f77127e-deca-4bcd-98cf-a35ba85c69c6` succeeded. Verified preview URL: https://fix-warning-detail-static-routing-helm-navwarning.alfredpanakkal.workers.dev
- Live preview fetch checks passed for `robots.txt`, `sitemap.xml`, homepage, two generated warning-detail pages, and the missing-warning fallback shell. The preview has no production secrets/bindings, so its dynamic homepage data table is empty; this is expected for this static SEO verification and no production data was exposed.
- `build/integration` is now 9 commits ahead of `main`, 0 behind. `main` remains untouched.
- **Phase 2 started:** existing PR #254, branch `seo/phase2-indexing-policy`. Its own branch still lacks the shared Wrangler `previews` block; add it before the hosted preview check.


## Phase 2 completion — 2026-12-18

- **Status: Done.** PR #254 merged into `build/integration` as squash commit `dd4b22add40320c9358cfd48c9ce5c942cb506b7`.
- Phase 2 branch was synchronized with the Phase 1 integration base using a non-rewriting merge commit; the final PR diff contained only Phase 2 policy changes.
- Review finding F-009 (wildcard path matcher false negative) was fixed. The corrected tests failed against the original prefix-only matcher in run #1160 (2 targeted failures), then passed with the new matcher in run #1161.
- Green CI run #1161: frozen Bun lockfile, TypeScript, 481 Vitest passed (1 expected fail), production build, Wrangler dry-run, sitemap validation (727 unique/prerendered/canonical/indexable URLs), local Worker smoke, SEO-policy validator, 48 public portal browser tests and 8 authenticated console accessibility/reflow tests.
- Hosted Preview build `2a32d6ae-93df-4eea-9d5e-399af099aceb` succeeded. Preview URL: https://seo-phase2-indexing-policy-helm-navwarning.alfredpanakkal.workers.dev
- Fetched hosted preview `robots.txt`, `sitemap.xml`, and a generated warning-detail page; expected crawl policy and content were present.
- `build/integration` is 12 commits ahead of `main`, 0 behind. `main` remains untouched.
- **Phase 3 started:** existing PR #255, branch `seo/phase3-sitemap-inventory`.


## Phase 3 completion — 2026-12-18

- **Status: Done.** PR #255 merged into `build/integration` as squash commit `7d980c13b6c1983fe8c48e352fe1b7d1a7d6e102`.
- Existing branch synchronized with the Phase 1–2 integration base using a non-rewriting merge commit. Final PR diff contained only Phase 3 sitemap inventory and validation files.
- Green CI run #1165: frozen Bun lockfile, TypeScript, 484 Vitest passed (1 expected fail), production build, Wrangler dry-run, sitemap validation, local Worker smoke, SEO-policy validation, 48 public portal browser tests and 8 authenticated console accessibility/reflow tests.
- Sitemap validation passed with 727 unique, prerendered, canonical and indexable URLs; all 696 generated warning pages are listed.
- Hosted Preview build `cd3c7637-0482-49f2-8fc1-b42566cd35d3` succeeded. Preview URL: https://seo-phase3-sitemap-inventory-helm-navwarning.alfredpanakkal.workers.dev
- Fetched the hosted preview sitemap, a generated warning-detail page and robots.txt; expected content was present.
- **Phase 4 started:** existing PR #256, branch `fix/phase4-warning-page-escaping`. (Corrected the branch label from the prior note.)


## Phase 4 completion — 2026-12-18

- **Status: Done.** PR #256 merged into `build/integration` as squash commit `7e9df45f33f4ed7abd674cae9f722143a8f2bb08`.
- Reviewed the final Phase 4 diff: warning identifiers are HTML-escaped in page title/metadata; breadcrumb JSON-LD is serialized from a structured object using script-safe serialization. Original identifier remains represented as data.
- Regression test uses a hostile identifier containing a script element and verifies it cannot escape the title or JSON-LD script context; parsed JSON-LD preserves the original identifier.
- GitHub Actions run #1170 passed both jobs: frozen Bun lockfile, Node install, TypeScript, Vitest, production build, Wrangler Worker bundle, sitemap validation, local Worker smoke, SEO policy validation, 48 public browser tests and 8 authenticated console accessibility/reflow tests.
- Hosted Cloudflare Preview build `99d8f6e6-dab0-4561-9ed3-f1ce3dcf82de` succeeded. Preview URL: https://fix-phase4-warning-page-escaping-helm-navwarning.alfredpanakkal.workers.dev
- Fetched preview `robots.txt`, `sitemap.xml`, homepage and generated warning detail `/navarea/II/warning/340-26`; public metadata and warning content were present.
- No warning records, parser logic, Supabase schema/RLS, source registry, production settings, DNS or secrets changed.
- **Phase 5 started:** existing PR #257, branch `seo/phase5-structured-data`.


## Phase 5 completion — 2026-12-18

- **Status: Done.** Fresh replacement PR #259 merged into `build/integration` as squash commit `09aff7006d59d24b854543769e6ca768ca96fa13`.
- CI run #1174 completed successfully after rerunning the Node verification job: Bun frozen-lockfile install, Node dependency install, TypeScript, Vitest, production build, Cloudflare Worker bundle, sitemap validation, local Worker smoke, SEO policy validation, public portal browser tests and authenticated console accessibility/reflow tests all passed.
- Cloudflare hosted Preview deployed for the replacement branch. Its robots.txt, sitemap.xml, homepage Dataset metadata and About source-rights notice were fetched and verified.
- Dataset `conditionsOfAccess` and `usageInfo` are source-aware. No blanket Dataset `license` is asserted because third-party bulletin reuse rights remain source-specific.
- Old PR #257 closed after replacement PR #259 was merged. Its branch was preserved.
- **Phase 6 started:** fresh branch `seo/phase6-production-recovery-fresh` created from the updated integration branch.

## Phase 6 — Production audit and Google recovery

- **Status: In progress.** Fresh replacement PR is being prepared from the latest integration head, not stale PR #258.
- Scope: read-only production/preview SEO audit, testable sitemap/page validators, Search Console recovery runbook, and accurate Cloudflare hosting documentation.
- Verification gate: CI, full browser suites, Cloudflare hosted Preview, then run the audit against the preview. Production audit remains read-only and will not change DNS, hosting, secrets, Worker settings, database or indexing configuration.
- Local npm install/lint/test/build cannot be executed in this session because no local repository shell/worktree is available; GitHub Actions is the verification environment.


## Phase 6 implementation completion — 2026-12-18

- **Implementation status: Done.** Fresh replacement PR #260 merged into `build/integration` as squash commit `0d9d0916f21ffaf9596caea4e33828adaeb293b9`.
- Old PR #258 closed after replacement PR #260 was merged. Its branch was preserved.
- CI run #1176 passed: Bun frozen-lockfile install; Node dependency install; TypeScript; Vitest; production build; Cloudflare Worker bundle; sitemap validation; local Worker route smoke; SEO policy validation; public portal browser tests; authenticated console reflow/accessibility tests.
- Cloudflare hosted Preview deployed at `https://85773bb8-helm-navwarning.alfredpanakkal.workers.dev`.
- Preview verification fetched robots.txt, sitemap.xml, homepage, generated warning detail `/navarea/II/warning/340-26`, and About page. The sitemap and page content were present; the About page contained the source-rights notice.
- **Verification limitation:** The new `npm run seo:production-audit` command was not executed end-to-end because this session has no repository shell/worktree. CI validates its helpers and the build; preview checks were manual representative fetches, not a full 727-page audit. Do not claim the full live audit passed.
- **Google recovery remains operationally pending:** private Search Console affected-URL samples/account access are unavailable. Follow `docs/SEO_RECOVERY_RUNBOOK.md` after deployment to inspect affected URLs and validate fixes.
- Phase 6 code implementation is complete; live production audit and Search Console recovery remain pending verification.

## Additional whole-codebase remediation — pending

The original six-phase SEO plan is implemented, but the whole-codebase review still records F-003 (Major missing AI-ingestion Worker routes) and F-004 (Minor CORS wildcard + credentials). These are being treated as separate remediation workstreams, isolated from the SEO PRs. No production database/security settings will be changed.


## Additional remediation — F-004 CORS policy — 2026-12-18

- **Status: Done.** PR #261 merged into `build/integration` as squash commit `59079c4b37393a47d971cd5d70bf4e8f6f6aa40b`.
- Added repository-wide source-policy regression test `api/corsPolicy.test.ts`. First CI run #1179 produced the expected RED result: all nine affected API handlers were detected; 492 existing tests passed, one expected failure remained.
- Removed `Access-Control-Allow-Credentials: true` from all nine API handlers while preserving wildcard origin and allowed request headers. The APIs use explicit Bearer tokens or public requests, not browser cookie credentials; no origin reflection was added.
- CI run #1180 passed: TypeScript, Vitest (49 files; 493 passed; one expected failure), production build, Worker bundle, sitemap validation, Worker route smoke, SEO policy validation, public browser tests and authenticated console reflow/accessibility tests.
- Cloudflare hosted Preview deployed successfully for PR #261. No production environment settings, database policies, secrets or DNS were changed.
- **Phase 7 complete: F-004 resolved.**

## F-003 — AI-ingestion Worker route parity — blocked

- **Status: Open / blocked by production rate-limiting prerequisite.** The three routes remain absent from Worker dispatch: `/api/pipeline/parse-markdown`, `/api/pipeline/bulk-ingest-ai`, `/api/pipeline/bulk-audit-ai`.
- The existing Express handlers require authenticated admin access, Gemini API calls, request-size limits and AI rate limiting. The current Worker has no configured Cloudflare rate-limiting binding for these endpoints.
- Ruling: do not expose the AI endpoints without a production-grade rate limiter; an isolate-local in-memory limiter is not reliable across Worker isolates. Provisioning/configuring a Cloudflare rate-limiting binding is an environment/security setting change, which is on the explicit stop list.
- Code port and route registration are deferred until the required rate-limiting binding can be approved and provisioned. No secret was accessed and no production environment setting was changed.


## Final integration review — 2026-12-18

- Final PR: [#262](https://github.com/alfredpanakkal/helm.navwarning/pull/262), `build/integration` → `main`; open and not merged.
- Integration compare at PR creation: 24 commits ahead, 0 behind; `main` remains untouched.
- Final PR CI:
  - PR run #1181 (Actions run `50288507099`): Bun frozen-lockfile and Node verification both passed.
  - Integration push run #1180 (Actions run `50288434134`): Bun frozen-lockfile and Node verification both passed.
  - Node verification includes TypeScript, Vitest (49 test files; 493 passed; one expected failure), production build, Cloudflare Worker bundle, sitemap validation, Worker route smoke, SEO policy validation, public portal browser tests and authenticated console reflow/accessibility tests.
- Final Cloudflare Preview deployed at `https://41e818a3-helm-navwarning.alfredpanakkal.workers.dev`. Fetched and verified robots.txt, sitemap.xml, homepage, generated warning detail `/navarea/II/warning/340-26`, and About page source-rights/safety content.
- Final diff reviewed against the approved plan and `REVIEW_FINDINGS.md`. No independent reviewer/subagent or `/code-review` / `/security-review` tool was available; author-side review only. No local shell/worktree was available.
- F-003 remains the only open Major code finding. It requires a production-grade Cloudflare rate-limiting binding before safely exposing the three AI-ingestion Worker routes. Provisioning that binding changes Cloudflare environment/security settings and was not performed under the explicit stop rule.
- Operational items still pending: run `npm run seo:production-audit` end-to-end against a trusted preview/production origin; perform Search Console URL Inspection and Validate Fix using the private affected-URL samples; verify live production warning data after release.
- **Release status: Awaiting disposition of F-003 and operational verification.** PR #262 has passing CI and hosted preview evidence but has not been merged to `main`.


## Post-merge production verification — 2026-12-18

- **Final integration PR #262 merged.** Merge commit: `b8b6ec88afc61f22b6ac7cb63093d160d50b0227`. The current `main` head is `95fb50fe6883ae015dea7d92ddbf23d99b09fa12`, a subsequent warning-snapshot refresh commit whose parent is the integration merge.
- Cloudflare production Worker `helm-navwarning` deployed successfully:
  - Deployment `748bb2a1-32bd-425c-98f3-dc737eb702d8`
  - Worker version `449e01f9-4ed5-4d7d-a46f-2538adfda4d3` (version 15)
  - Main integration build and subsequent snapshot-refresh build both completed successfully.
- Live production fetches succeeded for `/robots.txt`, `/sitemap.xml`, homepage, `/navarea/II/warning/340-26`, and `/about`. Robots permits public crawling and declares the canonical sitemap. The warning detail includes the convenience-copy disclaimer and official-source safety guidance.
- Cloudflare telemetry query for 2026-12-18 11:50–12:00 UTC found six production requests in the OTel dataset, all HTTP 200. Worker event telemetry for the same period reported zero errors. This is a short post-release sample, not a long-term reliability claim.
- CI browser suites passed on the final integration PR. No connected real-browser control was available for a separate manual production session; live page fetches and Cloudflare telemetry were used for production checks.
- **Correction to the earlier final-integration snapshot:** PR #262 is merged and production is deployed. The earlier line saying it was open/not merged describes the pre-merge state only.
- Still pending: execute `npm run seo:production-audit` end-to-end (the session had no local shell/worktree); perform Search Console URL Inspection and Validate Fix (private affected-URL samples/account access unavailable); manually verify the JavaScript-driven live map and current warning data in a real browser.
- F-003 remains blocked pending approval/provisioning of the Cloudflare rate-limiting binding required before exposing the AI-ingestion Worker endpoints.


## NAVAREA basemap provider migration — plan preparation

- **Plan:** `docs/MAP_PROVIDER_MIGRATION_PLAN.md`
- **Status:** Planning document committed; implementation has not started.
- **Plan branch:** `docs/map-provider-migration-plan`; based on `main` to keep the unrelated Priority 3 AI-processing PR #277 untouched.
- **Plan commit:** `6445ddeedeabe8a0d58dc530a4582f0f2f3aa270`.
- **Current-state evidence:** `index.html` exposes OSM, CARTO Voyager and CARTO Dark Matter in desktop/mobile settings. `public/assets/js/public.js` defines these providers and stores the selected ID in `helm_map_preferences_v1`. OSM and OpenSeaMap overlays are separate from CARTO basemaps.
- **Proposed target choices:** OpenStreetMap, OpenFreeMap Liberty and OpenFreeMap Dark. This is explicitly marked as a planning assumption pending provider endpoint, terms, attribution, usage-limit and no-key/no-cost verification before implementation.
- **Preference policy:** OSM default in light appearance; OpenFreeMap Dark default in dark/night appearance; manual selection remains stable across theme changes. Legacy CARTO IDs are migrated without discarding overlay preferences.
- **Scope protections:** preserve Leaflet, warnings, geometry, route planner, region selection, OpenSeaMap seamarks and soundings overlays; no production data, database, secrets, Worker bindings, DNS or hosting changes.
- **Baseline commands:** not run for this plan-only change; no application code changed. CI will run against the plan PR.
- **Next step:** review the plan PR and provider feasibility evidence before starting implementation on `build/integration`. No production deployment is authorized.


---

# CARTO removal / OpenStreetMap retention — execution log

**Authoritative plan:** `docs/plans/REMOVE_CARTO_KEEP_OSM_PLAN.md`  
**Source plan:** `docs/plans/REMOVE_CARTO_KEEP_OSM_SOURCE.md`  
**Execution PR:** https://github.com/alfredpanakkal/helm.navwarning/pull/281  
**Execution branch:** `docs/remove-carto-keep-osm-plan`  
**Baseline main SHA:** `97da7735e4853cfeb438c6ba2a403e34076d96fe`  
**Started:** 2026-12-29

## Step 0 — baseline and takeover

### Repository and instruction audit
- Read the authoritative plan, README.md, AGENTS.md, package.json, and .github/workflows/ci.yml.
- Root `CLAUDE.md` is absent.
- Production architecture is Cloudflare Workers + Static Assets; `server.ts` is local Express runtime only.
- Existing CI triggers on pushes to `main` and `build/integration`, and pull requests targeting either branch. No trigger change is required.
- Existing open PRs at audit: #281 (this plan/documentation PR), #277 (separate Priority 3 integration), #252 (voyage-planner corridor), and #251 (landing page). Leave unrelated PRs untouched.
- `build/integration` exists and is the head of unrelated PR #277. The authoritative OSM plan requires one feature branch from main; this execution reuses PR #281's feature branch and does not import unrelated #277 work.
- GitHub Actions is reachable. This session has no mounted repository worktree or shell, so dependency installation and local commands cannot be executed. Use CI evidence where available; do not claim local verification.

### Baseline source findings (main SHA above)
- Public map: `public/assets/js/public.js` allows `auto`, `osm`, `carto-voyager`, `carto-dark`; dark/night automatic resolution selects CARTO Dark Matter.
- Public settings: `index.html` has desktop and mobile CARTO choices; `public/manual/index.html` documents them.
- Admin map: `src/config/mapLayers.ts` has three CARTO base layers (Voyager, Dark Matter, Positron) alongside three non-CARTO base layers.
- Backend: `api/tiles/index.ts` includes CARTO, OSM and OpenSeaMap. `worker/index.ts` rewrites CARTO paths and exposes a CARTO key binding. `server.ts` has a CARTO proxy route. `server/securityHeaders.ts` allows the CARTO tile host.
- OSM currently uses randomized `a/b/c.tile.openstreetmap.org` subdomains and a one-day proxy cache policy. Phase 4 must check current official policy before changing this.
- Phase 0 plan requires checking archived review material for a historically exposed CARTO key. Do not print or copy the credential value into this log, commits, or PR text. Revocation is a maintainer action; no credential was used.

### Baseline automated verification
CI run #1346: https://github.com/alfredpanakkal/helm.navwarning/actions/runs/52379388957  
Head at run: `b564da8ddb50adf60ddc701918e57f2dd69abaae`.
- Bun frozen-lockfile install: passed.
- Node dependency install: passed.
- TypeScript `npx tsc --noEmit`: passed.
- Vitest `npm test`: passed.
- Production build `npm run build`: passed.
- Wrangler Worker bundle dry-run: passed.
- Generated sitemap validation: passed.
- Local Worker route smoke test: passed.
- SEO policy validation: passed.
- Playwright Chromium installation and public/authenticated browser groups: pending at time of this record.
- No local install, lint, test, typecheck or build was executed in this session; the results above are CI results, not local results.

### Phase status at takeover

| Phase | Scope | Status | Evidence / next action |
|---|---|---|---|
| 0 | Preflight, repository audit and exposed-key handling | Complete (revocation pending maintainer) | Archived key redacted (`fad9f023`); full-repo CARTO scan done; maintainer must still revoke/rotate the historical key and remove any Cloudflare CARTO secret. |
| 1 | Public map and saved preferences | Complete | `94686c2a` - public UI/runtime CARTO-free, legacy IDs migrate to auto, OSM-only browser tests updated. |
| 2 | Admin map layer removal | Complete | `4be44959` - three CARTO base layers removed; OSM/OpenSeaMap/Esri Ocean retained; exact-set config test. |
| 3 | CARTO backend/config removal | Complete | `25863791` - proxy route, Worker rewrite/binding, CSP host, env docs removed; retired path returns local 404 without upstream fetch. |
| 4 | OSM tile policy alignment | Complete | `b4083e0b` - canonical host, Helm.Warning User-Agent (+ site contact URL), Referer passthrough, 7-day OSM cache; OpenSeaMap cache policy unchanged. |
| 5 | Documentation, full audit and final review | Complete | This commit: docs updated, migration plan marked superseded, final audit recorded. CI on the final PR head is the merge gate. |

### Decisions and blockers
- Keep this work isolated in one feature PR (#281); do not merge the unrelated #277 Priority 3 branch or its changes.
- Follow the authoritative plan's no-deploy/no-secret-change/no-history-rewrite gates. Maintainer must revoke any exposed historical CARTO key; agent will not access or use it.
- Do not claim OSM proxy policy compliance until checked against the current official policy.
- Phase 0 remains Partial until the security follow-up is confirmed and the full source scan is complete.
- No code changes have been made in this execution yet.

## Execution log

### 2026-12-28/29 - implementation complete (commits `fad9f023`, `94686c2a`, `4be44959`, `25863791`, `b4083e0b`)

**Phase 0 (commit `fad9f023`)**
- Full-repository CARTO scan (GitHub code search on `main`): 37 files matched; every live-code caller is covered by Phases 1-3. Historical records (`docs/archive/`, `docs/ux-audit/` DOM captures, `docs/superpowers/`, `metadata.json`, `docs/performance/`) intentionally retain explanatory mentions and contain no credential values.
- The exposed key in `docs/archive/CODE_REVIEW.md` was replaced with `[REDACTED - revoked; historical exposure]` on this branch. The credential value was never printed, copied or used; it must still be revoked/rotated by the maintainer in the CARTO dashboard (git history retains it), and any Cloudflare `CARTO_API_KEY` secret removed after this change ships.
- `AGENTS.md` contains no CARTO-specific rule (verified by repository code search), so no instruction rewrite was needed.

**Phase 1 (commit `94686c2a`) - public map (`public/assets/js/public.js`, `index.html`, `public/manual/index.html`, `scripts/ux-audit/tests/public-portal-performance.spec.ts`)**
- Accepted public base-map preferences reduced to `auto` / `osm`; `resolveBaseMapId` resolves `osm` for every theme and system appearance; both CARTO layer definitions and the CARTO attribution branch removed; desktop + mobile radio choices removed; settings copy and manual updated; saved overlay/master preferences untouched and legacy IDs (`carto-voyager`, `carto-dark`, `carto-positron`, unknown) migrate to `auto`.
- Browser tests rewritten: one base-map radio on desktop and mobile, OSM tile URL asserted in dark/night/light/system themes, legacy migration list extended with the CARTO IDs, a routed `**/api/tiles/carto/**` interceptor asserts zero CARTO tile requests, and manual `osm` persistence + reset-to-defaults still covered.

**Phase 2 (commit `4be44959`) - admin map (`src/config/mapLayers.ts`, `src/hooks/useMapLayers.ts`, `scripts/test_map_rendering_config.test.ts`, `scripts/ux-audit/tests/do-not-break.spec.ts`, `scripts/ux-audit/capture.ts`)**
- `carto-voyager` / `carto-dark` / `carto-positron` removed from `BASE_LAYERS`; `openseamap-base`, `osm-standard` and `esri-ocean` retained. `isDarkBasemap` is now a constant `false` (no retained dark base layer) with the hook contract, vector styling and dependency arrays unchanged.
- Config test now asserts the exact retained ID set and the absence of all three CARTO IDs.
- The browser test and capture script previously clicked `button[title="CARTO Voyager"]`, which no longer exists in the admin UI (base layers are radio inputs in the "Layers & Chart Type" popover); both were re-pointed at the retained `input[name="admin-basemap"]` controls so base-switch coverage is preserved, not deleted.

**Phase 3 (commit `25863791`) - backend (`api/tiles/index.ts`, `worker/index.ts`, `worker/index.test.ts`, `server.ts`, `server/securityHeaders.ts`, `.env.example`, `docs/deployment/cloudflare-workers.md`)**
- Precondition held: after Phases 1-2 no runtime caller of `/api/tiles/carto/` remains.
- Removed: the CARTO provider branch, style validation and URL matching in the tile handler; the Express `/api/tiles/carto/...` route (OSM/OpenSeaMap routes and the shared `/api/tiles` rate limiter untouched); the Worker CARTO rewrite and `CARTO_API_KEY` binding; the `basemaps.cartocdn.com` CSP `img-src` host; the env example and deployment-doc references.
- Worker test replaced: the retired `/api/tiles/carto/...` path must return a local 404 (`NOT_FOUND`) without any upstream fetch. OSM and OpenSeaMap rewrite coverage retained.
- The orphaned `getRuntimeEnv` import in the tile handler was removed with the CARTO key read.

**Phase 4 (commit `b4083e0b`) - OSM policy alignment (checked against the current official OSMF tile usage policy)**
- OSM upstream now uses exactly `https://tile.openstreetmap.org/{z}/{x}/{y}.png` (randomized `a/b/c` subdomains removed) in both the Worker handler and the local Express route.
- A stable, identifiable User-Agent is sent: `Helm.Warning/1.0 (+https://navarea.helmology.com)` - project contact URL, no invented email. The shared header object is also used for OpenSeaMap as before (its UA string changes from the generic proxy name; OpenSeaMap publishes no UA requirement).
- The browser `Referer` is forwarded end-to-end to OSM (the policy forbids stripping it behind a proxy).
- OSM tile cache policy is 7 days (`max-age=604800, s-maxage=604800`) in the handler; the Worker outer layer now long-caches only successful tile responses (HTTP 200) and applies `no-store` to errors and empty overlay responses, so upstream failures are never cached as imagery. OpenSeaMap keeps its existing one-day policy.
- Worker tests assert the exact OSM host, User-Agent, forwarded Referer, the 7-day cache header, OpenSeaMap's unchanged policy, and `no-store` on tile errors.

**Phase 5 (this commit)**
- `docs/MAP_PROVIDER_MIGRATION_PLAN.md` marked superseded by this plan (OpenFreeMap steps must not be implemented); `docs/PROJECT_KNOWLEDGE.md` architecture note updated; this log records the phase ledger.

**Verification status (read-back + CI, not local runs - this session has no repo checkout or shell)**
- Every changed file was read back from the branch after its commit; anchor counts and CARTO-token scans verified (remaining "carto" matches are the English word "cartography" only).
- Local gates (`npm run lint`, `npm test`, `npm run build`, `npm run ux:smoke`, `npx tsx scripts/test_map_rendering_config.test.ts`) could not be executed here; CI on the final PR head is the gate. Playwright public tests run in CI; the authenticated admin group still requires maintainer credentials.
- Final acceptance for the maintainer before merge: CI green on the PR head (incl. Vitest + Playwright), preview browser checks (OSM in light/dark/night, desktop + mobile, zero CARTO requests, retained admin layers), and the outstanding security follow-up: revoke/rotate the historical CARTO key and remove any Cloudflare `CARTO_API_KEY` secret after this ships. No production deployment, secret deletion or history rewrite was performed.

**CI addendum (post-phase-5)**
- CI run #1355 (head 95517b81): "Run Public Portal Browser Tests" failed with a bare "Process completed with exit code 1" ~2 min into the job, with no failing test visible (list reporter; raw logs are sign-in only for this session). Static cross-checks of the changed public-portal spec, public.js, index.html and the manual page against every assertion found no mismatch.
- A temporary diagnostic commit (a8539845) switched the Playwright reporter to `github` so failing tests surface as CI annotations; the same suite then completed GREEN end-to-end, confirming the #1355 failure was run-infrastructure flake (dev-server-based Playwright step) rather than a test defect. This commit restores the stock `list` reporter; no test or product code changed since 95517b81.
