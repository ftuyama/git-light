import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'

export function useCommitGraphSelection() {
  const repo = useRepositoryStore()
  const selection = useSelectionStore()
  const { selectedSha, hoveredSha, compareRange } = storeToRefs(selection)

  function selectRow(sha: string, event?: MouseEvent): void {
    if (event?.shiftKey && selectedSha.value && selectedSha.value !== sha) {
      selection.selectWithShift(sha)
      return
    }
    if (selectedSha.value === sha) {
      selection.select(null)
      return
    }
    // First click selects it to view the commit; when its row sits outside the
    // graph viewport, glide it to the middle so the change is visible.
    selection.revealCommitIfOutside(sha)
  }

  function selectPendingRow(): void {
    selection.select(null)
  }

  function selectStashRow(stashId: string): void {
    selection.selectStash(selection.selectedStash === stashId ? null : stashId)
  }

  function rowClasses(commitIndex: number): string {
    const sha = repo.graphView.commits[commitIndex]?.sha
    const isSelected = selectedSha.value === sha
    const isHovered = hoveredSha.value === sha
    const range = compareRange.value
    const inCompare = range && (sha === range.fromSha || sha === range.toSha)

    if (isSelected) return 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
    if (inCompare) return 'border-[var(--color-info)] bg-[var(--color-info)]/10'
    if (isHovered) return 'border-transparent bg-[var(--color-hover)]/35'
    return 'border-transparent hover:bg-[var(--color-hover)]/25'
  }

  return { selectedSha, selectRow, selectPendingRow, selectStashRow, rowClasses, selection }
}

export function useCommitGraphState() {
  const repo = useRepositoryStore()
  const selection = useSelectionStore()
  const { selectedSha, selectedStash } = storeToRefs(selection)

  // Only a repository open/switch blanks the graph. A branch checkout keeps
  // the current rows on screen: the snapshot replaces them atomically, so
  // flashing the skeleton would just discard the scroll position for nothing.
  // The toolbar already spins its branch picker while `branchSwitching` is set.
  const showLoading = computed(() => repo.loading)
  const hasPendingRow = computed(() => repo.hasPendingChanges && repo.graphView.headIndex >= 0)
  const headIndex = computed(() => repo.graphView.headIndex)
  const pendingRowSelected = computed(
    () => hasPendingRow.value && !selectedSha.value && !selectedStash.value,
  )

  return { repo, showLoading, hasPendingRow, headIndex, pendingRowSelected }
}
