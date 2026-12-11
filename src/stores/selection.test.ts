import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSelectionStore } from './selection'

describe('selection reveal requests', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('revealCommit selects the commit and always centers it', () => {
    const selection = useSelectionStore()

    selection.revealCommit('abc1234')

    expect(selection.selectedSha).toBe('abc1234')
    expect(selection.revealRequest).toEqual({
      sha: 'abc1234',
      token: 1,
      mode: 'center',
    })
  })

  it('bumps the token when the same commit is revealed again', () => {
    const selection = useSelectionStore()

    selection.revealCommit('abc1234')
    selection.revealCommit('abc1234')

    expect(selection.revealRequest).toEqual({
      sha: 'abc1234',
      token: 2,
      mode: 'center',
    })
  })

  it('revealCommitIfOutside centers only an off-screen commit', () => {
    const selection = useSelectionStore()

    selection.revealCommitIfOutside('abc1234')

    expect(selection.selectedSha).toBe('abc1234')
    expect(selection.revealRequest).toEqual({
      sha: 'abc1234',
      token: 1,
      mode: 'center-if-outside',
    })
  })

  it('selectBranch centers the tip and keeps the branch highlighted', () => {
    const selection = useSelectionStore()

    selection.selectBranch('local:feature', 'abc1234')

    expect(selection.selectedBranchId).toBe('local:feature')
    expect(selection.selectedSha).toBe('abc1234')
    expect(selection.revealRequest).toEqual({
      sha: 'abc1234',
      token: 1,
      mode: 'center',
    })
  })

  it('toggles commits into the batch selection and clears it back to one', () => {
    const selection = useSelectionStore()

    selection.select('a')
    selection.toggleSha('b')
    selection.toggleSha('c')

    expect(selection.selectedShas).toEqual(['a', 'b', 'c'])
    expect(selection.hasMultiSelection).toBe(true)

    selection.toggleSha('b')
    expect(selection.selectedShas).toEqual(['a', 'c'])

    selection.clearMultiSelection()
    expect(selection.selectedShas).toEqual(['c'])
    expect(selection.hasMultiSelection).toBe(false)
  })

  it('selecting a single row collapses a batch selection', () => {
    const selection = useSelectionStore()

    selection.select('a')
    selection.toggleSha('b')
    selection.select('c')

    expect(selection.selectedShas).toEqual(['c'])
  })
})
