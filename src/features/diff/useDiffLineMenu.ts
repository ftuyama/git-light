import type { Ref } from 'vue'
import { Command, Copy, Minus, Plus, Trash2 } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { MenuItem } from '@/components/ui/menu'
import { isMacPlatform } from '@/lib/platform'
import { useUiStore } from '@/stores/ui'

export interface DiffLineMenuTarget {
  type: string
  content: string
  hunkIndex: number
  lineIndices: number[]
}

export interface DiffLineMenuActions {
  canStage: Ref<boolean>
  canPartialStage: Ref<boolean>
  canDiscard: Ref<boolean>
  stageLines: (hunkIndex: number, lineIndices: number[]) => Promise<void>
  unstageLines: (hunkIndex: number, lineIndices: number[]) => Promise<void>
  discardLines: (hunkIndex: number, lineIndices: number[]) => Promise<void>
}

/** Context-menu items shared by unified and split diff line rows. */
export function useDiffLineMenu(actions: DiffLineMenuActions) {
  const { t } = useI18n()
  const ui = useUiStore()
  const copyShortcut = isMacPlatform() ? '⌘C' : 'Ctrl+C'

  function copyLine(target: DiffLineMenuTarget): void {
    const selected = window.getSelection()?.toString()
    const text = selected && selected.length > 0 ? selected : target.content
    void navigator.clipboard?.writeText(text)
  }

  return (target: DiffLineMenuTarget): MenuItem[] => {
    const items: MenuItem[] = []
    const changed =
      (target.type === 'add' || target.type === 'del') &&
      target.hunkIndex >= 0 &&
      target.lineIndices.length > 0

    if (changed) {
      if (actions.canDiscard.value) {
        items.push({
          label: t('diff.discard.discardLine'),
          icon: Trash2,
          danger: true,
          onSelect: () =>
            void actions.discardLines(target.hunkIndex, target.lineIndices),
        })
      }
      if (actions.canPartialStage.value) {
        const stage = actions.canStage.value
        items.push({
          label: t(stage ? 'diff.stage.stageLine' : 'diff.stage.unstageLine'),
          icon: stage ? Plus : Minus,
          onSelect: () => {
            if (stage) void actions.stageLines(target.hunkIndex, target.lineIndices)
            else void actions.unstageLines(target.hunkIndex, target.lineIndices)
          },
        })
      }
    }

    if (items.length > 0) items.push({ separator: true })
    items.push(
      {
        label: t('common.actions.copy'),
        icon: Copy,
        shortcut: copyShortcut,
        onSelect: () => copyLine(target),
      },
      {
        label: t('palette.title'),
        icon: Command,
        shortcut: 'F1',
        onSelect: () => ui.toggleCommandPalette(),
      },
    )
    return items
  }
}
