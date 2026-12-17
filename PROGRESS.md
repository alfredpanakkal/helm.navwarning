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
