/**
 * Row model for the commit graph list.
 *
 * Order (top to bottom): commits newest-first, with each dirty worktree's WIP
 * row and each stash inserted immediately above the commit they belong to
 * (GitKraken-style). The uncommitted-changes (pending) row hangs directly above
 * HEAD — not at the very top — so its connector never runs across branches that
 * happen to be newer than the checked-out commit. Stashes whose base commit is
 * not loaded fall back to the top of the commit list.
 */

export type GraphRow =
  | { kind: 'pending' }
  | { kind: 'worktree'; worktreeId: string; commitIndex: number }
  | { kind: 'stash'; stashIndex: number }
  | { kind: 'commit'; commitIndex: number }

import { buildCommitIndex } from './commitIndex'

export interface WorktreeWipAnchor {
  worktreeId: string
  commitIndex: number
}

export function buildGraphRows(
  commits: { sha: string }[],
  hasPendingRow: boolean,
  stashes: { baseSha: string | null }[],
  worktrees: WorktreeWipAnchor[] = [],
  headIndex = -1,
): GraphRow[] {
  const indexBySha = buildCommitIndex(commits)
  const byBase = new Map<number, number[]>()
  const unanchored: number[] = []
  for (let i = 0; i < stashes.length; i++) {
    const baseSha = stashes[i].baseSha
    const baseIndex = baseSha ? (indexBySha.get(baseSha) ?? -1) : -1
    if (baseIndex >= 0) {
      const list = byBase.get(baseIndex) ?? []
      list.push(i)
      byBase.set(baseIndex, list)
    } else {
      unanchored.push(i)
    }
  }

  const wipsByCommit = new Map<number, string[]>()
  for (const worktree of worktrees) {
    if (worktree.commitIndex < 0 || worktree.commitIndex >= commits.length) continue
    const list = wipsByCommit.get(worktree.commitIndex) ?? []
    list.push(worktree.worktreeId)
    wipsByCommit.set(worktree.commitIndex, list)
  }

  // The pending row belongs to the checked-out branch, so it hangs directly
  // above HEAD. Putting it at the very top would draw its connector across
  // unrelated branches when HEAD is not the newest loaded commit.
  const pendingAtHead = hasPendingRow && headIndex >= 0 && headIndex < commits.length

  const rows: GraphRow[] = []
  if (hasPendingRow && !pendingAtHead) rows.push({ kind: 'pending' })
  for (const stashIndex of unanchored) rows.push({ kind: 'stash', stashIndex })
  for (let commitIndex = 0; commitIndex < commits.length; commitIndex++) {
    if (pendingAtHead && commitIndex === headIndex) rows.push({ kind: 'pending' })
    for (const stashIndex of byBase.get(commitIndex) ?? []) {
      rows.push({ kind: 'stash', stashIndex })
    }
    for (const worktreeId of wipsByCommit.get(commitIndex) ?? []) {
      rows.push({ kind: 'worktree', worktreeId, commitIndex })
    }
    rows.push({ kind: 'commit', commitIndex })
  }
  return rows
}

/** Maps each commit index to its virtual row index. */
export function commitVirtualIndexByCommit(rows: GraphRow[]): Map<number, number> {
  const map = new Map<number, number>()
  rows.forEach((row, virtualIndex) => {
    if (row.kind === 'commit') map.set(row.commitIndex, virtualIndex)
  })
  return map
}

/** Maps each stash index to its virtual row index. */
export function stashVirtualIndexByStash(rows: GraphRow[]): Map<number, number> {
  const map = new Map<number, number>()
  rows.forEach((row, virtualIndex) => {
    if (row.kind === 'stash') map.set(row.stashIndex, virtualIndex)
  })
  return map
}
