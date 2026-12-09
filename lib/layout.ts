export const GAP = 12

interface Sized { width: number; height: number }

/** Justified layout: rows of equal height that fill the width. */
export function layout<T extends Sized>(photos: T[], width: number, target: number): { items: T[]; height: number }[] {
  const rows: { items: T[]; height: number }[] = []
  let row: T[] = []
  let sum = 0
  for (const p of photos) {
    row.push(p)
    sum += p.width / p.height
    const h = (width - GAP * (row.length - 1)) / sum
    if (h <= target) {
      rows.push({ items: row, height: h })
      row = []
      sum = 0
    }
  }
  // cap the last row's height at the previous row's
  if (row.length) rows.push({ items: row, height: Math.min(rows.length ? rows[rows.length - 1].height : target, (width - GAP * (row.length - 1)) / sum) })
  return rows
}
