import { expect, test } from '@playwright/test'
import { open } from './helpers'

// at least two whole trips must fit on screen, masthead included
for (const [width, height] of [[1470, 830], [1190, 675], [1024, 640], [390, 700]]) {
  test(`two trips fit at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, '/')
    // layout boxes, unaffected by the reveal transforms
    const bottom = await page.locator('section.chapter').nth(1).evaluate((el) => {
      const e = el as HTMLElement
      return e.offsetTop + e.offsetHeight
    })
    expect(bottom).toBeLessThanOrEqual(height)
  })
}

for (const width of [1190, 390]) {
  test(`trip rows are even and uncropped at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page, '/trip/alps-2026')
    const rows = await page.locator('.rows .row').evaluateAll((rs) =>
      rs.map((r) => ({
        width: (r.parentElement as HTMLElement).clientWidth,
        tiles: [...r.querySelectorAll<HTMLElement>('.tile')].map((t) => {
          const img = t.querySelector('img')!
          return { w: t.offsetWidth, h: t.offsetHeight, left: t.offsetLeft, ratio: img.naturalWidth / img.naturalHeight || Number(img.getAttribute('width')) / Number(img.getAttribute('height')) }
        }),
      })),
    )
    expect(rows.length).toBeGreaterThan(1)
    rows.forEach((row, i) => {
      const heights = new Set(row.tiles.map((t) => t.h))
      expect(heights.size, `row ${i} has one height`).toBe(1)
      for (const t of row.tiles) expect(Math.abs(t.w / t.h - t.ratio), `row ${i} tile keeps its shape`).toBeLessThan(0.02)
      const last = row.tiles[row.tiles.length - 1]
      const right = last.left + last.w - row.tiles[0].left
      if (i < rows.length - 1) expect(Math.abs(right - row.width), `row ${i} fills the width`).toBeLessThanOrEqual(2)
      else expect(right).toBeLessThanOrEqual(row.width + 1)
    })
  })
}

test('each strip photo fills its slot, no wider or narrower', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await open(page, '/')
  const slots = await page.locator('.strip > a').evaluateAll((as) =>
    as.map((a) => {
      const f = a.querySelector('.frame') as HTMLElement
      const img = f.querySelector('img')!
      return { link: (a as HTMLElement).offsetWidth, frame: f.offsetWidth, h: f.offsetHeight, ratio: Number(img.getAttribute('width')) / Number(img.getAttribute('height')) }
    }),
  )
  expect(slots.length).toBeGreaterThan(0)
  for (const s of slots) {
    expect(Math.abs(s.link - s.frame)).toBeLessThanOrEqual(1)
    expect(Math.abs(s.frame / s.h - s.ratio)).toBeLessThan(0.02)
  }
})
