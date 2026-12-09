/** Whether the app runs on macOS. The webview reports the host OS through
 *  `navigator.platform` on every Tauri target (and in the browser during dev). */
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return true
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  return /mac/i.test(platform)
}
