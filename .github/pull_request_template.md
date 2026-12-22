## What changed

<!-- What user-visible behaviour changes? Link the issue with "Fixes #123" when it applies. -->

## How I verified it

<!-- Commands you ran, manual steps, and screenshots or a short recording for UI work. -->

## Checklist

- [ ] The change is scoped to one problem (no drive-by refactors or dependency bumps)
- [ ] `npm run check` passes
- [ ] `npm run i18n:audit` passes (if UI strings or translations changed)
- [ ] `npm run site:build` and `npm run site:check` pass (if `site/` or locale catalogs changed)
- [ ] No generated files edited by hand (`docs/`, `src-tauri/gen/`, `dist/`, ...)
- [ ] No secrets, signing certificates or machine-specific paths committed

## Platforms tested

<!-- OS/arch you ran this on, and anything you could not verify. -->
