/** Locates the HEAD commit row, by SHA or by the `isHead` ref. */
export function headCommitIndex(
  commits: { sha: string; refs: { isHead?: boolean }[] }[],
  headSha?: string,
): number {
  if (headSha) {
    const bySha = commits.findIndex((c) => c.sha === headSha)
    if (bySha >= 0) return bySha
  }
  return commits.findIndex((c) => c.refs.some((r) => r.isHead))
}
