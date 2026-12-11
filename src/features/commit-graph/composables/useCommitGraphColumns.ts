import { computed, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { Eye, EyeOff, RotateCcw } from '@lucide/vue'
import type { MenuItem } from '@/components/ui/menu'
import type { CommitColumnWidthKey } from '@/lib/preferences'
import { translate } from '@/locales'
import { authorKey } from '@/lib/graph/authorKey'
import { graphAuthorOptions } from '@/lib/graph/authorOptions'
import { useRepositoryStore } from '@/stores/repository'
import { useUiStore } from '@/stores/ui'

const ROW_HORIZONTAL_PADDING = 24
/** Matches Tailwind `pl-3` on commit graph rows. */
export const ROW_LEFT_PADDING = ROW_HORIZONTAL_PADDING / 2
export function useCommitGraphColumns(scrollbarWidth: Ref<number>) {
  const ui = useUiStore()
  const repo = useRepositoryStore()
  const { columns, columnWidths } = storeToRefs(ui)

  const refsColumnWidth = computed(() => columnWidths.value.refs)
  const graphColumnWidth = computed(() => columnWidths.value.graph)

  /** Current git user, used by the "only my work" filter. */
  const myAuthorKey = computed(() =>
    repo.commitAuthor ? authorKey(repo.commitAuthor) : '',
  )

  /** Authors in the loaded window, plus hidden ones no longer on screen. */
  const authorOptions = computed(() => graphAuthorOptions(repo.commits, ui.hiddenAuthors))

  const authorMenu = computed<MenuItem[]>(() => {
    const hidden = new Set(ui.hiddenAuthors.map((author) => author.key))
    const items: MenuItem[] = authorOptions.value.map(({ key, author, label }) => ({
      label,
      avatar: author,
      checked: hidden.has(key),
      onSelect: () =>
        hidden.has(key) ? ui.unhideAuthor(key) : ui.hideAuthor({ key, label }),
    }))
    if (items.length === 0) {
      return [{ label: translate('graph.viewMenu.noAuthors'), disabled: true }]
    }
    if (hidden.size > 0) {
      items.push(
        { separator: true },
        {
          label: translate('graph.viewMenu.clearHiddenAuthors'),
          icon: EyeOff,
          onSelect: () => ui.clearHiddenAuthors(),
        },
      )
    }
    return items
  })

  function resetViewFilters(): void {
    ui.setGraphOnlyMyWork(false)
    ui.clearHiddenAuthors()
    ui.clearHiddenBranches(repo.repository?.path)
    ui.clearHiddenTags(repo.repository?.path)
    ui.clearHiddenRemotes(repo.repository?.path)
    ui.clearSoloRefs(repo.repository?.path)
  }

  const hiddenBranchCount = computed(
    () => ui.hiddenBranchIdsFor(repo.repository?.path).length,
  )
  const hiddenTagCount = computed(
    () => ui.hiddenTagNamesFor(repo.repository?.path).length,
  )
  const hiddenRemoteCount = computed(
    () => ui.hiddenRemoteNamesFor(repo.repository?.path).length,
  )
  const soloCount = computed(() => ui.soloRefsFor(repo.repository?.path).length)

  const viewMenu = computed<MenuItem[]>(() => {
    const items: MenuItem[] = [
      { heading: true, label: translate('graph.viewMenu.heading') },
      {
        label: translate('graph.viewMenu.onlyMyWork'),
        checked: ui.graphOnlyMyWork,
        disabled: !myAuthorKey.value,
        onSelect: () => ui.setGraphOnlyMyWork(!ui.graphOnlyMyWork),
      },
      { separator: true },
      {
        label: translate('graph.viewMenu.hiddenAuthors'),
        icon: EyeOff,
        children: authorMenu.value,
      },
    ]

    if (
      ui.graphOnlyMyWork ||
      ui.hiddenAuthors.length > 0 ||
      hiddenBranchCount.value > 0 ||
      hiddenTagCount.value > 0 ||
      hiddenRemoteCount.value > 0 ||
      soloCount.value > 0
    ) {
      items.push({ separator: true })
      if (soloCount.value > 0) {
        items.push({
          label: translate('graph.viewMenu.stopSoloing', { count: soloCount.value }),
          icon: Eye,
          onSelect: () => ui.clearSoloRefs(repo.repository?.path),
        })
      }
      if (hiddenBranchCount.value > 0) {
        items.push({
          label: translate('graph.viewMenu.showHiddenBranches', {
            count: hiddenBranchCount.value,
          }),
          icon: Eye,
          onSelect: () => ui.clearHiddenBranches(repo.repository?.path),
        })
      }
      if (hiddenTagCount.value + hiddenRemoteCount.value > 0) {
        items.push({
          label: translate('graph.viewMenu.showHiddenRefs', {
            count: hiddenTagCount.value + hiddenRemoteCount.value,
          }),
          icon: Eye,
          onSelect: () => {
            ui.clearHiddenTags(repo.repository?.path)
            ui.clearHiddenRemotes(repo.repository?.path)
          },
        })
      }
      items.push({
        label: translate('graph.viewMenu.resetFilters'),
        icon: RotateCcw,
        onSelect: resetViewFilters,
      })
    }

    items.push(
      { separator: true },
      {
        label: translate('common.labels.author'),
        checked: ui.isColumnVisible('author'),
        onSelect: () => ui.toggleColumn('author'),
      },
      {
        label: translate('graph.columnMenu.sha'),
        checked: ui.isColumnVisible('sha'),
        onSelect: () => ui.toggleColumn('sha'),
      },
      {
        label: translate('graph.columnMenu.when'),
        checked: ui.isColumnVisible('when'),
        onSelect: () => ui.toggleColumn('when'),
      },
      { separator: true },
      {
        label: translate('graph.columnMenu.timeIndicators'),
        checked: ui.showTimeMarkers,
        onSelect: () => ui.toggleTimeMarkers(),
      },
      {
        label: translate('graph.columnMenu.mergeIndicators'),
        checked: ui.showMergeIndicators,
        onSelect: () => ui.toggleMergeIndicators(),
      },
    )

    return items
  })

  /**
   * Rightmost visible column. It stretches to fill the remaining viewport
   * width so the graph always occupies 100% of the available space.
   */
  const fillColumn = computed<CommitColumnWidthKey>(() => {
    if (columns.value.when) return 'when'
    if (columns.value.sha) return 'sha'
    if (columns.value.author) return 'author'
    return 'commit'
  })

  const columnsWidth = computed(() => {
    let width =
      refsColumnWidth.value + graphColumnWidth.value + columnWidths.value.commit
    if (columns.value.author) width += columnWidths.value.author
    if (columns.value.sha) width += columnWidths.value.sha
    if (columns.value.when) width += columnWidths.value.when
    return width
  })

  /**
   * The header scroll viewport spans the full width; the body loses the
   * vertical scrollbar. Both include that difference as padding so the header
   * and rows keep identical column areas all the way to the right edge.
   */
  const headerContentWidth = computed(
    () => columnsWidth.value + ROW_HORIZONTAL_PADDING + scrollbarWidth.value,
  )

  /** Rows fill the full body width minus the same 12px edge padding. */
  const rowContentWidth = computed(
    () => columnsWidth.value + ROW_HORIZONTAL_PADDING,
  )

  function resizeColumn(key: CommitColumnWidthKey, deltaX: number): void {
    ui.setColumnWidth(key, columnWidths.value[key] + deltaX)
  }

  return {
    columns,
    columnWidths,
    refsColumnWidth,
    graphColumnWidth,
    viewMenu,
    fillColumn,
    headerContentWidth,
    rowContentWidth,
    resizeColumn,
  }
}
