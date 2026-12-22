# Contributing to Git Light

Thanks for taking the time to contribute. Git Light is a local-first Tauri desktop
Git client: a Vue 3 renderer over a Rust backend that runs the user's own `git`
binary. Bug reports, translations, documentation fixes and focused code changes
are all welcome.

## Before you start

- **Scope matters.** Read [OUT_OF_SCOPE.md](OUT_OF_SCOPE.md) first — features such
  as OAuth sign-in, PR management and AI commit messages are intentionally out of
  scope. If you plan a substantial feature, open an issue describing the problem
  and the proposed approach before writing code.
- **Small changes get merged.** One PR should solve one problem. Avoid drive-by
  refactors, reformatting or dependency bumps mixed with a fix.
- **Security issues never go in a public issue or PR.** Follow
  [SECURITY.md](SECURITY.md) and use GitHub's private vulnerability reporting.

## Reporting bugs and suggesting features

Open a [GitHub issue](https://github.com/ftuyama/git-light/issues) with:

- Git Light version, OS and architecture
- Steps to reproduce, expected result and actual result
- The repository state that triggers it (or a minimal reproduction)
- Logs, screenshots or a screen recording where useful

For feature requests, describe the workflow you are trying to complete, not only
the UI you have in mind.

## Development setup

Requirements: Node.js 20+, Rust stable (via rustup), and Git on your `PATH`.

```bash
git clone https://github.com/ftuyama/git-light.git
cd git-light
npm install
npm run dev
```

`npm run dev` starts Vite on `:1420` plus the native Tauri window. To work on the
UI without the backend, use the generated mock repository:

```bash
VITE_USE_MOCK=true npm run dev
```

Full script reference, build/release steps and platform notes live in
[DEVELOPER.md](DEVELOPER.md). Stack and file layout live in
[ARCHITECTURE.md](ARCHITECTURE.md).

### Parallel work with worktrees

The root checkout stays on `main`; long-running or parallel changes live in
`worktrees/<branch>` (gitignored):

```bash
npm run wt:add -- graph-zoom --base main
cd worktrees/graph-zoom
npm install
```

Dependencies and `src-tauri/target/` are per worktree, and Vite is `strictPort`
on `:1420`, so only one Tauri dev window runs at a time. See
[DEVELOPER.md](DEVELOPER.md#parallel-checkouts-git-worktrees) for details.

## Workflow

1. Fork the repository and create a descriptive branch from `main`
   (for example `i18n-more-languages` or `graph-zoom`).
2. Make your change with tests and translations where they apply.
3. Run the checks below.
4. Open a pull request against `main` and describe what changed and how you
   verified it.

### Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/). Use a type,
an optional scope and an imperative subject:

```text
feat(graph): pin commit nodes when the column is squeezed
fix(diff): keep unwrapped lines scrollable in split view
test(i18n): fold locale variant cases into one table
docs(readme): add build instructions
chore(deps): bump notify to 9.0.0
```

Common types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`, `build`.
Keep commits reviewable; squash fixups before opening the PR.

## Checks before opening a pull request

Run the full local gate:

```bash
npm run check
```

It runs the TypeScript check, unit tests, the version-sync check, `clippy` and
`rustfmt --check`. Two extra gates depend on what you changed:

| Change | Also run |
|--------|----------|
| UI strings or translations | `npm run i18n:audit` |
| `site/` or a locale catalog | `npm run site:build`, then `npm run site:check` |

CI runs these gates on Linux and also compiles and tests the Rust path on Windows.
A pull request is ready to review when CI is green and the change is scoped to its
stated purpose.

## Code guidelines

Keep changes consistent with the surrounding code and optimize for the next
reader: the simplest implementation that satisfies the request, no speculative
abstractions, and no error handling for states that cannot occur.

### Frontend (Vue 3 + TypeScript)

- The renderer **never touches Git or the filesystem directly**; it calls typed
  wrappers in `src/lib/tauri/` backed by Rust commands.
- Shared contracts belong in `shared/` so the renderer and Rust parsers agree.
- Components render `$t('domain.key')`; non-component modules call `translate()`.
  Never hardcode user-visible strings — see
  [src/locales/GLOSSARY.md](src/locales/GLOSSARY.md).
- Dates go through `relativeTime()` / `fullTimestamp()` in `src/lib/format.ts`.
  Do not import `date-fns` in a component.
- Keep tests next to the code as `*.test.ts`.

### Backend (Rust)

- New Tauri commands go in a dedicated module, are registered in
  `generate_handler!` in `src-tauri/src/main.rs`, and get a typed wrapper in
  `src/lib/tauri/`.
- Return `Result<T, GitError>` (`git::GitError`) rather than a bare `String`.
- **Never** interpolate paths or repository data into a shell command. Spawn Git
  with argv arrays and validate paths against the opened repository
  (`validate_repo` in Rust, `assertPathInsideRepo` in TypeScript).
- Rust tests live in `#[cfg(test)]` in the same module.

### Translations

Adding UI copy, a new domain key or an entire locale has a defined process:
see [Translations](DEVELOPER.md#translations-i18n) in the developer guide.
`src/locales/parity.test.ts` fails when a locale misses a key, ships an empty
value, drops a placeholder or uses the wrong number of plural forms, so a
translation is not complete until every catalog is updated.

## Generated files

Do not edit these by hand:

- `docs/` — rendered from `site/` by `npm run site:build`
- `src-tauri/gen/`, `src-tauri/target/`, `src-tauri/icons/`
- `dist/`, `out/`, `node_modules/`, `worktrees/`

Version numbers are edited only in `package.json`, then propagated with
`npm run sync-version`. See [DEVELOPER.md](DEVELOPER.md#creating-a-release).

## Pull request review

- Explain the user-visible behavior change and include screenshots or a short
  recording for UI work.
- List the commands you ran and anything you could not verify on your platform.
- Call out follow-ups instead of expanding the PR.
- Do not commit secrets, signing certificates or machine-specific paths.

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).

## Questions

Open an [issue](https://github.com/ftuyama/git-light/issues) for questions about
the codebase. Security reports follow [SECURITY.md](SECURITY.md).
