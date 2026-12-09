import { computed, readonly, ref, type ComputedRef } from 'vue'
import { isTauri } from '@/lib/backend'
import { isMacPlatform } from '@/lib/platform'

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

/**
 * Whether macOS draws the traffic lights over the webview, so views must
 * reserve the title-bar area for them. False everywhere else: Windows and
 * Linux keep their window controls in the native title bar, and macOS
 * fullscreen hides the traffic lights.
 */
export function useTrafficLights(): ComputedRef<boolean> {
  const fullscreen = useWindowFullscreen()
  const mac = isMacPlatform()
  return computed(() => mac && !fullscreen.value)
}
