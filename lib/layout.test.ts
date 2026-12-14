import { describe, expect, it } from 'vitest'
import { GAP, layout, rowTarget } from './layout'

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

  describe('closest', () => {
    const land = ph(3, 2)
    const port = ph(2, 3)

    it('gives a landscape photo a row of its own when that is nearer the target', () => {
      // alone: 233px, two side by side: 112px; target 209
      const rows = layout([land, land, land], 349, 209, { closest: true })
      expect(rows.map((r) => r.items.length)).toEqual([1, 1, 1])
      expect(rows[0].height).toBeCloseTo(349 / 1.5, 6)
    })

    it('pairs portraits rather than going three across', () => {
      const rows = layout([port, port, port, port], 349, 209, { closest: true })
      expect(rows.map((r) => r.items.length)).toEqual([2, 2])
    })

    it('gives a panorama that follows its own row', () => {
      const rows = layout([land, ph(4, 1), land], 349, 209, { closest: true })
      expect(rows.map((r) => r.items.length)).toEqual([1, 1, 1])
      expect(rows[1].height).toBeCloseTo(349 / 4, 6)
    })

    it('still fills the width on every row but the last and keeps the order', () => {
      const rows = layout(photos, 349, 209, { closest: true })
      for (const r of rows.slice(0, -1)) expect(rowWidth(r)).toBeCloseTo(349, 6)
      expect(rows.flatMap((r) => r.items)).toEqual(photos)
      const last = rows[rows.length - 1]
      expect(rowWidth(last)).toBeLessThanOrEqual(349 + 1e-6)
    })

    it('matches the default layout when ending the row late is already nearest', () => {
      // three across: 217px, two: 329px; target 260
      const four = [land, land, land, land]
      expect(layout(four, 1000, 260, { closest: true })).toEqual(layout(four, 1000, 260))
    })
  })
})

describe('rowTarget', () => {
  const land = ph(3, 2)

  it('puts three landscapes to a row on wide screens', () => {
    for (const width of [700, 950, 1100, 1366, 1900, 2500]) {
      const rows = layout(Array(9).fill(land), width, rowTarget(width), { closest: true })
      expect(rows.map((r) => r.items.length), `${width}px`).toEqual([3, 3, 3])
    }
  })

  it('gives a landscape the whole row on a phone, and two while picking', () => {
    for (const width of [350, 390, 430]) {
      expect(layout([land, land], width, rowTarget(width), { closest: true }).map((r) => r.items.length)).toEqual([1, 1])
      expect(layout([land, land], width, rowTarget(width, true), { closest: true }).map((r) => r.items.length)).toEqual([2])
    }
  })
})
