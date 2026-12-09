import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { OWNER_STATE, SHARE_TOKEN, open } from './helpers'

test.use({ storageState: OWNER_STATE })

// what a signed-out visitor gets for a url
const visitorStatus = async (request: APIRequestContext, path: string) => {
  const res = await request.fetch(path, { headers: { cookie: '' } })
  return res.status()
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
  await expect(page.getByRole('region', { name: 'korea 2025' }).getByText('link only')).toBeVisible()
  await expect(page.getByRole('region', { name: 'notes 2024' }).getByText('private')).toBeVisible()
})

test('visibility controls change what visitors see', async ({ page, request }) => {
  await open(page, '/trip/notes-2024')
  const media = '/media/notes-2024/n01/640'
  expect(await visitorStatus(request, media)).toBe(404)

  await page.getByRole('button', { name: 'public' }).click()
  await expect(page.getByRole('button', { name: 'public' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => visitorStatus(request, media)).toBe(200)

  await page.getByRole('button', { name: 'private' }).click()
  await expect.poll(() => visitorStatus(request, media)).toBe(404)
  await page.reload()
  await expect(page.getByRole('button', { name: 'private' })).toHaveAttribute('aria-pressed', 'true')
})

test('select several photos and hide them', async ({ page }) => {
  await open(page, '/trip/notes-2024')
  const bar = page.getByRole('toolbar', { name: 'selected photos' })

  // circle, then shift-click for a range
  await tile(page, 0).getByRole('button', { name: 'select' }).click()
  await tile(page, 2).getByRole('button', { name: 'select' }).click({ modifiers: ['Shift'] })
  await expect(bar.getByText('3 selected')).toBeVisible()

  // while selecting, clicking a photo selects it instead of opening it
  await tile(page, 3).locator('a').click()
  await expect(page).toHaveURL('/trip/notes-2024')
  await expect(bar.getByText('4 selected')).toBeVisible()

  await tile(page, 3).locator('a').click({ modifiers: ['ControlOrMeta'] })
  await expect(bar.getByText('3 selected')).toBeVisible()

  await bar.getByRole('button', { name: 'hide' }).click()
  await expect(bar).toBeHidden()
  await expect(page.locator('.rows .tile.hidden')).toHaveCount(3)
  await expect(page.getByText('4 photos, 3 hidden')).toBeVisible()

  // saved
  await expect.poll(async () => {
    await page.reload()
    return page.locator('.rows .tile.hidden').count()
  }).toBe(3)

  // esc clears a selection
  await tile(page, 0).getByRole('button', { name: 'select' }).click()
  await expect(bar).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(bar).toBeHidden()

  await tile(page, 0).getByRole('button', { name: 'select' }).click()
  await bar.getByRole('button', { name: 'select all' }).click()
  await expect(bar.getByText('4 selected')).toBeVisible()
  await bar.getByRole('button', { name: 'show' }).click()
  await expect(page.locator('.rows .tile.hidden')).toHaveCount(0)
  await expect.poll(async () => {
    await page.reload()
    return page.locator('.rows .tile.hidden').count()
  }).toBe(0)
})

test('photo shortcuts hide and make a cover', async ({ page, request }) => {
  await open(page, '/trip/lisbon-2025/l02')
  const media = '/media/lisbon-2025/l02/640'

  await page.keyboard.press('h')
  await expect(page.locator('.tag-inline')).toHaveText('hidden')
  await expect.poll(() => visitorStatus(request, media)).toBe(404)
  await page.keyboard.press('h')
  await expect(page.getByRole('status')).toHaveText('shown')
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

test('share links show the visitor view, even when signed in', async ({ page }) => {
  await open(page, `/t/${SHARE_TOKEN}`)
  await expect(page.getByRole('heading', { name: 'korea 2025' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'copy link' })).toHaveCount(0)
  await expect(page.locator('.pick')).toHaveCount(0)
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
