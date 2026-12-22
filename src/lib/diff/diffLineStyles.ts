import type { DiffLine } from '@shared/git/models'

export type DiffLineKind = DiffLine['type'] | 'empty'

export function lineBgClass(type: DiffLineKind): string {
  switch (type) {
    case 'add':
      return 'bg-[var(--color-success)]/12'
    case 'del':
      return 'bg-[var(--color-danger)]/12'
    case 'hunk':
      return 'bg-[var(--color-info)]/10'
    case 'empty':
      return 'diff-empty-hatch'
    default:
      return ''
  }
}

export function lineTextClass(type: DiffLineKind): string {
  switch (type) {
    case 'add':
    case 'del':
      return 'text-[var(--color-fg)]'
    case 'hunk':
      return 'text-[var(--color-info)] font-medium'
    case 'empty':
      return 'text-transparent'
    default:
      return 'text-[var(--color-fg-muted)]'
  }
}

export function lineClass(type: DiffLineKind): string {
  return [lineBgClass(type), lineTextClass(type)].filter(Boolean).join(' ')
}

/** Opaque gutter background so a sticky gutter covers code while scrolling. */
export function lineGutterSurfaceClass(type: DiffLineKind): string {
  switch (type) {
    case 'add':
      return 'diff-gutter-surface diff-gutter-surface-add'
    case 'del':
      return 'diff-gutter-surface diff-gutter-surface-del'
    case 'hunk':
      return 'diff-gutter-surface diff-gutter-surface-hunk'
    default:
      return 'diff-gutter-surface'
  }
}
