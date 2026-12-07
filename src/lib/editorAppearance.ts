/** Row height the diff virtualizer allocates for one unwrapped line. */
export function editorLineHeight(fontSize: number): number {
  return Math.max(12, Math.round(fontSize * 1.65))
}

/** Rough monospace advance width, used to estimate wrapped row counts. */
export function editorCharWidth(fontSize: number): number {
  return Math.max(4, Math.round(fontSize * 0.6))
}

/**
 * Publish the Editor preferences as CSS custom properties consumed by the diff
 * and blame styles. `fontFamily` is empty when the app mono stack applies.
 */
export function applyEditorAppearance(options: {
  fontFamily: string
  fontSize: number
  tabSize: number
}): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement.style
  if (options.fontFamily) {
    root.setProperty('--editor-font-family', `"${options.fontFamily}", var(--font-mono)`)
  } else {
    root.removeProperty('--editor-font-family')
  }
  root.setProperty('--editor-font-size', `${options.fontSize}px`)
  root.setProperty('--editor-line-height', `${editorLineHeight(options.fontSize)}px`)
  root.setProperty('--editor-tab-size', String(options.tabSize))
}
