import { expect, test, type Page } from '@playwright/test'
import { open, settled } from './helpers'

// runs against the second server, whose front page opens on alps-2026/a01 (place: gornergrat)

const y = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
const land = (page: Page) => page.evaluate(() => Math.round(document.querySelector('.cover-sheet')!.getBoundingClientRect().top + window.scrollY))
/** Waits until the page has stopped at one of the two resting points. */
async function rests(page: Page, at: 'cover' | 'trips') {
  const end = at === 'cover' ? 0 : await land(page)
  await expect.poll(() => y(page)).toBe(end)
  await page.waitForTimeout(250)
  expect(await y(page)).toBe(end)
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1190, height: 675 })
})

test('the front page opens on the cover photo with the name on it and nothing else', async ({ page }) => {
  await open(page, '/')
  const cover = page.locator('.cover .frame img')
  await expect(cover).toHaveAttribute('src', /\/media\/alps-2026\/a01\//)
  await expect(page.getByRole('link', { name: 'gornergrat · alps 2026' })).toHaveAttribute('href', '/trip/alps-2026')
  await expect(page.locator('.held')).toBeVisible()
  // the masthead and contact wait below the fold
  expect(await page.locator('.mast').evaluate((m) => m.getBoundingClientRect().top)).toBeGreaterThanOrEqual(675)
  await expect(page.locator('.mast .nav')).toHaveCSS('opacity', '0')
})

test('one small scroll glides to the trips, and one back up returns to the photo', async ({ page }) => {
  await open(page, '/')
  await page.mouse.move(600, 300)
  await page.mouse.wheel(0, 30)
  await rests(page, 'trips')
  await expect(page.locator('.mast')).toHaveClass(/landed/)
  await expect(page.locator('.held')).toHaveClass(/gone/)
  await expect(page.locator('.mast .nav')).toHaveCSS('opacity', '1')
  // two whole trips fit under the masthead, as without a cover
  const bottom = await page.locator('section.chapter').nth(1).evaluate((el) => el.getBoundingClientRect().bottom)
  expect(bottom).toBeLessThanOrEqual(675)

  await page.waitForTimeout(300)
  await page.mouse.wheel(0, -30)
  await rests(page, 'cover')
  await expect(page.locator('.mast')).not.toHaveClass(/landed/)
})

test('a trackpad flick moves one step, and a long flick up through the trips carries on to the photo', async ({ page }) => {
  await open(page, '/')
  await page.mouse.move(600, 300)
  const flick = async (dy: number, n = 30) => {
    for (let i = 0; i < n; i++) {
      await page.mouse.wheel(0, dy * (1 - i / n))
      await page.waitForTimeout(16)
    }
  }
  await flick(40)
  await rests(page, 'trips')
  const end = await land(page)
  await page.waitForTimeout(300)
  await page.evaluate((top) => window.scrollTo(0, top + 300), end)
  await page.waitForTimeout(300)
  expect(await y(page)).toBeGreaterThan(end)
  await page.evaluate(() => {
    const w = window as Window & { ys?: number[] }
    w.ys = []
    window.addEventListener('scroll', () => w.ys!.push(window.scrollY))
  })
  await flick(-60, 40)
  await rests(page, 'cover')
  // one smooth way up: never stopping at the trips' top and jumping, never pulled back down
  const ys = await page.evaluate(() => (window as Window & { ys?: number[] }).ys!)
  expect(ys.every((v, i) => i === 0 || v <= ys[i - 1] + 1)).toBe(true)
})

test('a sideways swipe at the top of the trips is left to the strip, even if it starts slightly upwards', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('ArrowDown')
  await rests(page, 'trips')
  const box = (await page.locator('[data-strip]').first().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(300)
  // runs after the cover's own listener, so it sees whether the event was held back
  await page.evaluate(() => {
    const w = window as Window & { held?: boolean[] }
    w.held = []
    window.addEventListener('wheel', (e) => w.held!.push(e.defaultPrevented))
  })
  await page.mouse.wheel(1, -2)
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(30, i % 3 ? 0 : -1)
    await page.waitForTimeout(16)
  }
  const held = await page.evaluate(() => (window as Window & { held?: boolean[] }).held!)
  // only the unclear first nudge is held; once the swipe is plainly sideways, the strip gets it
  expect(held.slice(1)).toEqual(held.slice(1).map(() => false))
  await rests(page, 'trips')
})

test('scrolling down right after gliding up, while momentum is still running, glides back down', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('ArrowDown')
  await rests(page, 'trips')
  await page.mouse.move(600, 300)
  await page.waitForTimeout(300)
  // a flick up whose momentum outlasts the glide
  for (let i = 0; i < 100; i++) {
    await page.mouse.wheel(0, -Math.max(1, 40 * (1 - i / 100)))
    await page.waitForTimeout(16)
  }
  // then, with no pause, a new swipe down
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 4 + i * 6)
    await page.waitForTimeout(16)
  }
  await rests(page, 'trips')
})

test('keys step between the photo and the trips', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('ArrowDown')
  await rests(page, 'trips')
  await page.keyboard.press('ArrowUp')
  await rests(page, 'cover')
  await page.keyboard.press(' ')
  await rests(page, 'trips')
})

test('the page never stays partway over the photo', async ({ page }) => {
  await open(page, '/')
  await page.evaluate(() => window.scrollTo(0, 200))
  await rests(page, 'trips')
  await page.evaluate(() => window.scrollTo(0, 400))
  await rests(page, 'cover')
})

test('coming back from a photo returns to the trips, not partway', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('ArrowDown')
  await rests(page, 'trips')
  await page.locator('.strip .frame').first().click()
  await expect(page).toHaveURL('/trip/alps-2026/a01?from=home')
  await settled(page)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/')
  await rests(page, 'trips')
})

test('with reduced motion the step is instant', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await page.keyboard.press('ArrowDown')
  expect(await y(page)).toBe(await land(page))
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true })

  const swipe = (page: Page, from: [number, number], to: [number, number]) => page.evaluate(([from, to]) => {
    const target = document.elementFromPoint(from[0], from[1])!
    const touch = (x: number, y: number) => new Touch({ identifier: 1, target, clientX: x, clientY: y })
    const fire = (type: string, x: number, y: number, on = true) => target.dispatchEvent(new TouchEvent(type, { touches: on ? [touch(x, y)] : [], bubbles: true, cancelable: true }))
    fire('touchstart', from[0], from[1])
    let held = false
    for (let i = 1; i <= 6; i++) held = !fire('touchmove', from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6) || held
    fire('touchend', to[0], to[1], false)
    return held
  }, [from, to])

  test('a swipe up glides to the trips and a swipe down back to the photo', async ({ page }) => {
    await open(page, '/')
    await swipe(page, [200, 500], [200, 440])
    await rests(page, 'trips')
    await page.waitForTimeout(300)
    await swipe(page, [200, 200], [200, 280])
    await rests(page, 'cover')
  })

  test('a sideways swipe on a strip leaves the page where it is', async ({ page }) => {
    await open(page, '/')
    await page.keyboard.press('ArrowDown')
    await rests(page, 'trips')
    const strip = await page.locator('[data-strip]').first().boundingBox()
    const at = [200, strip!.y + strip!.height / 2] as [number, number]
    expect(await swipe(page, at, [80, at[1] + 4])).toBe(false)
    // a slanting one too, though it starts with more down than across
    expect(await swipe(page, at, [at[0] - 50, at[1] + 60])).toBe(false)
    await page.waitForTimeout(400)
    expect(await y(page)).toBe(await land(page))
  })
})
