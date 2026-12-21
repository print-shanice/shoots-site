import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { OWNER_PASSWORD, open, ready, settled } from './helpers'

// runs against the second server, whose front page opens on alps-2026/a01 (place: gornergrat)

const y = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
const land = (page: Page) => page.evaluate(() => Math.round(document.querySelector('.cover-sheet')!.getBoundingClientRect().top + window.scrollY))
const source = (page: Page) => page.locator('.cover .frame img').evaluate((i: HTMLImageElement) => i.currentSrc)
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
  await expect(cover).toBeVisible()
  expect(await source(page)).toMatch(/\/media\/alps-2026\/a01\//)
  await expect(page.getByRole('link', { name: 'gornergrat · alps 2026' })).toHaveAttribute('href', '/trip/alps-2026')
  await expect(page.locator('.held')).toBeVisible()
  // the masthead and contact wait below the fold
  expect(await page.locator('.mast').evaluate((m) => m.getBoundingClientRect().top)).toBeGreaterThanOrEqual(675)
  await expect(page.locator('.mast .nav')).toHaveCSS('opacity', '0')
})

test('on a first visit the photo moves on to the trips by itself after a second', async ({ page }) => {
  await open(page, '/')
  await page.waitForTimeout(700)
  expect(await y(page)).toBe(0)
  await rests(page, 'trips')
  await expect(page.locator('.mast')).toHaveClass(/landed/)
  await expect(page.locator('.held')).toHaveClass(/gone/)
})

test('a key pressed before then keeps it on the photo', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('Shift')
  await page.waitForTimeout(1800)
  expect(await y(page)).toBe(0)
})

test('a click on the photo moves on at once', async ({ page }) => {
  await open(page, '/')
  await page.keyboard.press('Shift')
  // through the locator, which waits for the fading curtain to let go of clicks
  await page.locator('.cover .frame').click()
  await page.waitForTimeout(300)
  expect(await y(page)).toBeGreaterThan(0)
  await rests(page, 'trips')
  // the place still opens its trip
  await page.keyboard.press('ArrowUp')
  await rests(page, 'cover')
  await page.getByRole('link', { name: 'gornergrat · alps 2026' }).click()
  await expect(page).toHaveURL('/trip/alps-2026')
})

test('later in the visit the front page opens on the trips, with the photo above them', async ({ page }) => {
  await open(page, '/')
  await rests(page, 'trips')
  await page.getByRole('link', { name: 'see trip' }).first().click()
  await expect(page).toHaveURL(/\/trip\//)
  await ready(page)
  await page.getByRole('link', { name: '← shoots' }).click()
  await expect(page).toHaveURL('/')
  await ready(page)
  expect(await y(page)).toBe(await land(page))
  await expect(page.locator('.mast')).toHaveClass(/landed/)
  await page.waitForTimeout(1500)
  expect(await y(page)).toBe(await land(page))
  await page.keyboard.press('ArrowUp')
  await rests(page, 'cover')
})

test('one small scroll glides to the trips; a small one back up stays there, a bigger one returns to the photo', async ({ page }) => {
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
  const end = await land(page)
  await page.mouse.wheel(0, -60)
  await expect.poll(() => y(page)).toBeLessThan(end)
  await rests(page, 'trips')
  await page.waitForTimeout(300)
  await page.mouse.wheel(0, -300)
  await rests(page, 'cover')
  await expect(page.locator('.mast')).not.toHaveClass(/landed/)
})

test('a flick that stops over the photo glides on to the trips, and a long flick up through the trips carries on to the photo', async ({ page }) => {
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

test('wheel events are never held back, sideways or not', async ({ page }) => {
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
  expect(held.length).toBeGreaterThan(0)
  expect(held.every((h) => !h)).toBe(true)
})

test('a scroll during a glide takes over from it', async ({ page }) => {
  await open(page, '/')
  await page.mouse.move(600, 300)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(400)
  const mid = await y(page)
  expect(mid).toBeGreaterThan(0)
  expect(mid).toBeLessThan(await land(page))
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -20)
    await page.waitForTimeout(16)
  }
  await rests(page, 'cover')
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

test('with reduced motion the photo stays until asked, and the step is instant', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await page.waitForTimeout(1800)
  expect(await y(page)).toBe(0)
  await page.keyboard.press('ArrowDown')
  expect(await y(page)).toBe(await land(page))
})

test.describe('signed in', () => {
  const SITE = path.resolve('.e2e/site.json')
  test.afterEach(async () => {
    const s = JSON.parse(await readFile(SITE, 'utf8'))
    delete s.order
    await writeFile(SITE, JSON.stringify(s, null, 2))
  })

  test('order opens on the trips and stays there, however short the list', async ({ page }) => {
    await open(page, '/login')
    await page.getByLabel('password').fill(OWNER_PASSWORD)
    await page.getByRole('button', { name: 'sign in' }).click()
    await expect(page).toHaveURL('/')
    await ready(page)
    await rests(page, 'trips')

    await page.getByRole('button', { name: 'order', exact: true }).click()
    await expect(page.locator('.order')).toBeVisible()
    await rests(page, 'trips')

    // drag lisbon above alps
    const grip = (await page.getByRole('button', { name: 'move lisbon 2025' }).boundingBox())!
    const top = (await page.getByRole('button', { name: 'move alps 2026' }).boundingBox())!
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + ((top.y - grip.y) * i) / 10)
    await page.mouse.up()
    expect(await page.locator('.order-list .order-name').allTextContents()).toEqual(['lisbon 2025', 'alps 2026', 'korea 2025', 'notes 2024'])
    await rests(page, 'trips')

    // the photo is still above, and the way back down rests on the list
    await page.mouse.move(600, 300)
    await page.mouse.wheel(0, -300)
    await rests(page, 'cover')
    await page.mouse.wheel(0, 300)
    await rests(page, 'trips')

    await page.getByRole('button', { name: 'done' }).click()
    await expect(page.locator('.order')).toHaveCount(0)
    await rests(page, 'trips')
  })
})

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, isMobile: true })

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

  // synthetic touches don't scroll the page, so these move it as the browser would under the finger
  const touch = (page: Page, type: 'touchstart' | 'touchend') => page.evaluate((type) => {
    const target = document.elementFromPoint(200, 300)!
    const t = new Touch({ identifier: 1, target, clientX: 200, clientY: 300 })
    target.dispatchEvent(new TouchEvent(type, { touches: type === 'touchstart' ? [t] : [], bubbles: true, cancelable: true }))
  }, type)
  const drag = async (page: Page, top: number) => {
    await touch(page, 'touchstart')
    await page.evaluate((top) => window.scrollTo(0, top), top)
    await page.waitForTimeout(400)
    // nothing moves while the finger is still down
    expect(await y(page)).toBe(top)
    await touch(page, 'touchend')
  }

  test('a vertical swipe over the photo is never held back', async ({ page }) => {
    await open(page, '/')
    expect(await swipe(page, [200, 500], [200, 440])).toBe(false)
  })

  test('a swipe let go over the photo glides on the way it went, and a nudge goes back', async ({ page }) => {
    await open(page, '/')
    await drag(page, 120)
    await rests(page, 'trips')
    await page.waitForTimeout(300)
    const end = await land(page)
    // up, but not a third of the photo: back to the trips
    await drag(page, end - 150)
    await rests(page, 'trips')
    await page.waitForTimeout(300)
    await drag(page, end - 300)
    await rests(page, 'cover')
    await page.waitForTimeout(300)
    await drag(page, 30)
    await rests(page, 'cover')
  })

  test('a touch stops a glide where it is', async ({ page }) => {
    await open(page, '/')
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(400)
    await touch(page, 'touchstart')
    const at = await y(page)
    await page.waitForTimeout(400)
    expect(await y(page)).toBe(at)
    await touch(page, 'touchend')
    await rests(page, 'trips')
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

test('the photo is sharp in a tall window, where its height decides its size', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 1130 })
  await open(page, '/')
  // naturalWidth is the width the file was picked for, from sizes
  const [picked, drawn] = await page.locator('.cover .frame img').evaluate((i: HTMLImageElement) => [i.naturalWidth, (i.offsetHeight * i.naturalWidth) / i.naturalHeight])
  expect(picked).toBeGreaterThanOrEqual(Math.floor(drawn) - 1)
})

test('a window made wider than a phone gets the cover back', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 675 })
  await open(page, '/')
  await expect(page.locator('.cover')).toBeHidden()
  await page.setViewportSize({ width: 1190, height: 675 })
  await expect(page.locator('.cover')).toBeVisible()
  await expect(page.locator('.held')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await rests(page, 'trips')
  await expect(page.locator('.mast')).toHaveClass(/landed/)
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true })

  for (const [way, size] of [['upright', { width: 393, height: 708 }], ['on its side', { width: 852, height: 393 }]] as const) {
    test(`${way}, the front page opens on the trips, with no cover photo`, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, '/')
      await expect(page.locator('.cover')).toBeHidden()
      await expect(page.locator('.held')).toBeHidden()
      expect(await source(page)).not.toContain('/media/') // not downloaded either
      await expect(page.locator('.mast h1')).toBeVisible()
      await expect(page.locator('.mast .nav')).toHaveCSS('opacity', '1')
      expect(await page.locator('.mast').evaluate((m) => m.getBoundingClientRect().top)).toBeLessThanOrEqual(26)
    })

    test(`${way}, a scroll stays where it stops`, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, '/')
      await page.evaluate(() => window.scrollTo(0, 20))
      await page.waitForTimeout(800)
      expect(await y(page)).toBe(20)
    })
  }

  test('two whole trips fit on screen', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 708 })
    await open(page, '/')
    const bottom = await page.locator('section.chapter').nth(1).evaluate((el) => el.getBoundingClientRect().bottom)
    expect(bottom).toBeLessThanOrEqual(708)
  })
})
