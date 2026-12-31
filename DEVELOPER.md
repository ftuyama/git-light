# Developer guide

**Requirements:** Node.js 20+, Rust stable (via rustup) with `cargo`, and Git on your `PATH`.

## Build from source

```bash
git clone https://github.com/ftuyama/git-light.git
cd git-light
npm install
npm run dev
```

`npm run dev` = `tauri dev` (Vite on :1420 + native window).

## Mock data mode (browser or UI only)

Run the generated AwesomeShop mock data without the Rust backend:

```bash
VITE_USE_MOCK=true npm run dev:tauri
```

Open <http://localhost:1420>. `VITE_USE_MOCK=true npm run dev` opens the Tauri
window on the same mock data instead.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Tauri dev window + Vite dev server |
| `npm run dev:tauri` | Vite only in Tauri mode (no native window) |
| `npm run build` | Frontend-only production build (`dist/`, web preview) |
| `npm run build:tauri` | Same as `build`; Tauri calls it through `beforeBuildCommand` |
| `npm run dist:tauri` | Full Tauri bundle (`tauri build`) |
| `npm run icons` | Regenerate app icons (`src-tauri/icons/`) from `docs/icon.svg` via the [icon manifest](src-tauri/app-icon.json) |
| `npm run preview` | Preview production build |
| `npm run site` | Serve the generated website (`docs/`, GitHub Pages source) at http://localhost:4173 with Python's `http.server` |
| `npm run site:build` | Render `site/*.html` + `site/partials/*.html` + `site/locales/*.json` into `docs/` (all locales, sitemap) |
| `npm run site:check` | Fail when the generated website is stale or a locale catalog has missing/extra/empty keys |
| `npm run typecheck` | TypeScript check |
| `npm run i18n:audit` | Fail when new hardcoded UI strings appear (see [Translations](#translations-i18n)) |
| `npm run test` | Unit tests (graph layout, Git bridge, i18n parity, shared contracts) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run sync-version` | Propagate the `package.json` version to the lockfile, Tauri config, docs, then rebuild the site |
| `npm run rust:check` | `cargo check` (Tauri backend) |
| `npm run rust:clippy` | `cargo clippy -- -D warnings` |
| `npm run rust:fmt` | `cargo fmt` |
| `npm run rust:fmt:check` | `cargo fmt --check` |
| `npm run rust:test` | `cargo test` |
| `npm run check` | `typecheck` + `test` + `sync-version --check` + `clippy` + `fmt:check` |
| `npm run wt:add -- <name>` | Create branch `<name>` checked out at `worktrees/<name>` |
| `npm run wt:ls` | List worktrees |
| `npm run wt:rm -- <name>` | Remove `worktrees/<name>` (keeps the branch) |
| `npm run wt:prune` | Drop stale worktree metadata |

## Parallel checkouts (git worktrees)

Worktrees live in `worktrees/` at the repo root (gitignored); the root checkout stays on `main` and each worktree owns one branch.

```bash
npm run wt:add -- graph-zoom --base main   # branch + worktrees/graph-zoom
cd worktrees/graph-zoom
npm install
npm run dev
```

Notes:

- `node_modules` and `src-tauri/target/` are per worktree; the first Rust build in a new worktree is a full rebuild. Do not share `CARGO_TARGET_DIR` between concurrently built worktrees.
- Vite is `strictPort` on `:1420`, so only one `npm run dev` (Tauri window) runs at a time. For a second worktree use `VITE_USE_MOCK=true npx vite --port 1421` (UI-only) or `npx tauri dev --config '{"build":{"devUrl":"http://localhost:1421"}}'`.
- `npm run wt:rm -- <name> --delete-branch` also deletes the branch with `git branch -d`; unmerged branches are left in place.

## Translations (i18n)

The UI ships in English (`en`), Brazilian Portuguese (`pt-BR`), European
Portuguese (`pt-PT`), Simplified Chinese (`zh-CN`), Traditional Chinese
(`zh-TW`), Spanish (`es`), French (`fr`), German (`de`), Japanese (`ja`),
Italian (`it`), Korean (`ko`), Russian (`ru`), Turkish (`tr`), Polish (`pl`),
Dutch (`nl`), Indonesian (`id`), Vietnamese (`vi`), Ukrainian (`uk`), Czech
(`cs`), Swedish (`sv`), Arabic (`ar`), Hindi (`hi`), Persian (`fa`), Hebrew
(`he`), Thai (`th`), Greek (`el`), Romanian (`ro`), Hungarian (`hu`), Danish
(`da`), Finnish (`fi`), Norwegian Bokmål (`nb`), Bulgarian (`bg`), Catalan
(`ca`), Croatian (`hr`), Serbian (`sr`), Slovak (`sk`), Bengali (`bn`) and Malay
(`ms`) through `vue-i18n` in Composition API mode. The language is a normal preference; when
unset the app follows the OS locale (`plugin-os`), then the browser locale, then
English. Bare `pt` and Brazilian variants select `pt-BR`; `pt-PT` and the
European-standard variants (Angola, Mozambique, Cape Verde, Guinea-Bissau,
São Tomé and Príncipe, Timor-Leste, Macau) select `pt-PT`.

- Messages live in `src/locales/<locale>/<domain>.json`, one file per feature
  domain, so a feature can be translated without touching the others.
- Components use `$t('domain.key')` (global injection, no import needed). Plain
  TS — stores, native menus, toasts — calls `translate('domain.key', params)`
  from `src/locales`.
- Dates go through `relativeTime()` / `fullTimestamp()` in `src/lib/format.ts`;
  never import `date-fns` in a component.
- `src/locales/GLOSSARY.md` has the terminology table and the rules for adding
  strings. Read it before inventing a key.
- `npm run test` runs `src/locales/parity.test.ts`, which fails when a locale
  misses a key, ships an empty value, drops a placeholder or uses the wrong
  number of plural forms.
- `npm run i18n:audit` counts user-visible literals still hardcoded in Vue
  templates and fails when the count grows past `scripts/i18n-baseline.json`.
  After a translation pass, refresh it with `node scripts/i18n-audit.mjs --update`.

Adding a language: copy `src/locales/en/` to `src/locales/<code>/`, add the code
to `APP_LOCALES` in `src/lib/locales.ts`, add its native label to
`LOCALE_LABELS`, add its BCP-47 prefixes to `normalizeLocale()` in the same file,
add its `date-fns` locale to `DATE_FNS_LOCALES` in `src/lib/format.ts`, and add
the language names to the `language` keywords in
`src/features/settings/settingsSearch.ts`. Languages without plural forms (ja,
ko, zh-CN, zh-TW, th, id, vi, ms, hu for count phrases after numerals) use a
single form instead of `singular | plural`. Russian, Polish, Ukrainian and Czech
use three (`one | few | many`); Croatian and Serbian use three
(`one | few | other`); Slovak uses four (`one | few | many | other`); Hebrew
uses three (`one | two | other`); Romanian uses three (`one | few | other`);
Bengali uses two (`one | other`, with “one” for 0 and 1); Arabic uses six
(`zero | one | two | few | many | other`). French has two forms but treats 0 as
singular. Add a `PLURAL_CATEGORY_ORDER` entry in `src/locales/index.ts` when
either the form count or the category boundaries differ from English.
Right-to-left locales go in `RTL_LOCALES` in `src/lib/locales.ts`. Norwegian
ships Bokmål (`nb`) and also matches the bare `no` macrolanguage; `nn` (Nynorsk)
is not covered. Serbian ships in Cyrillic and matches `sr-*` tags including
`sr-Latn`.

## Website

The GitHub Pages landing pages are localized statically, one page per locale:

- `site/index.html` (home), `site/gitkraken-alternative.html` and
  `site/free-git-client.html` are the templates. Copy uses `{{t:key}}` (HTML),
  `{{a:key}}` (attribute-escaped) and `{{j:key}}` (JSON-LD) tokens;
  subpages resolve keys against their `landing.<page>` namespace first and
  fall back to shared root keys. `{{version}}`, `{{lang}}`, `{{basePath}}`,
  `{{homeUrl}}`, `{{baseUrl}}`, `{{pageUrl}}` and `{{ogLocale}}` are filled
  from `package.json` and `site/site.config.json`. Shared markup lives in
  `site/partials/` (head/JSON-LD, header, hero, compare table, FAQ, install
  section, footer) and is pulled in with `<!-- site:include:name.html -->`;
  `site/site.css` and `site/site.js` are injected via `<!-- site:css -->` and
  `<!-- site:script -->`. The header nav links come from each page's `nav`
  entry in `scripts/build-site.mjs`.
- `site/locales/<code>.json` holds the copy. Keys mirror the app glossary
  (see [src/locales/GLOSSARY.md](src/locales/GLOSSARY.md)); values may contain
  the same inline tags as the English source (`<strong>`, `<code>`, `<a>`).
  `seo.faq` feeds both the visible FAQ and the `FAQPage` JSON-LD,
  `compare.rows` renders the comparison table, and `landing` holds the two
  alternative pages (`landing.features`, `landing.gitkrakenAlt`,
  `landing.freeClient`; the account-free page reuses a subset of `seo.faq`).
- `npm run site:build` writes `docs/index.html`, `docs/<code>/index.html`,
  `docs/gitkraken-alternative/index.html`,
  `docs/<code>/gitkraken-alternative/index.html`,
  `docs/free-git-client/index.html`, `docs/<code>/free-git-client/index.html`
  and `docs/sitemap.xml` with per-page `hreflang` clusters. Commit the
  generated files: GitHub Pages serves `docs/` directly.
- `npm run site:check` runs in CI and fails on stale output or catalog drift.
- Adding a locale: copy `site/locales/en.json`, translate it, add the entry to
  `locales` in `site/site.config.json` (code, native label, `htmlLang`,
  `ogLocale`), then run `npm run site:build`.

## Architecture

Architecture, stack, and extension points are documented in **[ARCHITECTURE.md](ARCHITECTURE.md)**.

## Creating a release

Releases are versioned with git tags (`v*`). Pushing a tag triggers GitHub Actions to build installers for **macOS, Windows, and Linux** and attach them to a [GitHub Release](https://github.com/ftuyama/git-light/releases).

### Overview

```text
1. Update docs & bump version in package.json
2. Run checks
3. Commit → tag vX.Y.Z → push commit + tag
4. CI builds macOS .dmg, Windows .exe, Linux .AppImage + .deb and publishes the release
```

The packaged app checks for updates by comparing its version against the latest GitHub release tag. Users can also check manually via **Git Light → Check for Updates…** in the menu bar.

### 1. Prepare the release

Before bumping the version:

1. **Sync documentation** so it matches the current codebase:
   - [README.md](README.md) — feature table, install notes
   - [ARCHITECTURE.md](ARCHITECTURE.md) — stack versions, file layout
   - [site/index.html](site/index.html) + [site/partials/](site/partials/) — landing-page templates and shared partials; copy lives in [site/locales/](site/locales/) (English is the source of truth). `docs/index.html`, `docs/<locale>/`, the `gitkraken-alternative/` and `free-git-client/` pages and `docs/sitemap.xml` are generated by `npm run site:build` — never edit them by hand
   - [docs/llms.txt](docs/llms.txt) — AI-readable site summary (version synced automatically)
2. **Refresh the screenshots** if the UI changed. The README and landing page galleries plus the shared hero all use the AwesomeShop mock repo, so every capture is reproducible:

   ```bash
   VITE_USE_MOCK=true npx vite --port 1421 --strictPort
   ```

   Open <http://localhost:1421> at **1440×900** with a dark color scheme, expand the left sidebar, then capture:

   | File | View |
   |------|------|
   | [docs/screenshot.png](docs/screenshot.png) | Main repository view: sidebar, commit graph, working tree and commit box (README + landing page hero) |
   | [docs/screenshots/diff-viewer.png](docs/screenshots/diff-viewer.png) | Open `docs/elliptical.ts` from the working tree; diff with hunks and stage actions |
   | [docs/screenshots/conflict-view.png](docs/screenshots/conflict-view.png) | Open <http://localhost:1421/?mock=conflict>, click `src/features/payment/checkout.ts` under Conflicts |
   | [docs/screenshots/blame-view.png](docs/screenshots/blame-view.png) | Open `docs/elliptical.ts`, then click **Blame** in the diff header |
   | [docs/screenshots/search.png](docs/screenshots/search.png) | Search (`Cmd/Ctrl+Shift+F`), query `payment`, press Enter for file results |
   | [docs/screenshots/command-palette.png](docs/screenshots/command-palette.png) | Command palette (`Cmd/Ctrl+K`) over the main view |
   | [docs/screenshots/settings.png](docs/screenshots/settings.png) | Settings → Appearance (palette grid) |

   Mock mode serves deterministic diffs, conflict and blame content from `src/data/mockDiff.ts`, `src/data/mockConflict.ts` and `src/data/mockBlame.ts`; `?mock=conflict` loads AwesomeShop in a conflicted merge. Skip browser-only placeholders such as the terminal panel, which says it is available only in the desktop app. If the visible UI changed, update the README captions and the `hero.screenshotTitle` / `hero.screenshotAlt` / `gallery.*` keys in every `site/locales/*.json` catalog, then run `npm run site:build`.

3. **Verify** the tree is healthy:

   ```bash
   npm run check
   ```

### 2. Bump the version

Update `"version"` in [package.json](package.json) only, following
[semver](https://semver.org/):

| Bump | Example |
|------|---------|
| Patch | `0.1.2` → `0.1.3` |
| Minor | `0.1.2` → `0.2.0` |
| Major | `0.1.2` → `1.0.0` |

The `/release` command picks this automatically from the commits since the last tag: breaking changes bump major, `feat` bumps minor, everything else bumps patch. Pass `patch`, `minor`, `major` or an explicit version to override.

Then sync derived markers:

```bash
npm run sync-version
```

The app reads `package.json` at build time (`shared/app/metadata.ts`); `sync-version` propagates the version to `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `docs/llms.txt` and `docs/llms-full.txt`, then rebuilds the website (the `{{version}}` token in the templates/partials and the catalogs is resolved by `scripts/build-site.mjs`).

Confirm the tag does not already exist:

```bash
git tag -l 'v*'
```

### 3. Commit and tag

Stage all release changes (docs, version bump, and any pending source changes):

```bash
git add -A
git diff --cached --stat   # review what will ship
```

Commit and create an annotated tag (replace `X.Y.Z` with the new version):

```bash
git commit -m "Release vX.Y.Z

<short summary of what changed since the last release>"
git tag -a vX.Y.Z -m "Release vX.Y.Z"
```

### 4. Push and publish

Push the commit and tag to `main`:

```bash
git push origin main
git push origin vX.Y.Z
```

The [Release workflow](.github/workflows/release.yml) runs on every OS in the matrix when a `v*` tag is pushed. It runs `npm ci` plus the typecheck, test, version-sync, rustfmt and clippy gates, then builds Tauri bundles via `tauri-apps/tauri-action` and attaches them to the GitHub Release.

Monitor the run under **Actions** on GitHub. When it succeeds, the DMG appears on the release page.

### 5. Verify the release

1. Open the new release on GitHub and confirm the platform assets are attached (`.dmg` on macOS, installer on Windows, `.AppImage`/`.deb` on Linux).
2. Download and install the asset for your platform. Notarized macOS builds open normally; ad-hoc signed builds may require **Right-click → Open** on first launch.
3. Launch the app and use **Git Light → Check for Updates…** — it should report you are on the latest version.

### macOS code signing

Release builds are signed by Tauri at `tauri build` time from environment secrets:

| CI secrets configured | Result |
|------------------------|--------|
| None | Ad-hoc signed DMG (valid bundle signature; first launch may need **Right-click → Open**) |
| Apple certificate only | Developer ID signed DMG |
| Apple certificate + notarization secrets | Developer ID signed + notarized DMG (opens normally for all users) |

#### Notarized releases (recommended)

1. Enroll in the [Apple Developer Program](https://developer.apple.com/programs/).
2. Create a **Developer ID Application** certificate and export it as a `.p12`.
3. Add these GitHub repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
|--------|--------|
| `APPLE_CERTIFICATE` | Base64-encoded `.p12` (`base64 -i cert.p12 \| pbcopy`) |
| `APPLE_CERTIFICATE_PASSWORD` | Password for the `.p12` export |
| `APPLE_SIGNING_IDENTITY` | Developer ID Application identity |
| `APPLE_ID` | Apple ID email used for notarization |
| `APPLE_PASSWORD` | App-specific password from [appleid.apple.com](https://appleid.apple.com) |
| `APPLE_TEAM_ID` | Team ID from Apple Developer → Membership |

4. Add the secrets to the Tauri build step in [`.github/workflows/release.yml`](.github/workflows/release.yml):

```yaml
env:
  APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
  APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
  APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
  APPLE_ID: ${{ secrets.APPLE_ID }}
  APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
  APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
```

5. Push a release tag — CI signs and notarizes automatically.

To test signed packaging locally, export the same env vars and run `npm run dist:tauri`.

### Build a bundle locally

To test packaging before pushing a tag:

```bash
npm run dist:tauri
```

Output lands in `src-tauri/target/release/bundle/` (e.g. `.dmg` on macOS). Local builds use ad-hoc signing unless Apple certificate env vars are set.
