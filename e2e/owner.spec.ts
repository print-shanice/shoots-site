import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test'
import { OWNER_STATE, SHARE_TOKEN, open, ready, settled, unlock } from './helpers'

test.use({ storageState: OWNER_STATE })

// what a signed-out visitor gets for a url
const visitorStatus = async (request: APIRequestContext, path: string) => {
  const res = await request.fetch(path, { headers: { cookie: '' } })
  return res.status()
}

// a signed-out visitor who has entered the share link's password
const linkVisitor = async (browser: Browser) => {
  // test.use's owner session would otherwise carry over
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  await unlock(await context.newPage())
  return context
}

// sets when the friends link ends, straight in the server's saved settings
const SITE = path.resolve('.e2e/site.json')
const endFriends = async (expires: string) => {
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  s.trips['korea-2025'].links[0].expires = expires
  await writeFile(SITE, JSON.stringify(s, null, 2))
}

const tile = (page: Page, i: number) => page.locator('.rows .tile').nth(i)

test('owner sees every trip, labelled', async ({ page }) => {
  await open(page, '/')
  expect(await page.locator('section.chapter').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))).toEqual([
    'alps 2026',
    'korea 2025',
    'lisbon 2025',
    'notes 2024',
  ])
  await expect(page.getByRole('region', { name: 'korea 2025' }).getByText('private')).toBeVisible()
  await expect(page.getByRole('region', { name: 'notes 2024' }).getByText('private')).toBeVisible()
})

const lens = (page: Page, name: string) => page.getByRole('group', { name: 'who sees it' }).getByRole('button', { name: new RegExp(`^${name}`) })
const choose = (page: Page) => page.getByRole('button', { name: 'choose photos' }).click()
const done = (page: Page) => page.getByRole('group', { name: 'who sees it' }).locator('..').getByRole('button', { name: 'done' }).click()
const openSettings = (page: Page) => page.locator('.controls').getByRole('button', { name: 'settings' }).click()
const picks = (page: Page) => page.locator('.rows .tile-btn').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-pressed') === 'true'))

test('the front page switch changes what visitors see', async ({ page, request }) => {
  await open(page, '/trip/notes-2024')
  const media = '/media/notes-2024/n01/640'
  expect(await visitorStatus(request, media)).toBe(404)

  await lens(page, 'everyone').click()
  await openSettings(page)
  const front = page.getByRole('checkbox', { name: 'on the front page' })
  await front.check()
  await expect.poll(() => visitorStatus(request, media)).toBe(200)
  await expect(page.getByRole('button', { name: 'copy link' })).toBeVisible()

  await front.uncheck()
  await expect.poll(() => visitorStatus(request, media)).toBe(404)
  await expect(page.getByRole('button', { name: 'copy link' })).toHaveCount(0)
  // the view is kept across a reload
  await page.reload()
  await expect(lens(page, 'everyone')).toHaveAttribute('aria-pressed', 'true')
  await openSettings(page)
  await expect(page.getByRole('checkbox', { name: 'on the front page' })).not.toBeChecked()
})

test('choose and see what everyone sees', async ({ page, request }) => {
  await open(page, '/trip/lisbon-2025')
  // me: every photo, no marks, clicks open
  await expect(page.locator('.rows .tile')).toHaveCount(6)
  await expect(page.locator('.tick')).toHaveCount(0)

  await lens(page, 'everyone').click()
  await expect(page.locator('.tick')).toHaveCount(0)
  await choose(page)
  expect(await picks(page)).toEqual([true, true, true, true, true, true])

  // a click takes a photo out instead of opening it; shift-click does the range
  await tile(page, 1).locator('.tile-btn').click()
  await expect(page).toHaveURL('/trip/lisbon-2025')
  await tile(page, 3).locator('.tile-btn').click({ modifiers: ['Shift'] })
  expect(await picks(page)).toEqual([true, false, false, false, true, true])
  await expect(lens(page, 'everyone')).toHaveText(/everyone\s*3/)
  await expect.poll(() => visitorStatus(request, '/media/lisbon-2025/l03/640')).toBe(404)

  await done(page)
  await expect(page.locator('.rows .tile')).toHaveCount(3)
  await expect(page.locator('.tick')).toHaveCount(0)

  // quick clicks all stick
  await choose(page)
  for (const i of [1, 2, 3]) await tile(page, i).locator('.tile-btn').click()
  await expect.poll(async () => {
    await page.reload()
    return picks(page)
  }).toEqual([true, true, true, true, true, true])
  await expect.poll(() => visitorStatus(request, '/media/lisbon-2025/l03/640')).toBe(200)

  // select all, and clear once everything is picked
  await page.getByRole('button', { name: 'clear' }).click()
  expect(await picks(page)).toEqual(Array(6).fill(false))
  await expect.poll(() => visitorStatus(request, '/media/lisbon-2025/l01/640')).toBe(404)
  await page.getByRole('button', { name: 'select all' }).click()
  expect(await picks(page)).toEqual(Array(6).fill(true))
  await expect.poll(() => visitorStatus(request, '/media/lisbon-2025/l01/640')).toBe(200)

  // nothing is dimmed on the owner's own view
  await lens(page, 'me').click()
  expect(await page.locator('.rows .frame').evaluateAll((fs) => fs.map((f) => getComputedStyle(f).opacity))).toEqual(Array(6).fill('1'))
})

test('a share link has its own photos and downloads', async ({ page, browser }) => {
  const friend = await linkVisitor(browser)
  const status = async (path: string) => (await friend.request.get(path)).status()
  await open(page, '/trip/korea-2025')
  await lens(page, 'friends').click()
  await choose(page)
  expect(await picks(page)).toEqual([true, true, true, true, false])
  const k05 = `/media/korea-2025/k05/640?k=${SHARE_TOKEN}`
  const dl = `/download/korea-2025/k01?k=${SHARE_TOKEN}`

  await tile(page, 4).locator('.tile-btn').click()
  await expect.poll(() => status(k05)).toBe(200)
  await tile(page, 4).locator('.tile-btn').click()
  await expect.poll(() => status(k05)).toBe(404)

  await done(page)
  await openSettings(page)
  const downloads = page.getByRole('checkbox', { name: 'allow downloads' })
  await expect(downloads).toBeChecked()
  await downloads.uncheck()
  await expect.poll(() => status(dl)).toBe(404)
  await downloads.check()
  await expect.poll(() => status(dl)).toBe(200)
  await friend.close()
})

test('an ended link stops working until it gets 7 more days', async ({ page, browser }) => {
  const friend = await linkVisitor(browser)
  const status = async (p: string) => (await friend.request.get(p)).status()
  const k01 = `/media/korea-2025/k01/640?k=${SHARE_TOKEN}`
  try {
    await endFriends('2026-01-01T12:00:00.000Z')
    await expect.poll(() => status(`/t/${SHARE_TOKEN}`)).toBe(404)
    expect(await status(k01)).toBe(404)

    await open(page, '/trip/korea-2025')
    await expect(lens(page, 'friends')).toHaveText(/friends\s*ended/)
    await lens(page, 'friends').click()
    await openSettings(page)
    const more = page.locator('.settings')
    await expect(more.getByText('ended 1 jan')).toBeVisible()
    await expect(page.getByRole('button', { name: 'copy link' })).toHaveCount(0)
    await more.getByRole('button', { name: '7 more days' }).click()
    await expect(more.getByText(/^ends \d+ \w+$/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'copy link' })).toBeVisible()
    await expect.poll(() => status(k01)).toBe(200)
    expect(await status(`/t/${SHARE_TOKEN}`)).toBe(200)
  } finally {
    await endFriends('2999-01-01T00:00:00.000Z')
    await friend.close()
  }
})

test('make, name, unlock, new password and delete a link', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, '/trip/alps-2026')
  await page.getByRole('button', { name: '+ new link' }).click()
  await expect(lens(page, 'new link')).toHaveAttribute('aria-pressed', 'true')
  const name = page.getByRole('textbox', { name: 'link name' })
  await expect(name).toBeFocused()
  await name.fill('mum')
  await name.press('Enter')
  await expect(lens(page, 'mum')).toHaveAttribute('aria-pressed', 'true')
  await choose(page)
  expect(await picks(page)).toEqual(Array(8).fill(false))
  await tile(page, 7).locator('.tile-btn').click()
  await expect(lens(page, 'mum')).toHaveText(/mum\s*1/)
  await done(page) // a new link's settings start open

  const more = page.locator('.settings')
  const copied = async (what: 'link' | 'password') => {
    await (what === 'link' ? page : more).getByRole('button', { name: `copy ${what}` }).click()
    await expect((what === 'link' ? page : more).getByRole('button', { name: 'copied' })).toBeVisible()
    return page.evaluate(() => navigator.clipboard.readText())
  }
  const token = new URL(await copied('link')).pathname.slice(3)
  expect(token).toMatch(/^[\w-]{12}$/)
  const first = await copied('password')
  expect(first).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/)
  await expect(more.getByText(first)).toBeVisible()
  await expect(more.getByText(/^ends \d+ \w+$/)).toBeVisible()

  // a8 is hidden from everyone but in this link
  const a08 = `/media/alps-2026/a08/640?k=${token}`
  const friend = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const status = async (p: string) => (await friend.request.get(p)).status()
  expect(await status(a08)).toBe(404)
  await unlock(await friend.newPage(), token, first)
  expect(await status(a08)).toBe(200)

  await page.getByRole('button', { name: 'new password' }).click()
  await page.getByRole('button', { name: 'old password stops working. confirm' }).click()
  await expect(more.getByText(first)).toHaveCount(0)
  await expect.poll(() => status(a08)).toBe(404)
  const second = await copied('password')
  expect(second).not.toBe(first)
  await unlock(await friend.newPage(), token, second)
  expect(await status(a08)).toBe(200)

  await page.getByRole('button', { name: 'delete link' }).click()
  await page.getByRole('button', { name: 'link stops working. confirm' }).click()
  await expect(lens(page, 'mum')).toHaveCount(0)
  await expect(lens(page, 'me')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => status(a08)).toBe(404)
  expect(await status(`/t/${token}`)).toBe(404)
  await friend.close()
})

test('photo shortcuts take a photo off the public trip and make a cover', async ({ page, request }) => {
  await open(page, '/trip/lisbon-2025/l02')
  const media = '/media/lisbon-2025/l02/640'

  await page.keyboard.press('h')
  await expect(page.getByRole('status')).toHaveText('not public')
  await expect.poll(() => visitorStatus(request, media)).toBe(404)
  await page.keyboard.press('h')
  await expect(page.getByRole('status')).toHaveText('public')
  await expect.poll(() => visitorStatus(request, media)).toBe(200)

  await page.keyboard.press('c')
  await expect(page.getByRole('status')).toHaveText('now the cover')
  await expect.poll(async () => {
    await open(page, '/trip/lisbon-2025')
    return tile(page, 0).locator('a').getAttribute('href')
  }).toBe('/trip/lisbon-2025/l02')

  // put l01 back in front
  await tile(page, 1).hover()
  await tile(page, 1).getByRole('button', { name: 'make cover' }).click()
  await expect.poll(async () => {
    await page.reload()
    return tile(page, 0).locator('a').getAttribute('href')
  }).toBe('/trip/lisbon-2025/l01')
})

test('photo shortcuts act on the photo stepped to', async ({ page }) => {
  await open(page, '/trip/lisbon-2025')
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL(/\/l01$/)
  await settled(page)
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(/\/l02$/)
  await settled(page)

  const place = page.getByLabel('place')
  await page.keyboard.press('p')
  await place.fill('alfama')
  await place.press('Enter')
  await page.keyboard.press('h')
  await expect(page.getByText('not public')).toBeVisible()
  await expect(page.getByText('2 of 6')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(/\/l03$/)
  await settled(page)
  await expect(place).toHaveValue('')
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/\/l02$/)
  await settled(page)
  await expect(place).toHaveValue('alfama')

  // saved on that photo, then put back
  await page.reload()
  await ready(page)
  await expect(page.getByText('2 of 6')).toBeVisible()
  await expect(place).toHaveValue('alfama')
  await page.keyboard.press('h')
  await expect(page.locator('.note')).toHaveText('public')
  await page.keyboard.press('p')
  await place.fill('')
  await place.press('Enter')
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect(place).toHaveValue('')
})

const tileIds = (page: Page) => page.locator('.rows .tile').evaluateAll((ts) => ts.map((t) => (t as HTMLElement).dataset.id!.slice(1)).join(' '))
const stripIds = (page: Page, trip: string) =>
  page.locator(`[data-strip="${trip}"] > a`).evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname.slice(-2)).join(' '))
const middle = async (l: Locator) => {
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.x }
}

test('a photo held in a strip can be dragged into place, and a quick drag scrolls', async ({ page, browser }) => {
  await page.setViewportSize({ width: 900, height: 675 })
  await open(page, '/')
  const photo = (n: number) => page.locator('[data-strip="alps-2026"] > a').nth(n)
  const strip = page.locator('[data-strip="alps-2026"]')
  expect(await stripIds(page, 'alps-2026')).toBe('01 02 03 04 05 06 07')

  await photo(0).hover() // waits for the curtain to finish fading
  const a = await middle(photo(0))
  const c = await middle(photo(2))
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await expect(strip).toHaveAttribute('data-lift', 'up')
  await page.mouse.move(c.x, a.y, { steps: 10 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  await expect.poll(() => stripIds(page, 'alps-2026')).toBe('02 03 01 04 05 06 07')
  await expect(page).toHaveURL('/')
  await expect(strip).not.toHaveAttribute('data-lift')

  // visitors get the new order; the hidden a08 keeps its place at the end
  const visitor = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage()
  await expect.poll(async () => {
    await open(visitor, '/')
    return stripIds(visitor, 'alps-2026')
  }).toBe('02 03 01 04 05 06 07')
  await expect(visitor.locator('[data-order]')).toHaveCount(0)
  await visitor.context().close()
  await open(page, '/trip/alps-2026')
  expect(await tileIds(page)).toBe('02 03 01 04 05 06 07 08')

  // put it back, on the trip page, where a mouse needs no hold
  await tile(page, 2).hover()
  const from = await middle(tile(page, 2))
  const to = await middle(tile(page, 0))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.left + 10, to.y, { steps: 10 })
  await expect(tile(page, 0)).toHaveClass(/drop-before/)
  await page.mouse.up()
  await expect.poll(() => tileIds(page)).toBe('01 02 03 04 05 06 07 08')
  await expect(page).toHaveURL('/trip/alps-2026')
  await expect.poll(async () => {
    await open(page, '/')
    return stripIds(page, 'alps-2026')
  }).toBe('01 02 03 04 05 06 07')

  await photo(1).hover()
  const b = await middle(photo(1))
  await page.mouse.move(b.x, b.y)
  await page.mouse.down()
  await page.mouse.move(b.x - 200, b.y, { steps: 6 })
  await page.mouse.up()
  expect(await strip.evaluate((s) => s.scrollLeft)).toBeGreaterThan(100)
  expect(await stripIds(page, 'alps-2026')).toBe('01 02 03 04 05 06 07')
})

test('photos can be ordered in what everyone sees', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await lens(page, 'everyone').click()
  await expect(page.locator('.rows .tile')).toHaveCount(7)
  const drag = async (i: number, j: number) => {
    await tile(page, i).hover()
    const from = await middle(tile(page, i))
    const to = await middle(tile(page, j))
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.left + 10, to.y, { steps: 10 })
    await page.waitForTimeout(60)
    await page.mouse.up()
  }
  await drag(1, 0)
  await expect.poll(() => tileIds(page)).toBe('02 01 03 04 05 06 07')
  await page.waitForTimeout(500) // the tiles slide into place
  await drag(1, 0)
  await expect.poll(async () => {
    await page.reload()
    return tileIds(page)
  }).toBe('01 02 03 04 05 06 07')
  await lens(page, 'me').click()
  await expect.poll(() => tileIds(page)).toBe('01 02 03 04 05 06 07 08')
})

test('places are saved', async ({ page }) => {
  await open(page, '/trip/notes-2024')
  const places = page.getByLabel('places')
  await places.fill('kyoto · nara')
  await places.press('Enter')
  await expect.poll(async () => {
    await page.reload()
    return page.getByLabel('places').inputValue()
  }).toBe('kyoto · nara')
  await page.getByLabel('places').fill('')
  await page.getByLabel('places').press('Enter')
  await expect.poll(async () => {
    await page.reload()
    return page.getByLabel('places').inputValue()
  }).toBe('')
})

const rename = async (page: Page, name: string) => {
  const field = page.getByRole('textbox', { name: 'trip name' })
  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  if (name) await page.keyboard.type(name)
  else await page.keyboard.press('Delete')
  await page.keyboard.press('Enter')
}

test('a trip can be renamed in place', async ({ page }) => {
  await open(page, '/trip/korea-2025')
  await rename(page, 'seoul')
  await expect.poll(async () => {
    await open(page, '/')
    return page.getByRole('link', { name: 'seoul', exact: true }).getAttribute('href')
  }).toBe('/trip/korea-2025')
  await open(page, '/trip/korea-2025')
  await expect(page.getByRole('textbox', { name: 'trip name' })).toHaveText('seoul')
  await rename(page, 'korea 2025')
  await expect.poll(async () => {
    await page.reload()
    return page.getByRole('textbox', { name: 'trip name' }).textContent()
  }).toBe('korea 2025')
})

test('pasted lines become one plain line, without phone capitals', async ({ page }) => {
  await open(page, '/trip/korea-2025')
  const field = page.getByRole('textbox', { name: 'trip name' })
  await expect(field).toHaveAttribute('autocapitalize', 'none')
  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  await field.evaluate((el) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'seoul\n busan')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(field).toHaveText('seoul busan')
  await page.keyboard.press('Escape')
  await expect(field).toHaveText('korea 2025')
})

test('esc and an empty name keep the old name', async ({ page }) => {
  await open(page, '/trip/korea-2025')
  const field = page.getByRole('textbox', { name: 'trip name' })
  await field.click()
  await page.keyboard.type('x')
  await page.keyboard.press('Escape')
  await expect(field).toHaveText('korea 2025')
  await rename(page, '')
  await expect(field).toHaveText('korea 2025')
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'trip name' })).toHaveText('korea 2025')
})

test('share links show the visitor view, even when signed in', async ({ page }) => {
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'korea 2025' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'trip name' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'copy link' })).toHaveCount(0)
  await expect(page.locator('.tick')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'who sees it' })).toHaveCount(0)
})

test('sign out', async ({ browser }) => {
  // a separate context, so the saved session stays valid for other tests
  const context = await browser.newContext({ storageState: OWNER_STATE })
  const page = await context.newPage()
  await open(page, '/')
  await page.getByRole('button', { name: 'sign out' }).click()
  await expect(page.getByRole('button', { name: 'sign out' })).toHaveCount(0)
  await expect(page.locator('section.chapter')).toHaveCount(2)
  await context.close()
})
