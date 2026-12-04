# Security Policy

Git Light is a local-first desktop Git client. It runs Git commands on repositories you already have on disk and sends no data anywhere except the few public requests documented in [PRIVACY.md](PRIVACY.md). We take reports about that trust boundary seriously.

## Supported versions

| Version | Supported |
|---------|-----------|
| Latest release (`1.4.x`) | ✅ |
| Older releases | ❌ |

Security fixes ship in the next release. If you are on an older version, upgrade to the [latest release](https://github.com/ftuyama/git-light/releases/latest) before reporting.

## Reporting a vulnerability

**Please do not open a public issue, discussion, or pull request for a security problem.**

Use GitHub's private vulnerability reporting:

**https://github.com/ftuyama/git-light/security/advisories/new**

Include as much of the following as you can:

- Affected version and operating system
- Steps to reproduce, ideally a minimal repository or input
- The impact you believe it has
- Proof of concept, logs, or screenshots

This is a volunteer-maintained project, so there is no formal SLA, but we aim to acknowledge reports within 7 days and to keep you updated as a fix is prepared.

## What is in scope

Examples of issues we want to hear about:

- Command or argument injection through repository-controlled data (paths, branch/tag names, remotes, config, commit messages) into Git or the system shell
- Path traversal, or reading/writing files outside the repository you opened
- Tauri IPC or capability escalation — the renderer gaining filesystem, process, or other native access beyond the documented commands and permissions
- Cross-site scripting or HTML injection in the renderer through repository content
- Network requests or data collection beyond what [PRIVACY.md](PRIVACY.md) documents
- Update or installer integrity issues, including bypassing the signed/notarized release path

## What is out of scope

- Vulnerabilities in Git itself, the operating system, or third-party services — report those upstream
- Attacks that require an already-compromised machine, malware, physical access, or a local user with the same privileges as the app
- Social engineering and phishing
- Missing hardening with no demonstrated impact
- Automated scanner output without a working reproduction

## Security model

- **Local-first.** No account, telemetry, analytics, or cloud sync. The complete list of outbound requests is in [PRIVACY.md](PRIVACY.md).
- **Renderer isolation.** The Tauri webview has no Node access. Filesystem and process access happen only in Rust commands, using argv arrays rather than shell interpolation.
- **Path validation.** Repository paths are checked by `validate_repo` in Rust and `assertPathInsideRepo` in TypeScript.
- **Restricted capabilities.** Tauri permissions are limited to the set in [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json), and the webview runs under a strict Content Security Policy.
- **Signed releases.** macOS and Windows builds are signed and notarized; see [CODE_SIGNING.md](CODE_SIGNING.md).

## Disclosure

We follow coordinated disclosure. We will work with you on a fix and credit you in the advisory unless you prefer to stay anonymous. Please give us reasonable time to ship a fix before publishing details.

We will not pursue legal action for good-faith research that follows this policy.
