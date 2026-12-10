import { expect, test } from '@playwright/test'
import { OWNER_STATE, open } from './helpers'

test.use({ viewport: { width: 390, height: 560 }, hasTouch: true, isMobile: true })

test('rows below the fold are already shown on a touch screen', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  const below = await page.locator('.rows .row').evaluateAll((rs) =>
    rs.flatMap((r, i) => (r.getBoundingClientRect().top > window.innerHeight ? [i] : [])),
  )
  expect(below.length).toBeGreaterThan(0)
  await expect.poll(() => page.locator('.rows .row:not(.in)').count()).toBe(0)
  // a fling lands on rows that are fully there, not mid-fade
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const opacities = await page.locator('.rows .row').evaluateAll((rs, ids) => ids.map((i) => getComputedStyle(rs[i]).opacity), below)
  expect(opacities).toEqual(below.map(() => '1'))
})

test('a landscape photo spans the width on a phone', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  const first = await page.locator('.rows .row').first().evaluate((r) => ({
    tiles: r.querySelectorAll('.tile').length,
    width: (r.querySelector('.tile') as HTMLElement).offsetWidth,
    room: (r.parentElement as HTMLElement).clientWidth,
  }))
  expect(first.tiles).toBe(1)
  expect(Math.abs(first.width - first.room)).toBeLessThanOrEqual(1)
})

test('strips run to both screen edges and settle on a whole photo', async ({ page }) => {
  await open(page, '/')
  const strip = page.locator('[data-strip]').first()
  const s = await strip.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const first = el.querySelector(':scope > a')!.getBoundingClientRect()
    return { left: r.left, right: r.right, photo: first.left, snap: getComputedStyle(el).scrollSnapType, vw: document.documentElement.clientWidth }
  })
  expect(s.left).toBe(0)
  expect(s.right).toBe(s.vw)
  expect(s.photo).toBe(20)
  expect(s.snap).toBe('x mandatory')
})

test('front page photos are large on a phone and two trips still fit', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 708 })
  await open(page, '/')
  const frame = await page.locator('.strip .frame').first().evaluate((f) => (f as HTMLElement).offsetHeight)
  expect(frame).toBeGreaterThanOrEqual(205)
  const bottom = await page.locator('section.chapter').nth(1).evaluate((el) => (el as HTMLElement).offsetTop + (el as HTMLElement).offsetHeight)
  expect(bottom).toBeLessThanOrEqual(708)
})

test('a landscape photo never runs off a tall phone screen', async ({ page }) => {
  // home-screen app: no browser toolbars, so the page is taller
  await page.setViewportSize({ width: 402, height: 820 })
  await open(page, '/')
  const s = await page.locator('[data-strip]').first().evaluate((el) => {
    const a = el.querySelector(':scope > a')!.getBoundingClientRect()
    return { right: a.right, room: document.documentElement.clientWidth, h: a.height, w: a.width }
  })
  expect(s.w / s.h).toBeCloseTo(1.5, 1)
  expect(s.right).toBeLessThan(s.room - 24)
})

test('the home-screen app keeps the page clear of the status bar blur', async ({ page }) => {
  await expect.poll(async () => (await page.request.get('/manifest.webmanifest')).status()).toBe(200)
  // iOS sets navigator.standalone in a home-screen app
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await open(page, '/')
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1)
  expect(await page.locator('.mast').evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(40)
  await open(page, '/trip/alps-2026/a01')
  expect(await page.locator('.viewer .topnav').evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(40)
})

test.describe('signed in', () => {
  test.use({ storageState: OWNER_STATE })

  test('picking on a phone: more photos to a row, a bar and a sheet', async ({ page }) => {
    await open(page, '/trip/alps-2026')
    const perRow = () => page.locator('.rows .row').first().evaluate((r) => r.querySelectorAll('.tile').length)
    expect(await perRow()).toBe(1)
    await expect(page.getByRole('toolbar', { name: 'everyone' })).toHaveCount(0)

    await page.getByRole('group', { name: 'who sees it' }).getByRole('button', { name: /^everyone/ }).click()
    expect(await perRow()).toBeGreaterThanOrEqual(2)
    const bar = page.getByRole('toolbar', { name: 'everyone' })
    await expect(bar.getByRole('checkbox', { name: 'downloads' })).toBeChecked()
    await expect(bar.getByRole('button', { name: 'copy link' })).toBeVisible()
    await expect(page.getByText('7 of 8')).toBeVisible()

    // preview is the visitor layout
    await page.getByRole('button', { name: 'preview' }).click()
    expect(await perRow()).toBe(1)

    const sheet = page.getByRole('dialog', { name: 'everyone' })
    await expect(sheet.getByRole('checkbox', { name: 'on the front page' })).toBeHidden()
    await bar.getByRole('button', { name: 'settings' }).click()
    await expect(sheet.getByRole('checkbox', { name: 'on the front page' })).toBeChecked()
    await sheet.getByRole('button', { name: 'done' }).click()
    await expect(sheet).toHaveAttribute('inert', '')
  })
})
