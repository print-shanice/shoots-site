/** Index i wrapped into 0..n-1. */
export function wrap(i: number, n: number): number {
  return ((i % n) + n) % n
}

/** Indices to keep mounted: the neighbours (so a step in either direction can fade in) and the one fading out. */
export function around(cur: number, n: number, leaving: number | null = null): number[] {
  if (n === 0) return []
  const out: number[] = []
  for (const i of [cur - 1, cur, cur + 1, leaving]) {
    if (i === null) continue
    const w = wrap(i, n)
    if (!out.includes(w)) out.push(w)
  }
  return out
}
