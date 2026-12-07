import { defineStore } from 'pinia'
import {
  DEFAULT_PROFILE_ICON,
  DEFAULT_PROFILE_ID,
  createProfileId,
  readProfiles,
  removeProfilePreferences,
  setCurrentProfileId,
  writeProfilePreferences,
  writeProfiles,
  type Profile,
  type ProfileIconId,
} from '@/lib/profiles'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoTabsStore } from '@/stores/repoTabs'
import { useUiStore } from '@/stores/ui'

const DEFAULT_PROFILE_NAME = 'Default'

/**
 * Repositories to try when a profile becomes active: its last visible repo
 * first, then every tab in order. Mirrors the bootstrap restore order.
 */
export function profileStartupCandidates(
  lastPath: string | null,
  tabs: ReadonlyArray<{ path: string }>,
): string[] {
  const candidates: string[] = []
  if (lastPath) candidates.push(lastPath)
  for (const tab of tabs) {
    if (!candidates.includes(tab.path)) candidates.push(tab.path)
  }
  return candidates
}

export const useProfilesStore = defineStore('profiles', {
  state: () => ({
    profiles: [] as Profile[],
    activeId: DEFAULT_PROFILE_ID,
  }),

  getters: {
    activeProfile(state): Profile | null {
      return state.profiles.find((profile) => profile.id === state.activeId) ?? null
    },
    canDelete(state): boolean {
      return state.profiles.length > 1
    },
  },

  actions: {
    /**
     * Loads the registry. A first run with existing preferences (or none at
     * all) becomes a single default profile that keeps the legacy key, so the
     * upgrade is lossless.
     */
    hydrate(): void {
      const saved = readProfiles()
      if (saved) {
        this.profiles = saved.profiles
        this.activeId = saved.activeId
      } else {
        this.profiles = [
          { id: DEFAULT_PROFILE_ID, name: DEFAULT_PROFILE_NAME, icon: DEFAULT_PROFILE_ICON },
        ]
        this.activeId = DEFAULT_PROFILE_ID
      }
      this.persist()
    },

    persist(): void {
      writeProfiles({
        version: 1,
        activeId: this.activeId,
        profiles: this.profiles.map((profile) => ({ ...profile })),
      })
      setCurrentProfileId(this.activeId)
    },

    async createProfile(input: {
      name: string
      icon: ProfileIconId
      copyConfig: boolean
    }): Promise<Profile> {
      const ui = useUiStore()
      const profile: Profile = {
        id: createProfileId(),
        name: input.name.trim() || DEFAULT_PROFILE_NAME,
        icon: input.icon,
      }
      // Snapshot before switching: the UI store still holds this profile's state.
      if (input.copyConfig) writeProfilePreferences(profile.id, ui.preferencesSnapshot())
      this.profiles.push(profile)
      this.persist()
      await this.switchProfile(profile.id)
      return { ...profile }
    },

    async updateProfile(
      id: string,
      patch: { name?: string; icon?: ProfileIconId },
    ): Promise<void> {
      const profile = this.profiles.find((entry) => entry.id === id)
      if (!profile) return
      if (patch.name !== undefined) {
        const name = patch.name.trim()
        if (name) profile.name = name
      }
      if (patch.icon !== undefined) profile.icon = patch.icon
      this.persist()
    },

    /** Removes a profile and its preferences. The last profile is kept. */
    async deleteProfile(id: string): Promise<boolean> {
      if (this.profiles.length <= 1) return false
      const index = this.profiles.findIndex((profile) => profile.id === id)
      if (index === -1) return false

      this.profiles.splice(index, 1)
      if (this.activeId === id) {
        const next = this.profiles[Math.min(index, this.profiles.length - 1)]!
        // Activate without flushing: the outgoing state belongs to the profile
        // being deleted, so it must not be written back.
        await this.activateProfile(next.id)
      } else {
        this.persist()
      }
      removeProfilePreferences(id)
      return true
    },

    /**
     * Activates another profile: loads its settings and tabs, then opens its
     * last repository (or the startup screen). Callers must flush the outgoing
     * profile first with `ui.persistNow()` when it still exists.
     */
    async activateProfile(id: string): Promise<boolean> {
      if (!this.profiles.some((profile) => profile.id === id)) return false

      const ui = useUiStore()
      const tabs = useRepoTabsStore()
      const repo = useRepositoryStore()

      this.activeId = id
      this.persist()
      ui.reloadPreferences()
      tabs.hydrate(ui.openRepoTabs, ui.lastRepositoryPath)

      const candidates = profileStartupCandidates(ui.lastRepositoryPath, ui.openRepoTabs)
      for (const path of candidates) {
        try {
          if (await repo.switchRepository(path)) return true
        } catch (err) {
          console.error(`[git-light] failed to open ${path} for profile ${id}:`, err)
        }
      }

      // Nothing restorable: show the picker. Keep the shared tab cache and let
      // the newly hydrated tabs stay (they belong to this profile).
      if (repo.repository) await repo.closeRepository({ clearTabs: false })
      else repo.screen = 'startup'
      return true
    },

    async switchProfile(id: string): Promise<boolean> {
      if (id === this.activeId) return true
      if (!this.profiles.some((profile) => profile.id === id)) return false

      // Flush the outgoing profile before the active key changes.
      useUiStore().persistNow()
      return this.activateProfile(id)
    },
  },
})
