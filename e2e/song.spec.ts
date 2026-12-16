import { expect, test, type Page } from '@playwright/test'
import { OWNER_STATE, open, unlock } from './helpers'

// silent 128 kbps mono frames, 26 ms each
const FRAME = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0xc4]), Buffer.alloc(413)])
const mp3 = (name: string, seconds: number) => ({ name, mimeType: 'audio/mpeg', buffer: Buffer.concat(Array(Math.round((seconds * 44100) / 1152)).fill(FRAME)) })

type Heard = Window & { heard: HTMLAudioElement[] }

/** Keeps hold of the page's audio elements, which are never in the document. */
const listenIn = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as Heard
  w.heard = []
  const Real = window.Audio
  window.Audio = function (src?: string) {
    const a = new Real(src)
    w.heard.push(a)
    return a
  } as unknown as typeof Audio
})
const sound = (page: Page) => page.evaluate(() => {
  const a = (window as unknown as Heard).heard.at(-1)
  return a ? { playing: !a.paused && a.currentTime > 0, at: a.currentTime, src: a.getAttribute('src') } : null
})
const isPlaying = (page: Page) => expect.poll(async () => (await sound(page))?.playing, { timeout: 10_000 })

const title = (page: Page) => page.locator('.trip-title')
const songInput = (page: Page) => page.locator('input[type=file][accept*=mp3]')
const startPoint = (page: Page) => page.getByRole('slider', { name: 'where the song starts' })
const play = async (page: Page) => {
  await title(page).getByRole('button', { name: 'play', exact: true }).click()
  return page.getByRole('dialog')
}

const addSong = async (page: Page, name: string, seconds: number) => {
  await songInput(page).setInputFiles(mp3(name, seconds))
  await expect(startPoint(page)).toBeVisible({ timeout: 10_000 })
}
const removeSong = async (page: Page) => {
  if (!(await startPoint(page).isVisible())) await title(page).locator('.song-btn').click()
  await page.getByRole('button', { name: 'remove' }).click()
  await page.getByRole('button', { name: 'file is deleted. confirm' }).click()
  await expect(title(page).getByRole('button', { name: 'add a song' })).toBeVisible()
}

test.use({ storageState: OWNER_STATE })
test.beforeEach(async ({ page }) => listenIn(page))

test('a song is added next to play, given a start, and starts with the slideshow', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await expect(title(page).getByRole('button', { name: 'add a song' })).toBeVisible()
  await addSong(page, '01 Edelweiss.mp3', 60)
  const name = title(page).getByRole('button', { name: 'Edelweiss' })
  await expect(name).toHaveAttribute('aria-expanded', 'true')

  await startPoint(page).focus()
  await page.keyboard.press('PageUp')
  await page.keyboard.press('PageUp')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('starts 0:21')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.reload()
  await open(page, '/trip/alps-2026')
  await expect(startPoint(page)).toHaveCount(0)
  await name.click()
  await expect(startPoint(page)).toHaveAttribute('aria-valuenow', '21')

  // listening stops once the slideshow starts its own
  await page.getByRole('button', { name: 'listen' }).click()
  await isPlaying(page).toBe(true)
  const show = await play(page)
  await expect(page.locator('.song-line .listen')).toHaveText('listen')
  await isPlaying(page).toBe(true)
  expect((await sound(page))!.at).toBeGreaterThanOrEqual(21)

  await page.keyboard.press(' ')
  await isPlaying(page).toBe(false)
  await page.keyboard.press(' ')
  await isPlaying(page).toBe(true)
  await page.keyboard.press('m')
  await expect(show.getByRole('button', { name: 'unmute' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(show).toHaveCount(0)
  await expect.poll(async () => (await sound(page))!.src).toBeNull()
  await removeSong(page)
})

test('dragging the line moves the start, and the last 10 s always play', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await addSong(page, 'a.mp3', 60)
  await startPoint(page).hover() // waits for the header to finish rising in
  const box = (await startPoint(page).boundingBox())!
  await page.mouse.move(box.x + 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
  await expect(startPoint(page)).toHaveAttribute('aria-valuenow', '30')
  await page.mouse.move(box.x + box.width, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(startPoint(page)).toHaveAttribute('aria-valuenow', /^(49|50)$/)
  await removeSong(page)
})

test('a song shorter than the slideshow comes round again', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await addSong(page, 'short.mp3', 13.5)
  await startPoint(page).focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByText('starts 0:03')).toBeVisible()
  const show = await play(page)
  await expect.poll(async () => (await sound(page))!.at, { timeout: 15_000, intervals: [100] }).toBeGreaterThan(12)
  await expect.poll(async () => (await sound(page))!.at, { timeout: 5000, intervals: [100] }).toBeLessThan(5)
  expect((await sound(page))!.at).toBeGreaterThanOrEqual(3)
  await isPlaying(page).toBe(true)
  await page.keyboard.press('Escape')
  await expect(show).toHaveCount(0)
  await removeSong(page)
})

test('it pauses while the page is out of sight, and ends with the page', async ({ page }) => {
  await open(page, '/')
  await page.locator('a[href="/trip/alps-2026"]').first().click()
  await expect(page).toHaveURL('/trip/alps-2026')
  await addSong(page, 'a.mp3', 60)
  await play(page)
  await isPlaying(page).toBe(true)
  const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await hide(true)
  await isPlaying(page).toBe(false)
  await hide(false)
  await isPlaying(page).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL('/')
  await expect.poll(async () => (await sound(page))!.src).toBeNull()
  await open(page, '/trip/alps-2026')
  await removeSong(page)
})

test('refuses files that are not songs, whatever their name, and keeps the old one', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await addSong(page, 'good.mp3', 20)
  await songInput(page).setInputFiles({ name: 'bad.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not a song at all') })
  await expect(page.getByText('needs an mp3 or m4a up to 20 mb')).toBeVisible({ timeout: 12_000 })
  await expect(title(page).getByRole('button', { name: 'good' })).toBeVisible()
  await removeSong(page)
})

test('friends on a share link hear it; the public never does', async ({ page, browser }) => {
  const visitor = async () => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const p = await context.newPage()
    await listenIn(p)
    return p
  }
  await open(page, '/trip/korea-2025')
  await addSong(page, 'secret title.mp3', 60)

  const friend = await visitor()
  await friend.goto('/t/e2e-share-token')
  expect(await friend.content()).not.toContain('/song/')
  await unlock(friend)
  await expect(title(friend).getByRole('button')).toHaveText(['play'])
  expect(await friend.content()).not.toContain('secret title')
  const show = await play(friend)
  await isPlaying(friend).toBe(true)
  await expect(show.getByRole('button', { name: 'mute' })).toBeVisible()
  const src = (await sound(friend))!.src!
  const part = await friend.request.get(src, { headers: { range: 'bytes=0-1' } })
  expect([part.status(), part.headers()['content-range']]).toEqual([206, expect.stringMatching(/^bytes 0-1\/\d+$/)])
  await friend.context().close()

  // the link's address alone opens nothing
  const stranger = await visitor()
  expect((await stranger.request.get(src)).status()).toBe(404)
  await removeSong(page)

  await open(page, '/trip/alps-2026')
  await addSong(page, 'secret title.mp3', 60)
  await open(stranger, '/trip/alps-2026')
  const html = await stranger.content()
  expect(html).not.toContain('secret title')
  expect(html).not.toContain('/song/')
  const quiet = await play(stranger)
  await expect(quiet.locator('.show-stage img.on')).toBeVisible({ timeout: 10_000 })
  await expect(quiet.getByRole('button', { name: 'mute' })).toHaveCount(0)
  expect(await sound(stranger)).toBeNull()
  expect((await stranger.request.get('/song/alps-2026')).status()).toBe(404)
  await stranger.context().close()
  await removeSong(page)
})
