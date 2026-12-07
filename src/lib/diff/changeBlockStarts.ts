/**
 * First row index of each contiguous block of changed rows, in row order.
 * The diff navigator steps between these so a multi-line edit counts as one
 * change, matching what the eye reads as "the next change".
 */
export function changeBlockStarts(changed: readonly boolean[]): number[] {
  const starts: number[] = []
  let previousWasChanged = false
  for (let index = 0; index < changed.length; index++) {
    const isChanged = changed[index]!
    if (isChanged && !previousWasChanged) starts.push(index)
    previousWasChanged = isChanged
  }
  return starts
}
