export const GAP = 12

/** Row height to aim for. Wide: three 3:2 landscapes to a row. Narrow (< 700 px): a landscape gets the
 *  whole row, or two share one while picking. */
export function rowTarget(width: number, pick = false): number {
  if (width >= 700) return Math.round((width - 2 * GAP) / 4.5)
  return pick ? Math.round(width * 0.3) : Math.min(260, Math.round(width * 0.6))
}

interface Sized { width: number; height: number }

/** Justified layout: rows of equal height that fill the width. A row ends once it is no taller than
 *  `target`; with `closest`, it ends one photo earlier when that height is nearer the target. */
export function layout<T extends Sized>(photos: T[], width: number, target: number, { closest = false } = {}): { items: T[]; height: number }[] {
  const rows: { items: T[]; height: number }[] = []
  const fit = (n: number, ratios: number) => (width - GAP * (n - 1)) / ratios
  let row: T[] = []
  let sum = 0
  for (const p of photos) {
    const ar = p.width / p.height
    const h = fit(row.length + 1, sum + ar)
    if (h > target) {
      row.push(p)
      sum += ar
      continue
    }
    if (closest && row.length && fit(row.length, sum) - target < target - h) {
      rows.push({ items: row, height: fit(row.length, sum) })
      row = [p]
      sum = ar
      if (fit(1, ar) <= target) {
        rows.push({ items: row, height: fit(1, ar) })
        row = []
        sum = 0
      }
      continue
    }
    row.push(p)
    rows.push({ items: row, height: h })
    row = []
    sum = 0
  }
  // cap the last row's height at the previous row's
  if (row.length) rows.push({ items: row, height: Math.min(rows.length ? rows[rows.length - 1].height : target, fit(row.length, sum)) })
  return rows
}
