import { readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { expect, test, type Page } from '@playwright/test'
import { OWNER_STATE, expectPhotosLoaded, open, ready } from './helpers'

test.use({ storageState: OWNER_STATE })

const SITE = path.resolve('.e2e/site.json')

// takes trips made by a test back out of the server's saved settings
const forget = async (...slugs: string[]) => {
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  for (const slug of slugs) {
    delete s.trips[slug]
    await rm(path.resolve('.e2e/uploads', slug), { recursive: true, force: true })
  }
  await writeFile(SITE, JSON.stringify(s, null, 2))
}

const jpeg = async (name: string, width: number, height: number) => ({
  name, mimeType: 'image/jpeg', buffer: await sharp({ create: { width, height, channels: 3, background: '#7a2b2b' } }).jpeg().toBuffer(),
})
const lens = (page: Page, name: string) => page.getByRole('group', { name: 'who sees it' }).getByRole('button', { name: new RegExp(`^${name}`) })

const newTrip = async (page: Page, name: string) => {
  await open(page, '/')
  await page.getByRole('button', { name: '+ new trip' }).click()
  await expect(page).toHaveURL(/\/trip\/new-trip$/)
  await ready(page)
  const field = page.getByRole('textbox', { name: 'trip name' })
  await expect(field).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
}

test('a new trip is named in place and stays private', async ({ page }) => {
  await newTrip(page, 'japan 2027')
  await expect(page).toHaveURL(/\/trip\/japan-2027$/)
  await expect(page.getByRole('textbox', { name: 'trip name' })).toHaveText('japan 2027')
  await open(page, '/')
  const chapter = page.getByRole('region', { name: 'japan 2027' })
  await expect(chapter.getByText('private')).toBeVisible()
  await expect(chapter.locator('.strip')).toHaveCount(0)
  const visitor = await page.request.fetch('/trip/japan-2027', { headers: { cookie: '' } })
  expect(await visitor.text()).not.toContain('japan 2027')
  await forget('japan-2027')
})

test('photos added to a trip wait, hidden, at the end', async ({ page }) => {
  await newTrip(page, 'upload 2027')
  await expect(page).toHaveURL(/\/trip\/upload-2027$/)
  await expect(page.getByRole('button', { name: 'add photos' })).toHaveCount(1)
  // iOS Safari won't open a file input that is display: none
  expect(await page.locator('input[type=file][accept="image/jpeg"]').evaluate((el) => getComputedStyle(el).display)).not.toBe('none')
  await page.locator('input[type=file][accept="image/jpeg"]').setInputFiles([await jpeg('IMG_0001.jpg', 900, 600), await jpeg('IMG_0002.jpg', 600, 900)])
  await expect(page.locator('.rows .tile')).toHaveCount(2)
  await expect(page.locator('.pending .tile')).toHaveCount(0)
  await expectPhotosLoaded(page)
  await expect(lens(page, 'me')).toContainText('2')
  await expect(lens(page, 'everyone')).toContainText('0')

  // a third goes last; a file that isn't a jpeg is refused
  const png = { name: 'x.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).png().toBuffer() }
  await page.locator('input[type=file][accept="image/jpeg"]').setInputFiles([await jpeg('IMG_0000.jpg', 900, 600), png])
  await expect(page.getByText("couldn't add 1")).toBeVisible()
  await expect(page.locator('.rows .tile')).toHaveCount(3)
  const ids = await page.locator('.rows .tile a').evaluateAll((as) => as.map((a) => a.getAttribute('href')!.split('/').pop()))
  expect(ids).toEqual(['img-0001', 'img-0002', 'img-0000'])
  await forget('upload-2027')
})

test('photos can be dropped onto a trip', async ({ page }) => {
  await open(page, '/trip/lisbon-2025')
  const file = await jpeg('dropped.jpg', 900, 600)
  const transfer = await page.evaluateHandle(({ b64, name }) => {
    const dt = new DataTransfer()
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    dt.items.add(new File([bytes], name, { type: 'image/jpeg' }))
    return dt
  }, { b64: file.buffer.toString('base64'), name: file.name })
  await page.locator('.rows .tile').first().dispatchEvent('drop', { dataTransfer: transfer })
  await expect(page.locator('.rows .tile')).toHaveCount(7)
  // put it back
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  delete s.trips['lisbon-2025'].photos.dropped
  s.trips['lisbon-2025'].order = []
  await writeFile(SITE, JSON.stringify(s, null, 2))
  await rm(path.resolve('.e2e/uploads/lisbon-2025'), { recursive: true, force: true })
})

test('select photos to delete them, then delete the trip', async ({ page }) => {
  await newTrip(page, 'cull 2027')
  await expect(page).toHaveURL(/\/trip\/cull-2027$/)
  await page.locator('input[type=file][accept="image/jpeg"]').setInputFiles([await jpeg('a.jpg', 900, 600), await jpeg('b.jpg', 600, 900), await jpeg('c.jpg', 900, 600)])
  await expect(page.locator('.rows .tile')).toHaveCount(3)
  await expect(page.locator('.pending .tile')).toHaveCount(0)

  await page.getByRole('button', { name: 'select', exact: true }).click()
  await page.getByRole('button', { name: 'select all' }).click()
  await expect(page.getByText('3 chosen')).toBeVisible()
  await expect(page.locator('.rows .tile-btn[aria-pressed=true]')).toHaveCount(3)
  await page.getByRole('button', { name: 'clear' }).click()
  await expect(page.getByText('0 chosen')).toBeVisible()
  await expect(page.getByRole('button', { name: 'delete 3' })).toHaveCount(0)
  const tiles = page.locator('.rows .tile-btn')
  await tiles.nth(0).click()
  await tiles.nth(2).click()
  await expect(page.getByText('2 chosen')).toBeVisible()
  await page.getByRole('button', { name: 'delete 2' }).click()
  await expect(page.getByText('delete 2 photos for good?')).toBeVisible()
  await page.getByRole('button', { name: 'keep' }).click()
  await expect(page.getByText('2 chosen')).toBeVisible()
  await page.getByRole('button', { name: 'delete 2' }).click()
  await page.getByRole('button', { name: 'delete', exact: true }).click()
  await expect(page.locator('.rows .tile')).toHaveCount(1)
  await expect(page.locator('.rows .tile a')).toHaveAttribute('href', '/trip/cull-2027/b')
  await page.reload()
  await expect(page.locator('.rows .tile')).toHaveCount(1)

  await page.getByRole('button', { name: 'delete trip' }).click()
  await expect(page.getByText('delete cull 2027 and its 1 photo for good?')).toBeVisible()
  await page.getByRole('button', { name: 'delete', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await ready(page)
  await expect(page.getByRole('region', { name: 'cull 2027' })).toHaveCount(0)
  expect((await page.request.get('/trip/cull-2027')).status()).toBe(404)
})

test('a deleted folder photo stays gone, and its file stays in the folder', async ({ page }) => {
  await open(page, '/trip/notes-2024')
  await expect(page.locator('.rows .tile')).toHaveCount(4)
  await page.getByRole('button', { name: 'select', exact: true }).click()
  await page.locator('.rows .tile-btn').nth(1).click()
  await page.getByRole('button', { name: 'delete 1' }).click()
  await expect(page.getByText('delete 1 photo for good?')).toBeVisible()
  await page.getByRole('button', { name: 'delete', exact: true }).click()
  await expect(page.locator('.rows .tile')).toHaveCount(3)
  await page.reload()
  await ready(page)
  await expect(page.locator('.rows .tile')).toHaveCount(3)
  expect(await readFile(path.resolve('.e2e/shoots/notes 2024/n02.jpg'))).toBeTruthy()
  // bring it back
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  delete s.deleted
  await writeFile(SITE, JSON.stringify(s, null, 2))
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true })

  test('"+ new trip" and "order" fit the nav on one line, without contact', async ({ page }) => {
    await open(page, '/')
    const nav = page.locator('.mast .nav')
    await expect(nav.getByRole('button', { name: '+ new trip' })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'order', exact: true })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'contact' })).toBeHidden()
    const lines = await page.locator('.mast h1 a, .mast .nav > *').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).map((e) => e.getClientRects().length === 1 && e.scrollWidth <= (e as HTMLElement).offsetWidth + 1))
    expect(lines.every(Boolean)).toBe(true)
    const word = (await page.locator('.mast h1').boundingBox())!
    expect(word.x + word.width).toBeLessThanOrEqual((await nav.boundingBox())!.x)
    const middles = await nav.locator('a, button').evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2 }))
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4)
    const box = (await nav.boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(390)
  })
})

test.describe('ordering trips', () => {
  test.afterEach(async () => {
    const s = JSON.parse(await readFile(SITE, 'utf8'))
    delete s.order
    await writeFile(SITE, JSON.stringify(s, null, 2))
  })

  const names = (page: Page) => page.locator('.order-list .order-name').allTextContents()
  const chapters = (page: Page) => page.locator('section.chapter').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))

  test('drag a trip into place, or move it with the keys', async ({ page, browser }) => {
    await open(page, '/')
    await page.getByRole('button', { name: 'order', exact: true }).click()
    expect(await names(page)).toEqual(['alps 2026', 'korea 2025', 'lisbon 2025', 'notes 2024'])
    await expect(page.locator('section.chapter').first()).toBeHidden()

    // drag lisbon above alps
    const grip = (await page.getByRole('button', { name: 'move lisbon 2025' }).boundingBox())!
    const top = (await page.getByRole('button', { name: 'move alps 2026' }).boundingBox())!
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + ((top.y - grip.y) * i) / 10)
    await page.mouse.up()
    expect(await names(page)).toEqual(['lisbon 2025', 'alps 2026', 'korea 2025', 'notes 2024'])

    // notes up one with the keyboard
    await page.getByRole('button', { name: 'move notes 2024' }).focus()
    await page.keyboard.press('ArrowUp')
    expect(await names(page)).toEqual(['lisbon 2025', 'alps 2026', 'notes 2024', 'korea 2025'])
    await expect(page.getByRole('button', { name: 'move notes 2024' })).toBeFocused()

    await expect.poll(async () => JSON.parse(await readFile(SITE, 'utf8')).order).toEqual(['lisbon-2025', 'alps-2026', 'notes-2024', 'korea-2025'])
    await page.getByRole('button', { name: 'done' }).click()
    await expect(page.locator('.order')).toHaveCount(0)
    await expect.poll(() => chapters(page)).toEqual(['lisbon 2025', 'alps 2026', 'notes 2024', 'korea 2025'])
    await page.reload()
    await ready(page)
    expect(await chapters(page)).toEqual(['lisbon 2025', 'alps 2026', 'notes 2024', 'korea 2025'])

    const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const them = await visitor.newPage()
    await open(them, '/')
    expect(await chapters(them)).toEqual(['lisbon 2025', 'alps 2026'])
    await expect(them.getByRole('button', { name: 'order', exact: true })).toHaveCount(0)
    await visitor.close()
  })
})
