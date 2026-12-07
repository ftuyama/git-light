/** Monospace width proxy: tabs expand like the editor's default `tab-size: 4`. */
const TAB_WIDTH = 4

function visualWidth(text: string): number {
  let width = 0
  for (const char of text) width += char === '\t' ? TAB_WIDTH : 1
  return width
}

/**
 * Picks the line that establishes the content width. Diff rows are sized by
 * their own text, so the view needs the widest line to give every row the same
 * block background (GitKraken-style) instead of a ragged right edge.
 */
export function widestLine(contents: Iterable<string>): string {
  let best = ''
  let bestWidth = -1
  for (const content of contents) {
    const width = visualWidth(content)
    if (width > bestWidth) {
      bestWidth = width
      best = content
    }
  }
  return best
}
