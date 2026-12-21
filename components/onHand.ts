'use client'

// Photos that can be shown without waiting: the copies strips and rows have already loaded, and full
// photos loaded ahead of a step. Private photos always come from the server, so this matters most there.

import type { PhotoProps } from '@/lib/access'

export const SIZES = '(max-width: 700px) 100vw, 92vw'
const KEEP = 8 // full photos held on to

interface Full { img: HTMLImageElement; ready: boolean; done: Promise<void> }

const copies = new Map<string, string>() // view transition name -> src
const full = new Map<string, Full>() // srcset -> photo

/** Notes the copy each loaded frame shows. Called when leaving a page. */
export function noteCopies() {
  document.querySelectorAll<HTMLElement>('.frame[data-vt]').forEach((f) => {
    const img = f.querySelector('img')
    if (img?.complete && img.naturalWidth) copies.set(f.dataset.vt!, img.currentSrc)
  })
}

/** Loads and decodes the full photo, once. */
export function load(p: PhotoProps): Promise<void> {
  const have = full.get(p.srcSet)
  if (have) return have.done
  const img = new Image()
  const entry: Full = { img, ready: false, done: Promise.resolve() }
  entry.done = new Promise<void>((r) => {
    img.onload = () => img.decode().catch(() => undefined).then(() => { entry.ready = true; r() })
    img.onerror = () => { full.delete(p.srcSet); r() }
  })
  img.sizes = SIZES
  img.srcset = p.srcSet
  full.set(p.srcSet, entry)
  if (full.size > KEEP) full.delete(full.keys().next().value!)
  return entry.done
}

/** Resolves once there is something of the photo to show. */
export function onHand(p: PhotoProps): Promise<void> {
  return copies.has(p.vt) ? Promise.resolve() : load(p)
}

/** What to show under the full photo until it is in, or null when it is ready and there is no copy. */
export function underFor(p: PhotoProps & { under: string }): string | null {
  return copies.get(p.vt) ?? (full.get(p.srcSet)?.ready ? null : p.under)
}
