---
description: Commit the work, open a PR, get CI green, then merge it
---

# Feature PR — commit, open, green, merge

Take the current branch's work all the way to `main`: commit pending changes, open a GitHub PR, fix CI until it passes, then merge.

`main` has **no branch protection and no required checks**, so auto-merge (`gh pr merge --auto`) would merge before CI finishes. Never use it — poll the checks yourself.

## Input

- **`$ARGUMENTS`** (optional): PR title. If empty, derive one from the branch name and commits.
- Optional hints: `--base <ref>` (default `main`), `--draft` (open as draft, stop before merging).

## Standing defaults (already answered — do not ask again)

- **Work sitting on `main`**: create a feature branch at `HEAD` (`feat/<topic>` derived from the commits), then move local `main` back to `origin/main` (`git branch -f main origin/main`). Carry **all** of the branch's unpushed commits; never push `main`.
- **PR scope**: one PR for every commit on the branch. Do not split into a series unless the user asks.

Only ask when the remaining preflight checks fail, or when the tree holds changes that no coherent commit message could describe.

## Phase 1 — Preflight

```bash
git status --short
git branch --show-current
git log --oneline origin/main..HEAD
gh auth status
```

Stop and ask if:

- the current branch is `main`/`master` — work belongs on a feature branch;
- the tree has unrelated half-finished changes the commit message cannot honestly describe;
- `gh auth status` fails.

## Phase 2 — Commit the work

1. Review `git diff` and `git status`. Stage everything that belongs to the feature: `git add -A` (respects `.gitignore`).
2. If nothing is staged, skip to Phase 3.
3. Commit with a Conventional Commit subject (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`), imperative, ≤72 chars, body only when the why is not obvious. HEREDOC for multi-line messages.
4. Never `--no-verify`, never amend or force-push unless the user asks.

## Phase 3 — Verify locally (mirrors `ci.yml`)

Run the same gates CI runs, so the PR starts green instead of burning a CI cycle:

```bash
npm run typecheck
npm run test
npm run i18n:audit
npm run site:check
npm run sync-version -- --check
cargo fmt --manifest-path src-tauri/Cargo.toml --check
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
```

Fix every failure and commit the fixes before pushing. Do not push a tree that fails these locally.

## Phase 4 — Push and open the PR

1. Rebase on the latest base if needed:

```bash
git fetch origin
git rebase origin/main
```

2. Push the branch: `git push -u origin HEAD`.
3. Open the PR (skip if one already exists for the branch — check with `gh pr view`):

```bash
gh pr create --base main --title "<title>" --body-file - <<'EOF'
## Summary

<1-3 bullets: what changed and why>

## Test plan

- [ ] `npm run check`
- [ ] <manual verification of the touched flow>

Closes #<issue>   # only if the branch references one
EOF
```

Keep the body factual and derived from the actual diff. If the UI changed visibly, note it.

4. Report the PR URL, then continue.

## Phase 5 — Wait for CI

CI (`.github/workflows/ci.yml`) runs two jobs: `test` (Linux) and `test-windows` — both must pass.

```bash
gh pr checks <number> --watch --interval 30
gh pr view <number> --json statusCheckRollup,mergeStateStatus
```

Wait for every check to reach `SUCCESS` / `SKIPPED`. If a check is queued or pending, keep waiting — do not merge early.

## Phase 6 — Fix failures

When a check fails:

1. Read the failure, not the summary: `gh run view <run-id> --log-failed`.
2. Reproduce locally with the same command from Phase 3 (`test-windows` failures usually still reproduce on macOS — if they are Windows-only, reason from the log).
3. Fix the cause, not the symptom. Do not disable a test, loosen an assertion, or add `continue-on-error` to make CI green.
4. Re-run the affected local gates, commit (`fix: …`), push, and return to Phase 5.
5. After **3 failed rounds**, stop and report the failing job, the root cause so far, and options — do not merge.

## Phase 7 — Merge

Only when every check is green and the PR is mergeable:

```bash
gh pr view <number> --json mergeable,mergeStateStatus,statusCheckRollup
gh pr merge <number> --squash --delete-branch
```

- Use `--squash` unless the user asks otherwise; the branch is deleted after merge.
- If the merge is blocked by a conflict, rebase on `origin/main`, push, and wait for CI again.
- Never enable auto-merge.

After merging: `git checkout main && git pull --ff-only`, and confirm the merge landed with `git log --oneline -1`.

## Constraints

- Never merge while checks are pending or failing, and never bypass a failing gate.
- Never force-push `main`, never push directly to `main`.
- Do not edit version numbers, tags, or create releases — that is `/release`.
- Stop and ask before merging if the PR changes something outside the feature's scope.

## Response checklist

- [ ] Branch is not `main`; pending work committed with a Conventional Commit message
- [ ] Local CI gates pass (`typecheck`, `test`, `i18n:audit`, `site:check`, `sync-version --check`, `cargo fmt --check`, `build`, `cargo test`, `cargo clippy`)
- [ ] Branch pushed; PR opened (or existing PR reused) with URL reported
- [ ] `test` and `test-windows` checks green; any failures fixed at the cause, not suppressed
- [ ] PR squashed and merged, branch deleted, local `main` fast-forwarded
- [ ] Summary returned: PR number/URL, commits, checks, merge commit
