import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { OWNER_STATE, open, ready } from './helpers'

test.use({ storageState: OWNER_STATE })

const SITE = path.resolve('.e2e/site.json')

// takes trips made by a test back out of the server's saved settings
const forget = async (...slugs: string[]) => {
  const s = JSON.parse(await readFile(SITE, 'utf8'))
  for (const slug of slugs) delete s.trips[slug]
  await writeFile(SITE, JSON.stringify(s, null, 2))
}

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
