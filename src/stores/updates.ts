import { defineStore } from 'pinia'
import type { AvailableUpdate } from '@/lib/tauri/updater'

export const useUpdatesStore = defineStore('updates', {
  state: () => ({
    available: null as AvailableUpdate | null,
    installing: false,
  }),

  actions: {
    setAvailable(update: AvailableUpdate): void {
      this.available = update
    },

    /** Install the pending update; the app exits before returning on macOS. */
    async install(): Promise<void> {
      const update = this.available
      if (!update || this.installing) return
      this.installing = true
      try {
        const { installUpdate } = await import('@/lib/tauri/updateCheck')
        await installUpdate(update)
      } catch (error) {
        console.error('[git-light] update install failed:', error)
      } finally {
        this.installing = false
      }
    },
  },
})
