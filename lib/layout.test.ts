import { describe, expect, it } from 'vitest'
import { GAP, layout } from './layout'

const ph = (w: number, h: number) => ({ width: w, height: h })
const rowWidth = (r: { items: { width: number; height: number }[]; height: number }) =>
  r.items.reduce((s, p) => s + (r.height * p.width) / p.height, 0) + GAP * (r.items.length - 1)

describe('layout', () => {
  const photos = [ph(3, 2), ph(2, 3), ph(3, 2), ph(1, 1), ph(16, 9), ph(3, 2), ph(2, 3), ph(3, 2), ph(4, 3)]

  it('fills the width exactly on every row but the last', () => {
    const rows = layout(photos, 1000, 260)
    expect(rows.length).toBeGreaterThan(1)
    for (const r of rows.slice(0, -1)) {
      expect(rowWidth(r)).toBeCloseTo(1000, 6)
      expect(r.height).toBeLessThanOrEqual(260)
    }
  })

  it('keeps every photo once, in order', () => {
    expect(layout(photos, 1000, 260).flatMap((r) => r.items)).toEqual(photos)
  })

  it('never makes the last row taller than the one above or wider than the page', () => {
    const rows = layout(photos, 1000, 260)
    const last = rows[rows.length - 1]
    expect(last.height).toBeLessThanOrEqual(rows[rows.length - 2].height)
    expect(rowWidth(last)).toBeLessThanOrEqual(1000 + 1e-6)
  })

  it('handles a single photo and no photos', () => {
    expect(layout([], 1000, 260)).toEqual([])
    const [one] = layout([ph(3, 2)], 1000, 260)
    expect(one.height).toBe(260)
  })
})
