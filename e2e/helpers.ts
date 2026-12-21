import path from 'node:path'
import { expect, type Page } from '@playwright/test'

export const SHARE_TOKEN = 'e2e-share-token' // set in fixture.mjs
export const SHARE_PASSWORD = 'plum-otter-river-41'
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

export interface RecordedAnimation { pseudo: string | null; on: string; duration: number; delay: number; props: string[] }
/** `cut`: another one started before it ended. `held`: ms the page stood still before it moved. */
type Recorded = { anims: RecordedAnimation[]; done: boolean; cut: boolean; held: number }
type Recording = Window & { __vt?: Recorded[] }

/** Records every view transition started from now on, with the animations it runs. */
export async function recordTransitions(page: Page) {
  await page.evaluate(() => {
    const w = window as Recording
    w.__vt = []
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = ((arg: Parameters<typeof start>[0]) => {
      const from = performance.now()
      for (const r of w.__vt!) if (!r.done) r.cut = true
      const t = start(arg)
      const rec: Recorded = { anims: [], done: false, cut: false, held: 0 }
      w.__vt!.push(rec)
      const skip = ['offset', 'computedOffset', 'easing', 'composite']
      t.ready
        .then(() => {
          rec.held = performance.now() - from
          rec.anims = document.getAnimations().map((a) => {
            const e = a.effect as KeyframeEffect
            const props = new Set(e.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !skip.includes(p))))
            const { duration, delay = 0 } = e.getTiming()
            const on = e.target instanceof Element ? e.target.className.toString() : ''
            return { pseudo: e.pseudoElement, on, duration: Number(duration), delay, props: [...props] }
          })
        })
        .catch(() => {})
      t.finished.finally(() => { rec.done = true })
      return t
    }) as typeof document.startViewTransition
  })
}

/** Waits for the recorded view transitions (at least `min`) to finish and returns them. */
export async function transitions(page: Page, min = 1) {
  await page.waitForFunction((n) => {
    const v = (window as Recording).__vt
    return !!v && v.length >= n && v.every((r) => r.done)
  }, min)
  return page.evaluate(() => (window as Recording).__vt!.splice(0))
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

/** Opens a share link and enters its password. */
export async function unlock(page: Page, token = SHARE_TOKEN, password = SHARE_PASSWORD) {
  await open(page, `/t/${token}`)
  await page.getByLabel('password').fill(password)
  await page.getByRole('button', { name: 'open' }).click()
  await expect(page.getByLabel('password')).toHaveCount(0)
  await ready(page)
}
