import { message } from '@tauri-apps/plugin-dialog'
import { arch, platform } from '@tauri-apps/plugin-os'
import { APP_VERSION } from '@shared/app/metadata'
import { translate } from '@/locales'
import { useUpdatesStore } from '@/stores/updates'
import { openExternalUrl } from './appBridge'
import { selfUpdate } from './appSelfUpdate'
import {
  checkForUpdates,
  fetchLatestRelease,
  lookupChecksum,
  pickChecksumsUrl,
  pickMacTarGzUrl,
  resolveDownloadUrl,
  type AvailableUpdate,
  type UpdateCheckSource,
} from './updater'

/**
 * Download the release asset inside the app and self-update (macOS only).
 * Replaces /Applications/Git Light.app and restarts without leaving quarantine,
 * so Gatekeeper never blocks the update. Falls back to the browser flow on failure.
 */
async function installInPlace(assetUrl: string, checksumsUrl: string | null, assetName: string): Promise<void> {
  let expected: string | undefined
  if (checksumsUrl) {
    try {
      const response = await fetch(checksumsUrl)
      if (response.ok) expected = lookupChecksum(await response.text(), assetName) ?? undefined
    } catch {
      /* no checksums available — proceed without verification */
    }
  }
  await selfUpdate(assetUrl, expected)
}

/** Check GitHub Releases; a newer one lands in the updates store for the status bar. */
export async function runUpdateCheck(source: UpdateCheckSource): Promise<void> {
  await checkForUpdates({
    source,
    currentVersion: APP_VERSION,
    fetchRelease: fetchLatestRelease,
    onUpdateAvailable: (update) => useUpdatesStore().setAvailable(update),
    showMessage: async (title, detail) => {
      await message(detail, { title, kind: 'info' })
    },
    hint: translate(
      platform() === 'macos' ? 'shell.update.hintMac' : 'shell.update.hintOther',
    ),
  })
}

/** Download and install the pending update (in place on macOS, else the browser). */
export async function installUpdate(update: AvailableUpdate): Promise<void> {
  const currentArch = arch()
  if (platform() === 'macos') {
    const assets = update.release.assets ?? []
    const tarball = assets.find(
      (asset) => asset.browser_download_url === pickMacTarGzUrl(assets, currentArch),
    )
    if (tarball) {
      try {
        await installInPlace(tarball.browser_download_url, pickChecksumsUrl(assets), tarball.name)
        return
      } catch (error) {
        // Never strand the user: fall back to the browser download.
        console.error('[git-light] in-place update failed:', error)
        await message(
          translate('shell.update.failedBody'),
          { title: translate('shell.update.failedTitle'), kind: 'warning' },
        )
      }
    }
  }
  await openExternalUrl(resolveDownloadUrl(update.release, platform(), currentArch))
}
