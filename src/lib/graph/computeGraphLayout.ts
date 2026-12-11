import type { Commit } from '@/types/git'
import { laneColor } from '@/lib/utils'
import { formatRefLabel } from '@shared/git/refLabel'
import type { GraphEdgeKind } from './graphEdgePath'

export interface GraphEdge {
  fromLane: number
  toLane: number
  color: string
  kind: GraphEdgeKind
}

export interface GraphNode {
  sha: string
  row: number
  lane: number
  color: string
}

/** Lane expectations after the last processed row — used to extend layout incrementally. */
export interface GraphLaneState {
  lanes: (string | null)[]
}

export interface GraphLayout {
  /** Indexed by row (commits are newest-first). */
  nodes: GraphNode[]
  /** bands[i] holds the edge segments drawn in the band below row i. */
  bands: GraphEdge[][]
  maxLanes: number
  laneState?: GraphLaneState
}

/**
 * Color of an edge segment. Straight and merge segments belong to the lane they
 * target, but a convergence is the branch's own history reaching back into the
 * lane it forked from, so it keeps the straying lane's color.
 */
export function edgeColor(fromLane: number, toLane: number, kind: GraphEdgeKind): string {
  return laneColor(kind === 'converge' ? fromLane : toLane)
}

interface LaneContext {
  lanes: (string | null)[]
  /** Lanes carrying HEAD's first-parent chain, which wins a shared parent. */
  headLanes: boolean[]
  waitingShas: Set<string>
  setLane: (index: number, sha: string | null, headLane?: boolean) => void
  laneWaitingFor: (sha: string) => number
  firstFree: () => number
}

function createLaneContext(
  initialLanes?: (string | null)[],
  initialHeadLanes?: boolean[],
): LaneContext {
  const lanes = initialLanes ? [...initialLanes] : []
  const headLanes = initialLanes
    ? initialLanes.map((_, index) => initialHeadLanes?.[index] === true)
    : []
  const waitingShas = new Set<string>()
  for (const sha of lanes) {
    if (sha != null) waitingShas.add(sha)
  }

  const setLane = (index: number, sha: string | null, headLane = false): void => {
    const prev = lanes[index]
    if (prev != null) waitingShas.delete(prev)
    lanes[index] = sha
    headLanes[index] = sha != null && headLane
    if (sha != null) waitingShas.add(sha)
  }

  const laneWaitingFor = (sha: string): number => {
    let fallback = -1
    for (let j = 0; j < lanes.length; j++) {
      if (lanes[j] !== sha) continue
      // Several lanes can wait for the same shared parent. Keeping HEAD's lane
      // makes the checked-out branch run straight through the fork while other
      // branches curve into it.
      if (headLanes[j]) return j
      if (fallback === -1) fallback = j
    }
    return fallback
  }

  const firstFree = (): number => {
    const idx = lanes.indexOf(null)
    return idx === -1 ? lanes.length : idx
  }

  return { lanes, headLanes, waitingShas, setLane, laneWaitingFor, firstFree }
}

function assignNodes(
  commits: Commit[],
  startRow: number,
  ctx: LaneContext,
  nodes: GraphNode[],
  laneOf: Map<string, number>,
  headCommitIndex: number,
): number {
  let maxLanes = 0
  for (let i = 0; i < startRow; i++) {
    const node = nodes[i]
    if (node) maxLanes = Math.max(maxLanes, node.lane + 1)
  }

  for (let i = startRow; i < commits.length; i++) {
    const commit = commits[i]
    let myLane = ctx.laneWaitingFor(commit.sha)
    let onHeadChain = myLane !== -1 && ctx.headLanes[myLane]
    if (myLane === -1) {
      myLane = ctx.firstFree()
      if (myLane === ctx.lanes.length) ctx.lanes.push(null)
      ctx.setLane(myLane, commit.sha)
    }
    if (i === headCommitIndex) onHeadChain = true

    for (let j = 0; j < ctx.lanes.length; j++) {
      if (j !== myLane && ctx.lanes[j] === commit.sha) ctx.setLane(j, null)
    }

    laneOf.set(commit.sha, myLane)
    nodes[i] = { sha: commit.sha, row: i, lane: myLane, color: laneColor(myLane) }

    const parents = commit.parents
    if (parents.length === 0) {
      ctx.setLane(myLane, null)
    } else {
      ctx.setLane(myLane, parents[0], onHeadChain)
      for (let p = 1; p < parents.length; p++) {
        const parent = parents[p]
        if (!ctx.waitingShas.has(parent)) {
          const lane = ctx.firstFree()
          if (lane === ctx.lanes.length) ctx.lanes.push(null)
          ctx.setLane(lane, parent)
        }
      }
    }

    while (ctx.lanes.length > 0 && ctx.lanes[ctx.lanes.length - 1] === null) ctx.lanes.pop()
    maxLanes = Math.max(maxLanes, ctx.lanes.length)
  }

  return Math.max(maxLanes, 1)
}

function assignEdges(
  commits: Commit[],
  nodes: GraphNode[],
  laneOf: Map<string, number>,
  rowOf: Map<string, number>,
  bands: GraphEdge[][],
  seen: Set<string>[],
  startRow: number,
): void {
  const pushEdge = (
    band: number,
    fromLane: number,
    toLane: number,
    kind: GraphEdgeKind,
  ): void => {
    const key = `${fromLane}>${toLane}:${kind}`
    if (seen[band].has(key)) return
    seen[band].add(key)
    bands[band].push({ fromLane, toLane, color: edgeColor(fromLane, toLane, kind), kind })
  }

  for (let i = startRow; i < commits.length; i++) {
    const lc = nodes[i].lane
    const commit = commits[i]
    for (let pi = 0; pi < commit.parents.length; pi++) {
      const parent = commit.parents[pi]
      const rp = rowOf.get(parent)
      if (rp === undefined) continue
      const lp = laneOf.get(parent)!

      let kind: GraphEdgeKind = 'straight'
      if (lc !== lp) {
        // A merge's extra parents fan out; every other lane shift is the
        // branch stepping into the lane reserved by its shared parent.
        kind = commit.isMerge && pi > 0 ? 'merge' : 'converge'
      }

      if (kind === 'converge') {
        // Stay in the branch's own lane until the row where the shared parent
        // is reached, then turn into the parent lane. Drawing the diagonal
        // right below the branch tip would make the branch look like it forked
        // off the newest commit of the lane it actually rejoins much later.
        for (let r = i; r < rp - 1; r++) pushEdge(r, lc, lc, 'straight')
        pushEdge(rp - 1, lc, lp, 'converge')
        continue
      }

      // The edge itself already runs down the parent lane to the next row, so
      // band i needs no extra straight there: its butt cap would poke out
      // beside the corner radius and read as a second line following the arc.
      pushEdge(i, lc, lp, kind)
      for (let r = i + 1; r < rp; r++) pushEdge(r, lp, lp, 'straight')
    }
  }
}

function seedEdgeSeen(bands: GraphEdge[][]): Set<string>[] {
  return bands.map((band) => {
    const set = new Set<string>()
    for (const edge of band) {
      set.add(`${edge.fromLane}>${edge.toLane}:${edge.kind}`)
    }
    return set
  })
}

/**
 * Assigns commits to lanes (columns) and produces per-band edge segments for a
 * Multi-lane commit graph. Commits must be topologically sorted newest-first.
 * `headCommitIndex` keeps the checked-out branch's line straight through a
 * fork, so other branches are drawn curving into it.
 */
export function computeGraphLayout(commits: Commit[], headCommitIndex = -1): GraphLayout {
  const n = commits.length
  if (n === 0) {
    return { nodes: [], bands: [], maxLanes: 1, laneState: { lanes: [] } }
  }

  const rowOf = new Map<string, number>()
  for (let i = 0; i < n; i++) rowOf.set(commits[i].sha, i)

  const laneOf = new Map<string, number>()
  const nodes: GraphNode[] = new Array(n)
  const ctx = createLaneContext()
  const maxLanes = assignNodes(commits, 0, ctx, nodes, laneOf, headCommitIndex)

  const bands: GraphEdge[][] = Array.from({ length: n }, () => [])
  const seen = seedEdgeSeen(bands)
  assignEdges(commits, nodes, laneOf, rowOf, bands, seen, 0)

  return {
    nodes,
    bands,
    maxLanes,
    laneState: { lanes: [...ctx.lanes] },
  }
}

/**
 * Keeps HEAD's lane for the checked-out branch's own history.
 *
 * Commits above HEAD that are not ancestors of HEAD (another branch ahead on
 * the same linear history, or a lane reused by an unrelated branch) are moved
 * to a lane of their own. Their edges converge back into HEAD's lane at the
 * first shared commit, so the current branch's pending row and stashes never
 * sit on top of someone else's line.
 *
 * Commits that are shared history stay where they are: a branch ref pointing
 * into the ancestry (e.g. `origin/main` behind a checked-out `main`) must not
 * be pulled into its own lane, which would read as a fake fork.
 */
export function splitForeignHeadLane(
  commits: Commit[],
  layout: GraphLayout,
  headCommitIndex: number,
  headHasWip = false,
): GraphLayout {
  if (headCommitIndex < 0 || headCommitIndex >= commits.length) return layout
  const headLane = layout.nodes[headCommitIndex]?.lane
  if (headLane === undefined) return layout

  const rowOf = new Map<string, number>()
  commits.forEach((commit, index) => rowOf.set(commit.sha, index))

  const reachable = new Set<string>()
  const stack = [commits[headCommitIndex].sha]
  while (stack.length > 0) {
    const sha = stack.pop()!
    if (reachable.has(sha)) continue
    reachable.add(sha)
    const row = rowOf.get(sha)
    if (row !== undefined) stack.push(...commits[row].parents)
  }

  // A remote-tracking branch of the checked-out branch that is ahead of it
  // (e.g. `origin/main` after a fetch, before a pull) is the same line of
  // history: it must stay in HEAD's lane instead of reading as a fake fork.
  // Only the remote's first-parent chain up to HEAD counts, so a diverged
  // remote still gets its own lane. A WIP row means the local branch has work
  // the remote does not, so splitting it off is correct.
  const sameLine = new Set<string>()
  const headRef = headHasWip
    ? undefined
    : commits[headCommitIndex].refs.find((ref) => ref.type === 'localBranch' && ref.isHead)
  const headName = headRef ? formatRefLabel(headRef.name, 'localBranch') : null
  if (headName) {
    const headSha = commits[headCommitIndex].sha
    for (const commit of commits) {
      const tracksHead = commit.refs.some(
        (ref) =>
          ref.type === 'remoteBranch' &&
          formatRefLabel(ref.name, 'remoteBranch') === headName,
      )
      if (!tracksHead) continue
      const chain: string[] = []
      const seen = new Set<string>()
      let sha: string | undefined = commit.sha
      while (sha && sha !== headSha && !seen.has(sha)) {
        seen.add(sha)
        const row = rowOf.get(sha)
        if (row === undefined) break
        chain.push(sha)
        sha = commits[row].parents[0]
      }
      if (sha === headSha) for (const sameLineSha of chain) sameLine.add(sameLineSha)
    }
  }

  const moved = new Set(
    layout.nodes
      .filter((node, index) => {
        if (node.lane !== headLane || index === headCommitIndex) return false
        return !reachable.has(node.sha) && !sameLine.has(node.sha)
      })
      .map((node) => node.sha),
  )
  if (moved.size === 0) return layout

  // Park the segment next to the branch that merged it (the nearest commit
  // above that points at one of these commits), not at the far right edge of
  // the graph — a filtered view can leave many empty lanes there.
  let anchorLane = headLane
  let anchorRow = -1
  for (let row = 0; row < commits.length; row++) {
    if (moved.has(commits[row].sha)) continue
    if (!commits[row].parents.some((parent) => moved.has(parent))) continue
    if (row > anchorRow) {
      anchorRow = row
      anchorLane = layout.nodes[row]?.lane ?? anchorLane
    }
  }

  const movedRows = layout.nodes.flatMap((node, row) => (moved.has(node.sha) ? [row] : []))
  const firstRow = Math.min(...movedRows)
  const lastRow = Math.max(...movedRows)

  // The split lane must stay clear for the segment's whole run, not just its
  // own rows: its straight run continues down to the shared parent. Reusing a
  // lane that another branch occupies on the way there would visually chain
  // the moved commits into that branch (e.g. a feature tip drawn above the
  // remote branch it forked beside).
  let spanEnd = lastRow
  for (const row of movedRows) {
    for (const parent of commits[row].parents) {
      const parentRow = rowOf.get(parent)
      if (parentRow !== undefined && parentRow > spanEnd) spanEnd = parentRow
    }
  }

  const occupied = new Set<number>()
  layout.nodes.forEach((node, row) => {
    if (row >= firstRow && row <= spanEnd && !moved.has(node.sha)) occupied.add(node.lane)
  })
  for (let row = firstRow; row <= spanEnd; row++) {
    for (const edge of layout.bands[row] ?? []) {
      occupied.add(edge.fromLane)
      occupied.add(edge.toLane)
    }
  }
  let lane = Math.max(anchorLane + 1, headLane + 1)
  while (occupied.has(lane)) lane += 1

  const nodes = layout.nodes.map((node) =>
    moved.has(node.sha) ? { ...node, lane, color: laneColor(lane) } : node,
  )
  const laneOf = new Map(nodes.map((node) => [node.sha, node.lane]))
  const bands: GraphEdge[][] = Array.from({ length: commits.length }, () => [])
  assignEdges(commits, nodes, laneOf, rowOf, bands, seedEdgeSeen(bands), 0)

  let maxLanes = 1
  for (const node of nodes) maxLanes = Math.max(maxLanes, node.lane + 1)
  for (const band of bands) {
    for (const edge of band) {
      maxLanes = Math.max(maxLanes, edge.fromLane + 1, edge.toLane + 1)
    }
  }

  return {
    nodes,
    bands,
    maxLanes,
    laneState: layout.laneState,
  }
}

/**
 * Extends an existing layout with newly paginated commits without recomputing
 * earlier rows. Falls back to a full layout when lane state is unavailable.
 */
export function extendGraphLayout(
  existingCommits: Commit[],
  newCommits: Commit[],
  prevLayout: GraphLayout,
  headCommitIndex = -1,
): GraphLayout {
  if (newCommits.length === 0) return prevLayout

  const oldN = existingCommits.length
  if (
    !prevLayout.laneState ||
    prevLayout.nodes.length !== oldN ||
    prevLayout.bands.length !== oldN
  ) {
    return computeGraphLayout([...existingCommits, ...newCommits], headCommitIndex)
  }

  const commits = [...existingCommits, ...newCommits]
  const n = commits.length
  const rowOf = new Map<string, number>()
  for (let i = 0; i < n; i++) rowOf.set(commits[i].sha, i)

  const laneOf = new Map<string, number>()
  for (let i = 0; i < oldN; i++) {
    laneOf.set(prevLayout.nodes[i].sha, prevLayout.nodes[i].lane)
  }

  const nodes = [...prevLayout.nodes]
  nodes.length = n
  // The previous page was already remapped so HEAD sits in lane 0; its
  // first-parent chain continues in that lane as more commits arrive.
  const headLane = prevLayout.nodes[headCommitIndex]?.lane
  const headLanes = prevLayout.laneState.lanes.map((_, index) => index === headLane)
  const ctx = createLaneContext(prevLayout.laneState.lanes, headLanes)
  const maxLanes = Math.max(
    prevLayout.maxLanes,
    assignNodes(commits, oldN, ctx, nodes, laneOf, headCommitIndex),
  )

  // Edges are rebuilt from row 0 because a parent that was outside the previous
  // page has no edge yet: its straight run has to cross the bands already on
  // screen. Lane assignments are still reused, so only edge segments are redone.
  const bands: GraphEdge[][] = Array.from({ length: n }, () => [])
  const seen = seedEdgeSeen(bands)
  assignEdges(commits, nodes, laneOf, rowOf, bands, seen, 0)

  return {
    nodes,
    bands,
    maxLanes,
    laneState: { lanes: [...ctx.lanes] },
  }
}
