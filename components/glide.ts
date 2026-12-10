'use client'

import { PAGE_EVENT } from './Curtain'
import { restoreIfReturning, settleInView } from './scrollMemory'

// Photo-page view transitions run by hand. React only animates enter/exit for a <ViewTransition>
// above every DOM node of the inserted subtree, and the whole viewer remounts per photo, so
// prev/next never animated. Browser history navigations (back) aren't animated by React at all.
//
// Rendering is suppressed while the update callback runs, so it must not wait on rAF.

export type Glide = 'next' | 'prev' | 'back'

/** Fired with the step that was asked for while another one was still running. */
export const GLIDE_EVENT = 'shoots:glide'

const PAGE_WAIT = 1000 // ms to wait for the next page to mount
const IMAGE_WAIT = 600 // ms to wait for its photo to decode

let busy = false
let queued: Glide | null = null
const named: HTMLElement[] = []

function name(el: Element | null, n: string) {
  if (!(el instanceof HTMLElement)) return
  el.style.viewTransitionName = n
  named.push(el)
}

function within(p: Promise<unknown>, ms: number) {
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

/** Navigates with `go`. next/prev slide the photos across; back shrinks the photo into its frame (`vt`). */
export function glide(kind: Glide, go: () => void, vt?: string) {
  if (busy) {
    queued = kind
    return
  }
  if (!canGlide()) return go()
  const root = document.documentElement
  const old = hero()
  if (kind === 'back') name(old, 'glide-photo')
  else {
    name(old, 'glide-out')
    name(count(), 'count-out')
  }
  root.dataset.glide = kind
  busy = true

  const t = document.startViewTransition(async () => {
    const page = new Promise<void>((r) => window.addEventListener(PAGE_EVENT, () => r(), { once: true }))
    go()
    await within(page, PAGE_WAIT)
    if (kind === 'back') return land(vt)
    const next = hero()
    if (!next || next === old) return
    name(next, 'glide-in')
    name(count(), 'count-in')
    await within(decoded(next.querySelector<HTMLImageElement>('img.hi')), IMAGE_WAIT)
  })

  t.finished.finally(() => {
    for (const el of named.splice(0)) el.style.viewTransitionName = ''
    delete root.dataset.glide
    busy = false
    const k = queued
    queued = null
    if (k) window.dispatchEvent(new CustomEvent<Glide>(GLIDE_EVENT, { detail: k }))
  })
}

/** Back: restore scroll now (not on the curtain's next frame), then hand the name to the photo's frame. */
async function land(vt: string | undefined) {
  restoreIfReturning()
  settleInView()
  const frame = vt ? document.querySelector<HTMLElement>(`.frame[data-vt="${CSS.escape(vt)}"]`) : null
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
