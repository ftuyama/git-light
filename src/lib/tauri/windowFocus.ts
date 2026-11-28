import { isTauri } from '@/lib/backend'

/**
 * Subscribe to native window focus changes. Returns an unsubscribe function.
 * No-op outside Tauri (tests, browser preview).
 */
export function onWindowFocus(handler: () => void): () => void {
  if (!isTauri()) return () => {}

  let unsub: (() => void) | null = null
  let cancelled = false
  void import('@tauri-apps/api/window')
    .then(({ getCurrentWindow }) =>
      getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (focused) handler()
      }),
    )
    .then((dispose) => {
      if (cancelled) dispose()
      else unsub = dispose
    })
    .catch(() => {
      /* window API unavailable */
    })

  return () => {
    cancelled = true
    unsub?.()
    unsub = null
  }
}
