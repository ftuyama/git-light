import { computed } from 'vue'
import type { MenuItem } from '@/components/ui/menu'
import {
  SECTION_KEYS,
  SECTION_LABEL_KEYS,
  type SectionKey,
} from '@/lib/preferences'
import { translate } from '@/locales'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'

export function useSidebarSectionMenu() {
  const ui = useUiStore()
  const repo = useRepositoryStore()
  const selection = useSelectionStore()

  const sectionMenu = computed<MenuItem[]>(() =>
    SECTION_KEYS.map((key) => ({
      label: translate(SECTION_LABEL_KEYS[key]),
      checked: ui.isSectionVisible(key),
      onSelect: () => ui.toggleSectionVisible(key),
    })),
  )

  /** Section visibility plus the actions that belong to that section header. */
  function sectionMenuFor(key: SectionKey): MenuItem[] {
    if (key !== 'stashes') return sectionMenu.value

    const path = repo.repository?.path
    const stashes = repo.stashes
    const hidden = new Set(ui.hiddenStashShasFor(path))
    const hiddenCount = stashes.filter((stash) => hidden.has(stash.sha)).length

    return [
      ...sectionMenu.value,
      { separator: true },
      {
        label: translate('branches.stashes.hideAll'),
        disabled: stashes.length === 0 || hiddenCount >= stashes.length,
        onSelect: () => {
          if (selection.selectedStash) selection.selectStash(null)
          ui.hideAllStashes(
            path,
            stashes.map((stash) => stash.sha),
          )
        },
      },
      {
        label: translate('branches.stashes.showAll'),
        disabled: hiddenCount === 0,
        onSelect: () => ui.clearHiddenStashes(path),
      },
    ]
  }

  return { sectionMenu, sectionMenuFor }
}
