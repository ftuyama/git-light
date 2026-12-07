import { describe, expect, it, vi } from 'vitest'
import {
  checkForUpdates,
  compareSemver,
  lookupChecksum,
  pickChecksumsUrl,
  pickLinuxInstallerUrl,
  pickMacDmgDownloadUrl,
  pickMacTarGzUrl,
  pickWindowsInstallerUrl,
  resolveDownloadUrl,
  type GitHubAsset,
} from './updater'

const asset = (name: string): GitHubAsset => ({
  name,
  browser_download_url: `https://example.com/${name}`,
})

describe('tauri updater', () => {
  it('compares semver versions', () => {
    expect(compareSemver('0.3.0', '0.2.0')).toBeGreaterThan(0)
    expect(compareSemver('0.2.0', '0.2.0')).toBe(0)
    expect(compareSemver('0.1.9', '0.2.0')).toBeLessThan(0)
    expect(compareSemver('v1.2.3', '1.2.3')).toBe(0)
    expect(compareSemver('nope', '0.2.0')).toBeNull()
  })

  it('prefers an arch-matching dmg', () => {
    const assets = [
      { name: 'Git-Light_0.3.0_x64.dmg', browser_download_url: 'https://x64' },
      { name: 'Git-Light_0.3.0_arm64.dmg', browser_download_url: 'https://arm64' },
    ]
    expect(pickMacDmgDownloadUrl(assets, 'arm64')).toBe('https://arm64')
    expect(pickMacDmgDownloadUrl(assets, 'x64')).toBe('https://x64')
    expect(pickMacDmgDownloadUrl([], 'arm64')).toBeNull()
  })

  it('prefers an arch-matching windows setup exe, falling back to msi', () => {
    const assets = [
      { name: 'Git-Light_0.3.0_x64-setup.exe', browser_download_url: 'https://exe' },
      { name: 'Git-Light_0.3.0_x64_en-US.msi', browser_download_url: 'https://msi' },
    ]
    expect(pickWindowsInstallerUrl(assets, 'x86_64')).toBe('https://exe')
    expect(
      pickWindowsInstallerUrl(
        [{ name: 'Git-Light_0.3.0_x64_en-US.msi', browser_download_url: 'https://msi' }],
        'x86_64',
      ),
    ).toBe('https://msi')
    expect(pickWindowsInstallerUrl([], 'x86_64')).toBeNull()
  })

  it('prefers an arch-matching linux appimage, falling back to deb', () => {
    const assets = [
      { name: 'Git-Light_0.3.0_amd64.AppImage', browser_download_url: 'https://appimage' },
      { name: 'git-light_0.3.0_amd64.deb', browser_download_url: 'https://deb' },
    ]
    expect(pickLinuxInstallerUrl(assets, 'x86_64')).toBe('https://appimage')
    expect(
      pickLinuxInstallerUrl(
        [{ name: 'git-light_0.3.0_amd64.deb', browser_download_url: 'https://deb' }],
        'x86_64',
      ),
    ).toBe('https://deb')
    expect(pickLinuxInstallerUrl([], 'x86_64')).toBeNull()
  })

  it('resolves the installer asset per platform, falling back to the release page', () => {
    const release = {
      tag_name: 'v0.3.0',
      html_url: 'https://releases',
      assets: [
        { name: 'Git-Light_0.3.0_x64-setup.exe', browser_download_url: 'https://exe' },
        { name: 'Git-Light_0.3.0_amd64.AppImage', browser_download_url: 'https://appimage' },
        { name: 'Git-Light_0.3.0_arm64.dmg', browser_download_url: 'https://dmg' },
      ],
    }
    expect(resolveDownloadUrl(release, 'windows', 'x86_64')).toBe('https://exe')
    expect(resolveDownloadUrl(release, 'linux', 'x86_64')).toBe('https://appimage')
    expect(resolveDownloadUrl(release, 'macos', 'arm64')).toBe('https://dmg')
    expect(resolveDownloadUrl({ ...release, assets: [] }, 'macos', 'arm64')).toBe(
      'https://releases',
    )
  })

  it('reports a newer release for the status bar', async () => {
    const release = {
      tag_name: 'v0.3.0',
      html_url: 'https://releases',
      assets: [],
    }
    const onUpdateAvailable = vi.fn()
    await checkForUpdates({
      source: 'menu',
      currentVersion: '0.2.0',
      fetchRelease: async () => release,
      onUpdateAvailable,
      hint: 'Download installs the update.',
    })
    expect(onUpdateAvailable).toHaveBeenCalledOnce()
    expect(onUpdateAvailable).toHaveBeenCalledWith({
      version: '0.3.0',
      release,
      hint: 'Download installs the update.',
    })
  })

  it('stays silent on startup when up to date', async () => {
    const onUpdateAvailable = vi.fn()
    await checkForUpdates({
      source: 'startup',
      currentVersion: '0.3.0',
      fetchRelease: async () => ({
        tag_name: 'v0.3.0',
        html_url: 'https://releases',
        assets: [],
      }),
      onUpdateAvailable,
      hint: '',
    })
    expect(onUpdateAvailable).not.toHaveBeenCalled()
  })

  it('tells the user they are up to date on a manual check', async () => {
    const showMessage = vi.fn(async (_title: string, _detail: string) => {})
    await checkForUpdates({
      source: 'menu',
      currentVersion: '1.0.3',
      fetchRelease: async () => ({
        tag_name: 'v1.0.3',
        html_url: 'https://releases',
        assets: [],
      }),
      onUpdateAvailable: vi.fn(),
      showMessage,
      hint: '',
    })
    expect(showMessage).toHaveBeenCalledOnce()
    expect(showMessage.mock.calls[0][0]).toMatch(/up to date/i)
  })

  it('reports failures on a manual check but stays silent on startup', async () => {
    const showMessage = vi.fn(async () => {})
    const fetchRelease = async (): Promise<never> => {
      throw new Error('blocked')
    }
    await checkForUpdates({
      source: 'menu',
      currentVersion: '1.0.2',
      fetchRelease,
      onUpdateAvailable: vi.fn(),
      showMessage,
      hint: '',
    })
    expect(showMessage).toHaveBeenCalledOnce()

    showMessage.mockClear()
    await checkForUpdates({
      source: 'startup',
      currentVersion: '1.0.2',
      fetchRelease,
      onUpdateAvailable: vi.fn(),
      showMessage,
      hint: '',
    })
    expect(showMessage).not.toHaveBeenCalled()
  })

  it('picks the arch-matching app.tar.gz for in-place updates', () => {
    const assets = [asset('Git.Light_0.3.0_aarch64.app.tar.gz'), asset('Git-Light_0.3.0_x64.dmg')]
    expect(pickMacTarGzUrl(assets, 'arm64')).toBe('https://example.com/Git.Light_0.3.0_aarch64.app.tar.gz')
    expect(pickMacTarGzUrl([], 'arm64')).toBeNull()
  })

  it('locates CHECKSUMS.txt', () => {
    const assets = [asset('CHECKSUMS.txt'), asset('Git.Light_0.3.0_aarch64.dmg')]
    expect(pickChecksumsUrl(assets)).toBe('https://example.com/CHECKSUMS.txt')
    expect(pickChecksumsUrl([asset('other.dmg')])).toBeNull()
  })

  it('looks up the sha256 entry inside CHECKSUMS.txt', () => {
    const text = [
      '3f6a5c92823b4a4c5f11a33f3bc9837df3a1d6b6a2b7f60f0d17e0eba3d5c9ef  Git.Light_0.3.0_aarch64.app.tar.gz',
      'not-a-hash-line',
    ].join('\n')
    expect(
      lookupChecksum(text, 'Git.Light_0.3.0_aarch64.app.tar.gz'),
    ).toBe('3f6a5c92823b4a4c5f11a33f3bc9837df3a1d6b6a2b7f60f0d17e0eba3d5c9ef')
    expect(lookupChecksum(text, 'missing.pkg')).toBeNull()
  })
})
