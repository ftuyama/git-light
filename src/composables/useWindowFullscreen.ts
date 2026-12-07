import { readonly, ref } from 'vue'
import { isTauri } from '@/lib/backend'

const fullscreen = ref(false)
let subscribed = false

/** Window resize is the only signal Tauri gives us for the green-button
 *  (and menu) fullscreen transition. */
async function subscribe(): Promise<void> {
  if (subscribed || !isTauri()) return
  subscribed = true

  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const win = getCurrentWindow()
    const sync = async (): Promise<void> => {
      fullscreen.value = await win.isFullscreen()
    }
    await win.onResized(() => void sync())
    await sync()
  } catch {
    /* window API unavailable */
  }
}

/**
 * Tracks native window fullscreen. macOS hides the traffic lights there, so
 * views can reclaim the title-bar reservation for real content.
 */
export function useWindowFullscreen(): Readonly<typeof fullscreen> {
  void subscribe()
  return readonly(fullscreen)
}
