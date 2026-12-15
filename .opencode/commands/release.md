---
description: Bump version, verify, commit, and tag a release
---

# Release — version bump, commit & tag

Bump the semver in `package.json`, verify the tree, commit all pending changes, and create an annotated git tag.

## Phase 1 — Refresh screenshots (only if the UI changed)

`docs/screenshot.png` is the hero image shared by `README.md` and the landing page; both also embed the gallery in `docs/screenshots/`. Refresh them **only when the application changed visually since the last release** (layout, styling, panels, copy shown in the views below). For release-only changes such as version bumps, translations of strings not in these views, docs, CI or dependency updates, keep the existing assets untouched.

If a refresh is needed, regenerate **every** asset so the set stays consistent:

1. Run the mock UI with the AwesomeShop repo so every capture is reproducible:

   ```bash
   VITE_USE_MOCK=true npx vite --port 1421 --strictPort
   ```

2. Open <http://localhost:1421> at **1440×900** with a dark color scheme and expand the left sidebar (`Expand left panel`). The footer shows the `package.json` version, so run Phase 2 first and restart Vite before capturing — otherwise the screenshots keep the previous release number.
3. Capture the seven views and overwrite these exact paths:

   | File | View / actions |
   |------|----------------|
   | `docs/screenshot.png` | Main repository view — sidebar, commit graph, working tree, commit box |
   | `docs/screenshots/diff-viewer.png` | Click `docs/elliptical.ts` in the working tree — diff with hunks and stage actions |
   | `docs/screenshots/conflict-view.png` | Open <http://localhost:1421/?mock=conflict> and click `src/features/payment/checkout.ts` under Conflicts |
   | `docs/screenshots/blame-view.png` | Click `docs/elliptical.ts`, then click **Blame** in the diff header |
   | `docs/screenshots/search.png` | Search (`Cmd/Ctrl+Shift+F`), type `payment`, press Enter, wait for file results |
   | `docs/screenshots/command-palette.png` | Command palette (`Cmd/Ctrl+K`) over the main view |
   | `docs/screenshots/settings.png` | Settings → Appearance, showing the palette grid |

   Do not add, rename or remove gallery files — `README.md` links these paths. Do not screenshot browser-only placeholders such as the terminal panel, which says it is available only in the desktop app.

   Capture notes:
   - `?mock=conflict` loads AwesomeShop in a conflicted merge (payloads in `src/data/mockConflict.ts`); blame comes from `src/data/mockBlame.ts`.
   - Clicking a file to open the diff collapses the sidebar to a rail, and that state persists across reloads — re-expand with `Expand left panel` before the search and command-palette captures.
   - Settings opens directly on Appearance; select the `Default` theme so the palette grid matches the previous set.
   - Use an isolated browser context (headless Brave). Do not clear or reuse the user's Brave profile; if the shared headless MCP profile is locked, launch a separate Playwright context pointing at the Brave binary.

4. If the visible UI changed, sync the `README.md` hero caption and gallery captions, plus the `hero.screenshotTitle`, `hero.screenshotAlt` and `gallery.*` keys in every `site/locales/*.json`, then run `npm run site:build`.

Run `/update-docs` first if other documentation is not yet synced with the codebase. Screenshots are only part of the release when the visible UI changed.

## Input

- **`$ARGUMENTS`** (optional): bump type, `auto`, or explicit version.
  - `auto` (default) — infer the bump from the changes since the last `v*` tag (see Phase 2)
  - `patch` — `0.1.0` → `0.1.1`
  - `minor` — `0.1.0` → `0.2.0`
  - `major` — `0.1.0` → `1.0.0`
  - explicit semver — e.g. `0.2.0` (use as-is)
- If no argument, default to **auto**.

## Phase 2 — Bump version

1. Read the current version from `package.json`.
2. List existing tags locally and on the remote to avoid collisions:

```bash
git tag -l 'v*'
git ls-remote --tags origin 'v*'
```
3. Determine the bump type. With `$ARGUMENTS` set to `patch`, `minor`, `major` or an explicit semver, use it as-is. With `auto` (default), inspect every commit since the last `v*` tag:

```bash
git describe --tags --abbrev=0 --match 'v*'
git log --format='%s%n%b%n---' "$(git describe --tags --abbrev=0 --match 'v*')..HEAD"
```

   Pick the highest bump that any change justifies, following
   [Conventional Commits](https://www.conventionalcommits.org/):

   | Signal in the range | Bump |
   |---------------------|------|
   | Subject with `!` before `:` (`feat(api)!: …`, `fix!: …`) or a `BREAKING CHANGE:` footer | **major** |
   | Any `feat:` / `feat(scope):` commit | **minor** |
   | Any other commit (`fix`, `perf`, `refactor`, `chore`, `build`, `ci`, `docs`, `style`, `test`, `revert`) | **patch** |

   - The range starts after the last release tag, so `Release vX.Y.Z` commits never influence the result. If the last tag is not an ancestor of `HEAD` (e.g. a tag on another branch), fall back to `git log` of the commits not on any tag (`git log --format='%s' --not $(git tag -l 'v*')`) and say so.
   - Uncommitted work is not classified by type. If the range has no `feat`/breaking signal but `git status` shows pending changes, treat it as at least **patch**.
   - If the range is empty and there is nothing to commit, stop — there is nothing to release.
   - State the decision before bumping: the last tag, the commit types found, the chosen bump, and the resulting version. For example: `v1.4.9 → v1.5.0 (minor): 3 feat, 1 chore since v1.4.9`.
   - Prefer a higher bump when a change is ambiguous (mixing features and fixes is minor; a breaking change anywhere is major).
   - An explicit `$ARGUMENTS` type always wins; inference only runs for `auto` or when no argument is given.

4. Update `"version"` in `package.json` only (source of truth).
5. Sync all other version markers from `package.json` via [`scripts/sync-version.mjs`](../../scripts/sync-version.mjs):

```bash
npm run sync-version
```

This updates:
- `package-lock.json` — top-level `"version"` and `"packages".""`
- `site/index.html` / `site/locales/*.json` — `{{version}}` tokens (hero badge and footer); `sync-version` rebuilds the generated pages
- `docs/index.html`, `docs/<locale>/index.html`, `docs/sitemap.xml` — regenerated from `site/`
- `docs/llms.txt` — `Current version:` line in Key facts
- `docs/llms-full.txt` — `Version:` line near the top
- `src-tauri/Cargo.toml` — `[package] version`
- `src-tauri/tauri.conf.json` — top-level `version`

`src-tauri/Cargo.lock` is not touched by the script: `cargo clippy` / `cargo check` rewrites its `[[package]]` version entry on the next Rust run, so stage it with the release commit.

The app reads `package.json` at build time via `shared/app/metadata.ts` — no other source files need manual version edits.

To verify without writing files:

```bash
npm run sync-version -- --check
```

## Phase 3 — Verify

Run before committing:

```bash
npm run typecheck
npm run test
npm run build
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo fmt --manifest-path src-tauri/Cargo.toml --check
npm run sync-version -- --check
```

`npm run build` is the production Vite build (`vite build`); the Rust side is compiled by `cargo clippy`. `cargo fmt` needs `--manifest-path src-tauri/Cargo.toml` when run from the repo root — a bare `cargo fmt --check` fails to find `Cargo.toml`. Fix any failures before proceeding. Do not tag a broken tree.

## Phase 4 — Commit and tag

1. Review `git status` — the release commit must include **all** pending source, test, and doc changes, not just the files touched in this command.
2. Stage everything for the release:

```bash
git add -A
```

`git add -A` respects `.gitignore` (skips `out/`, `node_modules/`, etc.). Do **not** hand-pick only docs or version files.

3. Confirm the index with `git diff --cached --stat`. If nothing is staged, stop — do not create an empty commit.
4. Commit with:

```
Release vX.Y.Z

<1-3 sentence summary of what changed since last release>
```

Use a HEREDOC for the commit message. Run `git log` since the last `v*` tag (or since repo start if no tags) to draft the summary.

5. Create an annotated tag:

```bash
git tag -a vX.Y.Z -m "Release vX.Y.Z"
```

6. Run `git status` and `git log -1 --decorate` to confirm commit + tag. Working tree should be clean (or only contain intentionally ignored/untracked artifacts).

**Do not push** unless the user explicitly asks.

## Constraints

- Never skip pre-commit hooks (`--no-verify`).
- Never force-push or amend unless the user explicitly requests it.
- Never update git config.
- Stage all existing pending changes for the release commit.
- If a tag `vX.Y.Z` already exists, stop and ask the user how to proceed.

## Response checklist

- [ ] Screenshots at 1440×900 refreshed **only if the UI changed visually** (`docs/screenshot.png` + all four gallery assets, captured after the version bump so the footer shows the new version; README captions and landing page alt/titlebar/gallery copy synced alongside); otherwise the existing assets are kept
- [ ] Bump type inferred from the commits since the last tag (or taken from `$ARGUMENTS`) and reported before bumping
- [ ] Version bumped in `package.json`
- [ ] `npm run sync-version` run (`package-lock.json`, `docs/llms.txt`, `docs/llms-full.txt`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` match; `docs/` site + sitemap regenerated; `src-tauri/Cargo.lock` staged)
- [ ] `npm run typecheck`, `npm run test`, `npm run build`, `cargo clippy`, `cargo fmt --check` pass
- [ ] All pending changes staged (`git add -A`) and included in release commit
- [ ] Commit created with release message
- [ ] Annotated tag `vX.Y.Z` created
- [ ] Summary returned: old → new version, files changed, tag name, reminder to `git push && git push --tags` when ready
