<p align="center">
  <img src="docs/icon.png" alt="Git Light" width="96" height="96" />
</p>

<h1 align="center">Git Light</h1>

<p align="center">
  <b>Your Git history, finally readable.</b><br>
  A fast, free, open-source desktop Git client — no account, no telemetry, no nonsense.
</p>

<p align="center">
  <a href="https://github.com/ftuyama/git-light/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ftuyama/git-light?style=flat-square&color=20a5b5"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/ftuyama/git-light?style=flat-square&color=555"></a>
  <a href="https://github.com/ftuyama/git-light/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/ftuyama/git-light/total?style=flat-square&color=357ec7"></a>
  <a href="https://github.com/ftuyama/git-light/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/ftuyama/git-light?style=flat-square&color=357ec7"></a>
  <a href="https://github.com/ftuyama/git-light/releases"><img alt="macOS · Windows · Linux" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-desktop-357ec7?style=flat-square"></a>
  <br>
  <a href="https://ftuyama.github.io/git-light/"><img alt="Website" src="https://img.shields.io/badge/website-ftuyama.github.io%2Fgit--light-20a5b5?style=flat-square"></a>
  <a href="https://sonarcloud.io/project/overview?id=ftuyama_git-light"><img alt="Scanned by SonarCloud" src="https://img.shields.io/badge/Scanned_by-SonarCloud-4b9fd5?style=flat-square&logo=sonarqubecloud&logoColor=white"></a>
  <a href="https://sonarcloud.io/project/overview?id=ftuyama_git-light"><img alt="SonarCloud quality gate" src="https://sonarcloud.io/api/project_badges/measure?project=ftuyama_git-light&metric=alert_status"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/ftuyama/git-light"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/ftuyama/git-light/badge"></a>
  <a href="https://www.bestpractices.dev/en/projects/18486"><img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/18486/badge"></a>
  <a href="https://github.com/ftuyama/git-light/actions/workflows/zizmor.yml"><img alt="zizmor" src="https://img.shields.io/github/actions/workflow/status/ftuyama/git-light/zizmor.yml?style=flat-square&label=zizmor"></a>
</p>

<p align="center">
  <a href="https://github.com/ftuyama/git-light/releases/latest"><b>⬇ Download for macOS · Windows · Linux</b></a>
</p>

<p align="center">
  <sub>Also at <a href="https://ftuyama.github.io/git-light/">ftuyama.github.io/git-light</a> — screenshots, FAQ and downloads</sub>
</p>

<p align="center">
  <img width="100%" alt="Git Light — commit graph, branch sidebar and working tree in one view" src="docs/screenshot.png" />
  <br>
  <sub><b>Branches, history and changes — together in one view.</b></sub>
</p>

Git Light gives you the whole picture: a commit graph that actually makes sense, a branch sidebar you can organize, and staging that keeps up with you. It runs real Git on your local repos — so your config, hooks, SSH keys and aliases just work.

## Why switch?

- **See everything.** Commit graph with branch, stash and worktree lanes — never lose your place again.
- **Move fast.** ⌘K command palette, custom shortcuts, multi-repo tabs.
- **Fix mistakes.** Undo/redo, hunk staging, a three-way merge conflict workspace, force-push with lease.
- **Go deep.** Interactive rebase, cherry-pick, bisect, blame, file history, image diffs.
- **Make it yours.** 38 languages, custom themes, Basic/Advanced modes.
- **Stay yours.** No account, no sign-in, no telemetry. Fully offline.

## How it stacks up

| | Git Light | GitKraken | GitHub Desktop | Sourcetree |
|---|---|---|---|---|
| Free + open-source (MIT) | ✅ | ❌ | ✅* | ✅ free, ❌ closed |
| No account required | ✅ | ❌ | ✅ | ❌ |
| No telemetry | ✅ | ❌ | partial | ❌ |
| Hunk staging + conflict editor | ✅ | ✅ | partial | ✅ |
| Interactive rebase | ✅ | ✅ | ❌ | ✅ |
| Undo / redo + stash | ✅ | ✅ | partial | partial |
| Image diffs + blame + file history | ✅ | ✅ | partial | partial |
| Multi-repo tabs | ✅ | ✅ | ❌ | ✅ |
| Command palette + custom shortcuts | ✅ | partial | ❌ | ❌ |
| Focus filters: Only my work, hide authors, Solo | ✅ | partial | ❌ | ❌ |
| Profiles with independent settings and open repos | ✅ | ✅ | ❌ | ❌ |
| 38 languages, including RTL | ✅ | partial | partial | partial |
| macOS / Windows / Linux | ✅ | ✅ | ✅ / ✅ / ❌** | ✅ / ✅ / ❌ |
| Lightweight, offline-first | ✅ | ❌ heavy | ✅ | ❌ heavy |

\* GitHub-centric. \*\* No official Linux build.

## See it in action

| Diff viewer | Conflict workspace |
|:---:|:---:|
| ![Diff viewer with syntax highlighting and per-hunk staging](docs/screenshots/diff-viewer.png) | ![Three-way merge conflict workspace with current and incoming panes and editable output](docs/screenshots/conflict-view.png) |
| Hunk, inline or split views — stage and discard per hunk. | Current and incoming side by side, with an editable merged output. |

| Blame view | Search |
|:---:|:---:|
| ![Blame view with author blocks, commit dates and file history](docs/screenshots/blame-view.png) | ![Search overlay listing matching files](docs/screenshots/search.png) |
| Line-by-line authorship, commit context and file history. | Find commits, files and branches instantly. |

| Command palette | Themes |
|:---:|:---:|
| ![Command palette listing Git commands](docs/screenshots/command-palette.png) | ![Appearance preferences with a grid of color palettes](docs/screenshots/settings.png) |
| Fetch, pull, push, stash, merge from ⌘K. | Built-in palettes, plus your own colors. |

## Install

**macOS (Apple Silicon)** — Homebrew:

```bash
brew install --cask ftuyama/tap/git-light
```

Update with `brew upgrade --cask git-light`. Or use the one-liner (no Gatekeeper hassle, checksum-verified):

```bash
curl -fsSL https://raw.githubusercontent.com/ftuyama/git-light/main/scripts/install.sh | sh
```

Re-run the one-liner any time to update. Or grab a native installer from **[GitHub Releases](https://github.com/ftuyama/git-light/releases/latest)**:

| Platform | File |
|----------|------|
| macOS (Apple Silicon) | `.dmg` — drag to Applications |
| Windows 10/11 (x64) | `.exe` — run the installer |
| Linux (x86_64) | `.AppImage`, `.deb` or `.rpm` |

**Needs:** your own `git` 2.x on `PATH` (~150 MB disk). macOS 10.15+ (Apple Silicon only). Linux: `sudo dpkg -i git-light_*.deb` if you prefer packages.

<details>
<summary><b>macOS says "damaged" or moves it to the Trash?</b></summary>

Builds are ad-hoc signed, so Gatekeeper may block a browser download. The download is fine — use Homebrew or the `curl | sh` installer above to avoid the warning. If you already downloaded the `.dmg` in a browser, on macOS 15 and later open **System Settings → Privacy & Security** and click **Open Anyway**, or remove the quarantine flag:

```bash
xattr -dr com.apple.quarantine "/Applications/Git Light.app"
```
</details>

## FAQ

**Really free?** MIT, no paid tier, no trial, no feature gates. Everything above ships in the free build.

**Do I need an account?** No. No sign-in, no license key, no telemetry. Works with any repo on disk and any remote your Git already knows.

**Offline?** Yes — history, staging, diffs, commits, branches, merges, rebases and stashes are all local.

**Existing repos?** Open any folder with `.git`, or clone/init. Git Light writes nothing extra into your repository.

**Intel Macs?** Not supported by current builds — releases are Apple Silicon (`aarch64`) only. Windows x64 and Linux x86_64 are available.

**Languages?** English, Portuguese (BR & PT), Simplified & Traditional Chinese, Spanish, French, German, Japanese, Italian, Korean, Russian, Turkish, Polish, Dutch, Indonesian, Vietnamese, Ukrainian, Czech, Swedish, Arabic, Hindi, Persian, Hebrew, Thai, Greek, Romanian, Hungarian, Danish, Finnish, Norwegian, Bulgarian, Catalan, Croatian, Serbian, Slovak, Bengali and Malay.

## Contributing

Contributions are welcome — see **[CONTRIBUTING.md](CONTRIBUTING.md)** for bug reports, translations and code guidelines.

## For developers

Build and release instructions in **[DEVELOPER.md](DEVELOPER.md)** · architecture in **[ARCHITECTURE.md](ARCHITECTURE.md)**.

---

<p align="center"><sub>Built with Tauri 2 · Vue 3 · TypeScript · Rust — MIT License<br>
Git Light is independent and not affiliated with GitKraken, GitHub, or Atlassian. Names mentioned for comparison only.</sub></p>
