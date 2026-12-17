import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { OWNER_STATE, open, unlock } from './helpers'

const SITE = path.resolve('.e2e/site.json')
const setName = async (slug: string, name?: string) => {
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  s.trips[slug].name = name
  await writeFile(SITE, JSON.stringify(s, null, 2))
}

const playButton = (page: Page) => page.locator('.trip-head').getByRole('button', { name: 'play', exact: true })

/** Opens the slideshow and waits out the title card. */
async function play(page: Page, name: string) {
  await playButton(page).click()
  const show = page.getByRole('dialog', { name })
  await expect(show.getByRole('heading', { name })).toBeVisible()
  await expect(show.locator('.show-stage img.on')).toBeVisible({ timeout: 10_000 })
  return show
}

test.describe('visitor', () => {
  test('plays the trip from a title card, one photo at a time', async ({ page }) => {
    await open(page, '/trip/alps-2026')
    const show = await play(page, 'alps 2026')
    const count = show.locator('.show-count')
    await expect(count).toHaveText('1 of 7')
    await expect(show.getByRole('heading')).toHaveCount(0)
    await expect(show.locator('.show-place.on')).toHaveText('gornergrat')

    // moves on by itself
    await expect(count).toHaveText('2 of 7', { timeout: 8000 })
    await expect(show.locator('.show-place')).not.toHaveClass(/\bon\b/)

    await page.keyboard.press('ArrowLeft')
    await expect(count).toHaveText('1 of 7')
    // no wrapping past the first photo
    await page.keyboard.press('ArrowLeft')
    await expect(count).toHaveText('1 of 7')

    await page.keyboard.press(' ')
    await expect(show.getByRole('button', { name: 'play' })).toBeVisible()
    await expect(show.locator('.show-fill')).toHaveCSS('animation-play-state', 'paused')
    await page.keyboard.press(' ')
    await expect(show.getByRole('button', { name: 'pause' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(show).toHaveCount(0)
    await expect(playButton(page)).toBeFocused()
    await expect(page.locator('html')).not.toHaveClass(/showing/)
  })

  test('the close button ends it', async ({ page }) => {
    await open(page, '/trip/lisbon-2025')
    const show = await play(page, 'lisbon 2025')
    await expect(show.locator('.show-count')).toHaveText('1 of 6')
    // controls fade when the mouse is still; moving it brings them back
    await page.mouse.move(400, 300)
    await page.mouse.move(420, 320)
    await show.getByRole('button', { name: 'close' }).click()
    await expect(show).toHaveCount(0)
  })

  test('ends on its own after the last photo', async ({ page }) => {
    await open(page, '/trip/alps-2026')
    const show = await play(page, 'alps 2026')
    for (let i = 2; i <= 7; i++) {
      await page.keyboard.press('ArrowRight')
      await expect(show.locator('.show-count')).toHaveText(`${i} of 7`)
    }
    // no wrapping past the last one either
    await page.keyboard.press('ArrowRight')
    await expect(show.locator('.show-count')).toHaveText('7 of 7')
    await expect(show).toHaveCount(0, { timeout: 10_000 })
    await expect(page).toHaveURL('/trip/alps-2026')
    await expect(page.locator('html')).not.toHaveClass(/showing/)
  })

  for (const name of ['europe summer 2026', 'liechtenstein and switzerland']) {
    test(`the title card fits "${name}" on a phone`, async ({ page }) => {
      // iphones have no full screen
      await page.addInitScript(() => { delete (Element.prototype as Partial<Element>).requestFullscreen })
      await setName('lisbon-2025', name)
      try {
        for (const [width, height] of [[393, 708], [320, 568], [852, 393]]) {
          await page.setViewportSize({ width, height })
          await expect(async () => {
            await open(page, '/trip/lisbon-2025')
            await expect(page.locator('.trip-head h1')).toHaveText(name, { timeout: 500 })
          }).toPass()
          await playButton(page).click()
          const title = page.getByRole('dialog', { name }).getByRole('heading', { name })
          await expect(title).toBeVisible()
          const letters = await title.locator('[style*="--i"]').evaluateAll((els) => els.map((el) => {
            const r = el.getBoundingClientRect()
            return { ch: el.textContent!.trim(), left: r.left, right: r.right, line: Math.round(r.top) }
          }))
          const shown = letters.filter((l) => l.ch)
          expect(shown.map((l) => l.ch).join('')).toBe(name.replaceAll(' ', ''))
          expect(Math.min(...shown.map((l) => l.left))).toBeGreaterThanOrEqual(16)
          expect(Math.max(...shown.map((l) => l.right))).toBeLessThanOrEqual(width - 16)
          // lines break between words only
          let at = 0
          for (const word of name.split(' ')) {
            expect(new Set(shown.slice(at, at + word.length).map((l) => l.line)).size, word).toBe(1)
            at += word.length
          }
        }
      } finally {
        await setName('lisbon-2025')
      }
    })
  }

  test('a share link plays only its photos', async ({ page }) => {
    await unlock(page)
    const show = await play(page, 'korea 2025')
    await expect(show.locator('.show-count')).toHaveText('1 of 4')
  })
})

test.describe('owner', () => {
  test.use({ storageState: OWNER_STATE })

  test('plays the audience in view', async ({ page }) => {
    await open(page, '/trip/korea-2025')
    const lens = (name: string) => page.getByRole('group', { name: 'who sees it' }).getByRole('button', { name: new RegExp(`^${name}`) })
    await lens('me').click()
    let show = await play(page, 'korea 2025')
    await expect(show.locator('.show-count')).toHaveText('1 of 5')
    await page.keyboard.press('Escape')
    await expect(show).toHaveCount(0)

    await lens('friends').click()
    show = await play(page, 'korea 2025')
    await expect(show.locator('.show-count')).toHaveText('1 of 4')
    await page.keyboard.press('Escape')
    await lens('me').click()
  })
})
