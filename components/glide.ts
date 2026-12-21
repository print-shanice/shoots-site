'use client'

import { PAGE_EVENT } from './Curtain'
import { restoreIfReturning, settleInView } from './scrollMemory'

// Photo-page view transitions run by hand: React only animates enter/exit for a <ViewTransition> above
// every DOM node of the inserted subtree, and doesn't animate browser history navigations at all.
//
// The page is frozen while an update callback runs (rAF doesn't fire either), so callers wait for
// photos before starting one. Starting one also cuts off any that is still running, so each waits
// for the last to land.

export type Step = 'next' | 'prev'

const PAGE_WAIT = 1000 // ms to wait for the page behind to mount
const IMAGE_WAIT = 600 // ms to wait for its photo to decode
const DECODE_WAIT = 250 // ms to wait for a photo that is already loaded
const HURRY = 2.5 // playback rate once something else has been asked for

type ActiveDocument = Document & { activeViewTransition?: ViewTransition | null }

let current: Promise<void> | null = null
let hurried = false
const named: HTMLElement[] = []

function name(el: Element | null, n: string) {
  if (!(el instanceof HTMLElement)) return
  el.style.viewTransitionName = n
  named.push(el)
}

export function within(p: Promise<unknown>, ms: number) {
  return Promise.race([p, new Promise((r) => window.setTimeout(r, ms))])
}

function decoded(img: HTMLImageElement | null | undefined) {
  return img ? img.decode().catch(() => undefined) : Promise.resolve()
}

function canGlide() {
  return typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const hero = () => document.querySelector('.viewer .hero')
const count = () => document.querySelector('.viewer .count-n')

/** Running view transition animations; `text` adds the photo page's own, which are timed with them. */
function moving(text = false) {
  return document.getAnimations().filter((a) => {
    const e = a.effect as KeyframeEffect | null
    return e?.pseudoElement?.startsWith('::view-transition') || (text && !!e?.target?.closest('.viewer :is(.topnav, .viewer-foot)'))
  })
}

function speedUp() {
  if (hurried) moving(true).forEach((a) => a.updatePlaybackRate(HURRY))
}

/** Finishes the running animation sooner, from where it is. */
export function hurry() {
  hurried = true
  speedUp()
}

/** Resolves once no view transition is running, React's included. */
export async function landed() {
  while (current) await current
  const t = (document as ActiveDocument).activeViewTransition
  if (t) {
    t.ready.then(speedUp, () => undefined)
    await t.finished.catch(() => undefined)
  } else await Promise.all(moving().map((a) => a.finished.catch(() => undefined)))
}

function play(kind: Step | 'back', update: () => Promise<unknown>, moved?: () => void) {
  const root = document.documentElement
  root.dataset.glide = kind
  hurried = false
  const t = document.startViewTransition(async () => { await update() })
  t.ready.then(speedUp, () => undefined).then(moved)
  current = t.finished.catch(() => undefined).then(() => {
    for (const el of named.splice(0)) el.style.viewTransitionName = ''
    delete root.dataset.glide
    current = null
  })
  return current
}

/** Slides the photo on screen out and the one `show` renders in. `moved` runs once they are moving: a
 *  React commit before the capture clears the names set here, so nothing else may render until then. */
export async function slide(dir: Step, show: () => void, moved: () => void) {
  if (!canGlide()) {
    show()
    return moved()
  }
  await landed()
  name(hero(), 'glide-out')
  name(count(), 'count-out')
  await play(dir, async () => {
    show()
    name(hero(), 'glide-in')
    name(count(), 'count-in')
    // the full photo if the browser still has it, otherwise the copy under it
    const full = hero()?.querySelector<HTMLImageElement>('img.hi')
    await within(decoded(full?.complete ? full : hero()?.querySelector('img')), DECODE_WAIT)
  }, moved)
}

/** Goes back with `go`, shrinking the photo into its frame (`vt`). */
export async function glideBack(go: () => void, vt: string) {
  if (!canGlide()) return go()
  await landed()
  name(hero(), 'glide-photo')
  await play('back', async () => {
    const page = new Promise<void>((r) => window.addEventListener(PAGE_EVENT, () => r(), { once: true }))
    go()
    await within(page, PAGE_WAIT)
    await land(vt)
  })
}

/** Restore scroll now (not on the curtain's next frame), then hand the name to the photo's frame. */
async function land(vt: string) {
  restoreIfReturning()
  settleInView()
  const frame = document.querySelector<HTMLElement>(`.frame[data-vt="${CSS.escape(vt)}"]`)
  if (!frame) return
  name(frame, 'glide-photo')
  // the strip's other photos drift in towards it
  const strip = frame.closest('[data-strip]')
  strip?.querySelectorAll<HTMLElement>('.frame').forEach((f) => {
    if (f === frame) return
    f.dataset.drift = f.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING ? 'left' : 'right'
    const done = (e: AnimationEvent) => {
      if (e.target !== f || e.animationName !== 'drift') return
      f.removeEventListener('animationend', done)
      delete f.dataset.drift
    }
    f.addEventListener('animationend', done)
  })
  await within(decoded(frame.querySelector('img')), IMAGE_WAIT)
}
