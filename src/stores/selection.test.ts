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
})
