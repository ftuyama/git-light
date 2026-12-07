/**
 * Curated families offered by Editor > Font. Availability is not detected: the
 * webview falls back to the app mono stack when a family is not installed.
 */
export interface EditorFontOption {
  /** CSS font-family value; empty string means the app mono stack. */
  value: string
  label: string
  monospace: boolean
}

export const EDITOR_FONT_OPTIONS: readonly EditorFontOption[] = [
  { value: '', label: 'Default', monospace: true },
  { value: 'JetBrains Mono', label: 'JetBrains Mono', monospace: true },
  { value: 'SF Mono', label: 'SF Mono', monospace: true },
  { value: 'Menlo', label: 'Menlo', monospace: true },
  { value: 'Monaco', label: 'Monaco', monospace: true },
  { value: 'Fira Code', label: 'Fira Code', monospace: true },
  { value: 'Cascadia Code', label: 'Cascadia Code', monospace: true },
  { value: 'Consolas', label: 'Consolas', monospace: true },
  { value: 'Source Code Pro', label: 'Source Code Pro', monospace: true },
  { value: 'IBM Plex Mono', label: 'IBM Plex Mono', monospace: true },
  { value: 'Inter', label: 'Inter', monospace: false },
  { value: 'system-ui', label: 'System UI', monospace: false },
  { value: 'Helvetica Neue', label: 'Helvetica Neue', monospace: false },
  { value: 'Arial', label: 'Arial', monospace: false },
  { value: 'Georgia', label: 'Georgia', monospace: false },
]

export function isEditorFontFamily(value: unknown): value is string {
  return typeof value === 'string' && EDITOR_FONT_OPTIONS.some((font) => font.value === value)
}
