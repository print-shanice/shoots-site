import path from 'node:path'
import { expect, type Page } from '@playwright/test'

export const SHARE_TOKEN = 'e2e-share-token' // set in fixture.mjs
export const OWNER_PASSWORD = 'e2e owner password'
export const OWNER_STATE = path.resolve('.e2e/owner.json')

/** Waits for the loading curtain to lift and the page fade to finish. */
export async function ready(page: Page) {
  await page.waitForFunction(() => {
    const c = document.documentElement.classList
    return c.contains('hydrated') && !c.contains('curtained') && !c.contains('leaving')
  })
}

/** Waits for page-change animations (the photo zoom, prev/next slides) to finish. */
export async function settled(page: Page) {
  await ready(page)
  await page.waitForFunction(() => !(document as Document & { activeViewTransition?: unknown }).activeViewTransition)
}

export async function open(page: Page, path: string) {
  await page.goto(path)
  await ready(page)
}

/** Every photo frame on the page has loaded a real image. */
export async function expectPhotosLoaded(page: Page) {
  const frames = page.locator('.frame img')
  await expect(frames.first()).toBeVisible()
  await expect
    .poll(() => frames.evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)))
    .toBe(true)
}
