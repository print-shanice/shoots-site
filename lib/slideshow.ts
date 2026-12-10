/** Indices to keep mounted: the neighbours (so a step in either direction can fade in) and the one fading out. */
export function around(cur: number, n: number, leaving: number | null = null): number[] {
  const out: number[] = []
  for (const i of [cur - 1, cur, cur + 1, leaving]) {
    if (i !== null && i >= 0 && i < n && !out.includes(i)) out.push(i)
  }
  return out
}
