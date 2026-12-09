import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

const LANE_COLORS = [
  'var(--color-lane-0)',
  'var(--color-lane-1)',
  'var(--color-lane-2)',
  'var(--color-lane-3)',
  'var(--color-lane-4)',
  'var(--color-lane-5)',
  'var(--color-lane-6)',
  'var(--color-lane-7)',
] as const

export function laneColor(lane: number): string {
  return LANE_COLORS[((lane % LANE_COLORS.length) + LANE_COLORS.length) % LANE_COLORS.length]
}

/** Stable branch color index derived from the branch name, so it never changes. */
export function branchColorIndex(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (Math.imul(hash, 31) + name.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % LANE_COLORS.length
}

export function branchColor(name: string): string {
  return laneColor(branchColorIndex(name))
}

/** Counts above `max` collapse to `99+` so tight badges keep their width. */
export function compactCount(count: number, max = 99): string {
  return count > max ? `${max}+` : String(count)
}
