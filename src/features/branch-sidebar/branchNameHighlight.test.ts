import { describe, expect, it } from 'vitest'
import { highlightBranchName } from './branchNameHighlight'

describe('highlightBranchName', () => {
  it('returns a single plain segment without a query', () => {
    expect(highlightBranchName('main', '')).toEqual([{ text: 'main', match: false }])
  })

  it('highlights a match inside the name', () => {
    expect(highlightBranchName('rerun-qa-checks', 'qa')).toEqual([
      { text: 'rerun-', match: false },
      { text: 'qa', match: true },
      { text: '-checks', match: false },
    ])
  })

  it('highlights every occurrence and ignores case', () => {
    expect(highlightBranchName('QA/qa-checks', 'qa')).toEqual([
      { text: 'QA', match: true },
      { text: '/', match: false },
      { text: 'qa', match: true },
      { text: '-checks', match: false },
    ])
  })

  it('returns the whole name plain when nothing matches', () => {
    expect(highlightBranchName('main', 'qa')).toEqual([{ text: 'main', match: false }])
  })
})
