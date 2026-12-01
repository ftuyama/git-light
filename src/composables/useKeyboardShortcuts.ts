import { onBeforeUnmount, onMounted, toValue, type MaybeRefOrGetter } from 'vue'

export interface ShortcutHandler {
  /** Lowercase key, e.g. 'f', 'arrowdown'. */
  key: string
  meta?: boolean
  shift?: boolean
  alt?: boolean
  handler: (event: KeyboardEvent) => void
  /** Allow firing even while focused in an input/textarea. */
  allowInInput?: boolean
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

/**
 * While an aria-modal dialog is open, app shortcuts must not fire behind it:
 * ⌘1-9 could switch repositories under a destructive confirmation, and graph
 * navigation could move the selection under a settings overlay.
 */
function isBehindModal(target: EventTarget | null): boolean {
  const modal = document.querySelector('[role="dialog"][aria-modal="true"]')
  if (!modal) return false
  return !(target instanceof Node && modal.contains(target))
}

export function useKeyboardShortcuts(shortcuts: MaybeRefOrGetter<ShortcutHandler[]>): void {
  const onKeydown = (event: KeyboardEvent): void => {
    if (isBehindModal(event.target)) return
    const editable = isEditableTarget(event.target)
    for (const shortcut of toValue(shortcuts)) {
      if (editable && !shortcut.allowInInput) continue
      if (event.key.toLowerCase() !== shortcut.key) continue
      const meta = event.metaKey || event.ctrlKey
      if (!!shortcut.meta !== meta) continue
      if (!!shortcut.shift !== event.shiftKey) continue
      if (!!shortcut.alt !== event.altKey) continue
      event.preventDefault()
      shortcut.handler(event)
      return
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
