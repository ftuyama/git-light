import type { Component } from 'vue'
import type { Author } from '@/types/git'

export interface MenuItem {
  /** When true, render a divider instead of an actionable row. */
  separator?: boolean
  /** When true, render `label` as muted, non-interactive explanatory text. */
  heading?: boolean
  label?: string
  icon?: Component
  /** Author shown as a round avatar before the label. */
  avatar?: Author
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  /**
   * Turns the row's leading indicator into a radio button with its own hit
   * area. Clicking it calls this without selecting the row or closing the menu.
   */
  onSetDefault?: () => void
  /** Tooltip for the radio indicator. */
  radioTitle?: string
  onSelect?: () => void
  /**
   * Optional: called when the row is hovered/highlighted by the pointer. Used
   * to warm data the row would act on (e.g. preloading a repository tab)
   * before the user commits to clicking it.
   */
  onHover?: () => void
  children?: MenuItem[]
}

export const MENU_CONTENT_CLASS =
  'animate-pop z-50 min-w-[200px] max-h-[var(--reka-popper-available-height,85vh)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-elevated)] p-1 shadow-xl shadow-black/50'

export const MENU_SUB_CONTENT_CLASS = `${MENU_CONTENT_CLASS} z-[60]`

export const MENU_ITEM_CLASS =
  'group flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] text-[var(--color-fg)] outline-none select-none data-[highlighted]:bg-[var(--color-accent-strong)] data-[highlighted]:text-white data-[disabled]:pointer-events-none data-[disabled]:opacity-40'

export const MENU_ITEM_DANGER_CLASS =
  'group flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] text-[var(--color-danger)] outline-none select-none data-[highlighted]:bg-[var(--color-danger)] data-[highlighted]:text-white data-[disabled]:pointer-events-none data-[disabled]:opacity-40'
