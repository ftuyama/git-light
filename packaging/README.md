# Store manifests

Package manifests for third-party package managers. Each one points at the assets
published by `release.yml`, so nothing here needs the app to be rebuilt.

Current version: **1.4.2** (`v1.4.2` release tag).

## winget (Windows)

Files mirror the layout expected by [winget-pkgs](https://github.com/microsoft/winget-pkgs):

```
manifests/f/ftuyama/GitLight/1.4.2/ftuyama.GitLight.yaml
manifests/f/ftuyama/GitLight/1.4.2/ftuyama.GitLight.installer.yaml
manifests/f/ftuyama/GitLight/1.4.2/ftuyama.GitLight.locale.en-US.yaml
```

To publish, fork `microsoft/winget-pkgs`, copy `packaging/winget/` into the path
above, and open a PR. Validation runs automatically in CI.

The first version has to be merged this way — `wingetcreate update` only works once
the package exists in winget-pkgs. After that, `.github/workflows/winget.yml` keeps
it current: on every published release it runs `wingetcreate update --submit`,
which resolves the installer by pattern and opens the PR. It needs a classic PAT
with the `public_repo` scope stored as the `WINGET_TOKEN` secret; without it the
job logs a notice and skips.

To backfill manually (or re-run after a failure):

```powershell
gh workflow run winget.yml -f tag=v1.4.3
```

The installer is the NSIS `-setup.exe` (per-user, silent with `/S`). The MSI is
not used: it is machine-scoped and upgrades worse.

## AUR (Arch Linux)

Package name: **`git-light-bin`** (`git-light` is free for a source build later).
It repackages the `.deb` — the same approach Tauri documents — which avoids the
AppImage's FUSE requirement.

Publish by pushing these three files to `ssh://aur@aur.archlinux.org/git-light-bin.git`:

```sh
cd packaging/aur
makepkg --printsrcinfo > .SRCINFO
git init && git add PKGBUILD .SRCINFO git-light-bin.install
git commit -m "Initial import: git-light-bin 1.4.2"
git push aur master
```

The `.deb` binary is `/usr/bin/git-light` and the app shells out to the system
`git`, hence the `git` dependency.

## Scoop (Windows)

Published in [ftuyama/scoop-bucket](https://github.com/ftuyama/scoop-bucket) as
`bucket/git-light.json`; this directory is the copy of record. `checkver`/`autoupdate`
keep it current, with the hash read from the release `CHECKSUMS.txt` — no manual
bump. To republish after editing here:

```powershell
scoop bucket add ftuyama https://github.com/ftuyama/scoop-bucket
scoop install git-light
```

Scoop runs the NSIS installer silently instead of extracting it, so the app
lands in `%LOCALAPPDATA%\Git Light`, not in the Scoop directory. The
`uninstaller` script removes it through the app's own uninstaller.

## Homebrew Cask (macOS)

Published in [ftuyama/homebrew-tap](https://github.com/ftuyama/homebrew-tap) as
`Casks/git-light.rb`; `packaging/homebrew/git-light.rb` is the manifest template
and initial copy of record. Install:

```sh
brew install --cask ftuyama/tap/git-light
```

The cask points at the Apple Silicon `.dmg`
(`Git.Light_<version>_aarch64.dmg`) with the sha256 read from the release
`CHECKSUMS.txt`. `depends_on arch: :arm64` keeps it out of Intel Macs. Builds are
ad-hoc signed (no notarization). Homebrew now quarantines cask downloads, so the
cask's `postflight_steps` re-seals older linker-signed bundles ad-hoc when needed
and removes the quarantine flag; the cask is not intended for the official
`homebrew/cask` (which expects a Developer ID/notarized app).

First publish: create the public `ftuyama/homebrew-tap` repo, copy
`packaging/homebrew/git-light.rb` to `Casks/git-light.rb` there, and push. After
that `.github/workflows/homebrew.yml` keeps it current: on every published
release it reads the sha256 from `CHECKSUMS.txt`, rewrites version/sha in the
tap cask and pushes a commit. It needs a write-enabled deploy key on
`homebrew-tap` whose private half is stored as the `TAP_DEPLOY_KEY` secret;
without it the job logs a notice and skips.

To backfill manually (or re-run after a failure):

```sh
gh workflow run homebrew.yml -f tag=v1.11.2
```

## Bumping a version

1. Release as usual; note that `release.yml` rewrites spaces as dots in asset
   names (`Git Light_1.4.3_x64-setup.exe` → `Git.Light_1.4.3_x64-setup.exe`).
2. winget: `wingetcreate update` (above), or edit version, URL and `InstallerSha256`
   in the three files.
3. AUR: set `pkgver`, run `updpkgsums`, regenerate `.SRCINFO`.
4. Scoop: nothing — `checkver` picks up the new GitHub release.
5. Homebrew: nothing — `homebrew.yml` updates version and sha256 in the tap.
