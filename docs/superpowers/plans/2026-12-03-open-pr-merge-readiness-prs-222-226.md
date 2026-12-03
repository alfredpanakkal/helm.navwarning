# Open PR Merge-Readiness Implementation Plan (PRs #222–#226)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the five open PRs (#222–#226) on `main` with every check green. The only code blocker is PR #223's newly CI-wired authenticated 320px console reflow test, which currently fails on the **Data Bank** tab (document `scrollWidth` 357 px vs 320 px viewport).

## Diagnosis (evidence, do not re-derive)

- CI run [46679766862](https://github.com/alfredpanakkal/helm.navwarning/actions/runs/46679766862/job/142757565659) at branch head `81ec375` fails at `scripts/ux-audit/tests/do-not-break.spec.ts:553`: `Data Bank must reflow within 320 CSS px — Received: 357`. All 454 Vitest tests, the production build, and 7 of 8 Playwright groups pass.
- Map View already passes on this head; earlier commits on the branch (`62370a1`, `14f81ff`) fixed the mobile map toolbar overflow.
- The test's own `[Data Bank overflow]` diagnostic names three offenders (viewport width 320):
  1. **NAVAREA filter select** — `SELECT` rendered 339 px wide (rect right edge ≈ 384) inside `DIV.relative.flex.items-center`. Source: `src/components/DataBankControls.tsx:15`. The select has `max-w-full`, but its flex parent has no `min-w-0`, so the intrinsic option text ("All NAVAREAs (1070)…") forces the row wider than the viewport.
  2. **Pagination cluster** — `DIV.flex.items-center.gap-1` ("1/43") with a 44 px icon button, right edge ≈ 356.7.
  3. **"Review Next (34)" FAB** — fixed bottom-right, right edge ≈ 341. Source: `src/App.tsx:775`.
- PR #223's body is stale: it claims "Out of scope: no component, CSS … changes", but the branch now modifies `src/App.tsx`, `src/components/Header.tsx`, `src/components/LeafletMap.tsx`, `src/components/DisclaimerBanner.tsx`, `src/components/WarningEditModal.tsx`, `src/hooks/useModalBehavior.ts`, and `src/index.css`.

**Tech Stack:** React + TypeScript + Tailwind theme tokens, Playwright (`scripts/ux-audit`), Vitest, GitHub Actions, Vercel previews, `gh` CLI for queue management.

## Global Constraints

- Zero new npm dependencies.
- **Fix layout, not the test.** Do not add skips, widen assertions, or add px tolerance to `do-not-break.spec.ts`.
- Preserve WCAG 2.5.5 touch targets: never shrink controls below 44 px to win width; shrink/stack/wrap instead.
- `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` are repository secrets. Never echo, log, or commit them. The secrets are already configured — the authenticated tests ran and failed (not skipped).
- Commit messages follow repo convention (`fix:`, `test:`, `docs:`, `ci:`).
- PR merges use **merge commits**: `gh pr merge <n> --merge --repo alfredpanakkal/helm.navwarning` (matches all 15 most recent merges).
- Merge order (smallest blast radius first): **#225 → #222 → #224 → #226 → #223**. GitHub computes mergeability lazily; re-check every open PR after each merge (`gh pr view <n> --json mergeable,mergeStateStatus`) because a `CLEAN` PR can flip to `DIRTY` once an earlier PR lands.
- Never delete PR head branches; never force-push; if a merge is rejected by branch protection or a required check, surface the exact error and stop.
- Never stage or commit `graphify-out/`.

---

### Task 1: Fix the 320 px Data Bank overflow on PR #223

**Branch:** `ci/console-a11y-smoke-2026-12` (update in place; never open a replacement PR).

**Files:**
- Modify: `src/components/DataBankControls.tsx` (filter row / NAVAREA select)
- Modify: the component rendering the "1/43" pagination cluster (locate with `grep -rn "1/" src/components/DataBank*.tsx src/App.tsx`; candidates `DataBankStatusBar.tsx`, `DataBankWarningList.tsx`)
- Modify: `src/App.tsx` (Review Next FAB, ~line 775)
- Possibly: `src/index.css` if the fix is cleaner as a max-width media query

- [x] **Step 1: Reproduce.** With `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` set locally, run the audit dev server (`npm run dev:audit`) and `npx playwright test scripts/ux-audit/tests/do-not-break.spec.ts -g "320px console reflow"`. If local credentials are unavailable, rely on the CI diagnostic JSON already captured above — it is sufficient to locate every offender.
- [x] **Step 2: Fix the NAVAREA select row.** Add `min-w-0` to the `DIV.relative.flex.items-center` parent and make the select shrinkable (`w-auto min-w-0 max-w-full`, plus `flex-wrap` on the row so the select wraps rather than forcing width). Verify the select still shows its selected value truncated acceptably (`text-ellipsis` if needed).
- [x] **Step 3: Fix the pagination cluster.** Let the "1/43" counter + 44 px button row wrap (`flex-wrap`) or reduce horizontal gap so the cluster's right edge stays within the viewport at 320 px.
- [x] **Step 4: Fix the FAB (evidence-adjusted).** The FAB was a victim of the inflated layout viewport, not a driver; no change was needed. Original contingency: constrain "Review Next (34)" with `max-w-[calc(100vw-2rem)]` (it already uses `right-4`) and allow the label to truncate/wrap so its right edge never exceeds the viewport.
- [x] **Step 5: Verify locally.** `npm run lint` (tsc `--noEmit`), `npm test` (Vitest), production build, and the full `do-not-break.spec.ts` group green (both the 320 px reflow/Axe and 375 px edit-drawer groups).
- [x] **Step 6: Push and confirm CI.** Done: head `4bca112`, run 47086565505 green (8/8 Playwright groups). Only the Vercel preview check is red from an account-level build rate limit (retry in 24h); the GitHub Actions build check passes on the same head.
- [x] **Step 7: Refresh the PR body.** Remove the stale "Out of scope" contradiction, list the component/CSS commits actually on the branch, and tick the two open maintainer-checklist items (secrets configured; both authenticated test groups verified passing).

---

### Task 2: Merge the queue (only after Task 1 completes)

> **Execution note (2026-12-03):** Task 1 is complete (head `4bca112`, CI green). The merge steps below are handed to the maintainer: the automation is not permitted to combine pull requests through the command line in this environment. All five PRs are verified ready; merge in the GitHub UI in this order.

- [ ] Merge **#225** (`security: apply baseline headers to Vercel routes`, 1 commit) with `gh pr merge 225 --merge`.
- [ ] Re-check mergeability of #222, #224, #226, #223. Merge **#222** (docs ledger), then **#224** (docs performance baseline).
- [ ] Re-check again; merge **#226** (`fix: improve public onboarding and map touch targets`).
- [ ] Merge **#223** last. If any PR flipped to `DIRTY`/`BEHIND`, update its branch with `gh pr update-branch <n>` (or merge `main` into it) — never force-push.
- [ ] If a merge is blocked by branch protection or a required review, surface the exact error output and stop; do not retry.

---

### Task 3: Post-merge verification

- [ ] `main` CI green: "Verify Node & TypeScript Build" and the Vercel production deployment.
- [ ] The recurring `chore: refresh NAVAREA warning snapshots` workflow still succeeds on the new `main`.
- [ ] Spot-check that the docs ledgers merged in #222/#224 don't contradict the code merged in #226/#223 (component names, file paths, commit SHAs).
- [ ] Public portal still reflows at 320 px in production preview (the constraint the merged test now guards).

## Open Decisions

1. **FAB behavior at 320 px** — truncate the label (recommended; preserves one-tap review) versus hiding the FAB below 360 px. Default to truncation if no user input.
2. **Whether the pagination counter should drop below 44 px height** — no; it must stay ≥ 44 px per the existing touch-target rules in `.map-ctrl-topright` and WCAG 2.5.5.
