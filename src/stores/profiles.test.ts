import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { readProfilePreferences, setCurrentProfileId } from '@/lib/profiles'
import { useProfilesStore } from './profiles'
import { useRepoTabsStore } from './repoTabs'
import { useRepositoryStore } from './repository'
import { useUiStore } from './ui'

function fakeStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage())
  setCurrentProfileId('default')
  setActivePinia(createPinia())
  const repo = useRepositoryStore()
  vi.spyOn(repo, 'switchRepository').mockResolvedValue(false)
  vi.spyOn(repo, 'closeRepository').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('profiles store', () => {
  it('creates a default profile on a first run', () => {
    const profiles = useProfilesStore()
    profiles.hydrate()

    expect(profiles.profiles).toEqual([{ id: 'default', name: 'Default', icon: 'user' }])
    expect(profiles.activeId).toBe('default')
  })

  it('creates a fresh profile without copying the current settings', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()
    const ui = useUiStore()
    ui.theme = 'dracula'
    ui.openRepoTabs = [{ path: '/repo', name: 'repo' }]

    const created = await profiles.createProfile({
      name: 'Fresh',
      icon: 'rocket',
      copyConfig: false,
    })

    expect(profiles.activeId).toBe(created.id)
    expect(profiles.profiles).toHaveLength(2)
    expect(readProfilePreferences(created.id)).toBeNull()
    expect(ui.theme).toBe('system')
    expect(ui.openRepoTabs).toEqual([])
  })

  it('copies the current configuration and open tabs', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()
    const ui = useUiStore()
    ui.theme = 'dracula'
    ui.openRepoTabs = [{ path: '/repo', name: 'repo' }]

    const created = await profiles.createProfile({
      name: 'Work',
      icon: 'briefcase',
      copyConfig: true,
    })

    expect(profiles.activeId).toBe(created.id)
    expect(readProfilePreferences(created.id)?.theme).toBe('dracula')
    expect(ui.theme).toBe('dracula')
    expect(ui.openRepoTabs).toEqual([{ path: '/repo', name: 'repo' }])
  })

  it('flushes the outgoing profile tabs before switching', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()
    useRepoTabsStore().addTab('/a', 'a')

    await profiles.createProfile({ name: 'Next', icon: 'star', copyConfig: false })

    expect(readProfilePreferences('default')?.openRepoTabs).toEqual([{ path: '/a', name: 'a' }])
  })

  it('refuses to delete the last profile', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()

    await expect(profiles.deleteProfile('default')).resolves.toBe(false)
    expect(profiles.profiles).toHaveLength(1)
  })

  it('switches to another profile when the active one is deleted', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()
    const created = await profiles.createProfile({
      name: 'Work',
      icon: 'briefcase',
      copyConfig: true,
    })
    expect(readProfilePreferences(created.id)).not.toBeNull()

    await expect(profiles.deleteProfile(created.id)).resolves.toBe(true)
    expect(profiles.activeId).toBe('default')
    expect(profiles.profiles.map((profile) => profile.id)).toEqual(['default'])
    expect(readProfilePreferences(created.id)).toBeNull()
  })

  it('updates the name and icon of a profile', async () => {
    const profiles = useProfilesStore()
    profiles.hydrate()

    await profiles.updateProfile('default', { name: ' Personal ', icon: 'heart' })

    expect(profiles.profiles[0]).toMatchObject({ name: 'Personal', icon: 'heart' })
  })
})
