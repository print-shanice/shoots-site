'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Frame from './Frame'
import { loadAhead } from './ahead'
import { edgeScroll, useLift, type Lifted } from './useLift'
import { usePhotoOrder } from './usePhotoOrder'
import { usePrefetch } from './usePrefetch'
import type { PhotoProps } from '@/lib/access'
import { layout, rowTarget } from '@/lib/layout'
import type { Side } from '@/lib/order'

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
const LEAD = 6 // photos loaded at once; the rest load as they come within a screen and a half

/** view: visitors and previews. me: the owner's trip, with make cover.
 *  pick: clicks add or remove photos (onPick) instead of opening them.
 *  With `order` (owner), photos can be dragged into place; on touch screens, held first. */
export type RowsMode = 'view' | 'me' | 'pick'

/** Slides tiles from where they were to their new places. */
function settle(box: HTMLElement, was: Map<string, DOMRect>, front: string) {
  box.querySelectorAll<HTMLElement>('.tile').forEach((t) => {
    const a = was.get(t.dataset.id!)
    const b = t.getBoundingClientRect()
    if (!a || (a.left === b.left && a.top === b.top && a.width === b.width)) return
    const z = t.dataset.id === front ? 2 : 1
    t.animate(
      [{ transformOrigin: '0 0', zIndex: z, transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transformOrigin: '0 0', zIndex: z, transform: 'none' }],
      { duration: 380, easing: 'cubic-bezier(.2, .7, .2, 1)' },
    )
  })
}

export default function Rows({
  photos: given, slug, mode = 'view', order = false, chosen, onPick, reveal = true,
}: {
  photos: PhotoProps[]; slug: string; mode?: RowsMode; order?: boolean; chosen?: ReadonlySet<string>
  onPick?: (id: string, range: boolean) => void; reveal?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [held, setHeld] = useState(false)
  const { photos, move } = usePhotoOrder(slug, given, held)
  const prefetch = usePrefetch()
  const me = mode === 'me'
  const pick = mode === 'pick'

  useIsoLayout(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])

  useEffect(() => (box.current ? loadAhead(box.current, null, '150% 0px') : undefined), [])

  const target = width ? rowTarget(width, pick) : 260
  const rows = width ? layout(photos, width, target, { closest: true }) : []

  // The photo shrinks and follows the pointer, a line shows where it goes, and the rows are laid out again once it lands.
  const lift = (target: Element, x0: number, y0: number): Lifted | null => {
    const el = box.current
    const tile = target.closest<HTMLElement>('.tile')
    if (!el || !tile || photos.length < 2) return null
    const tiles = Array.from(el.querySelectorAll<HTMLElement>('.tile'))
    const scroll0 = window.scrollY
    const places = tiles.map((t) => {
      const r = t.getBoundingClientRect()
      return { left: r.left, middle: r.left + r.width / 2, top: r.top + scroll0, bottom: r.bottom + scroll0 }
    })
    const from = tiles.indexOf(tile)
    const near = Math.min(110, window.innerHeight * 0.15)
    let to: { i: number; side: Side; line: string } | null = null
    tile.style.transformOrigin = `${x0 - places[from].left}px ${y0 + scroll0 - places[from].top}px`
    tile.classList.add('up')
    setHeld(true)

    const mark = (next: typeof to) => {
      if (next?.i === to?.i && next?.line === to?.line) return
      if (to) tiles[to.i].classList.remove(...to.line.split(' '))
      if (next) tiles[next.i].classList.add(...next.line.split(' '))
      to = next
    }
    return {
      move(x, y, ms) {
        const by = edgeScroll(y, 0, window.innerHeight, near, ms)
        if (by) window.scrollBy({ top: by, behavior: 'instant' as ScrollBehavior })
        tile.style.translate = `${x - x0}px ${y - y0 + window.scrollY - scroll0}px`
        const py = y + window.scrollY
        const away = (p: (typeof places)[number]) => Math.max(p.top - py, py - p.bottom, 0)
        const best = Math.min(...places.map(away))
        const inRow = places.map((_, i) => i).filter((i) => away(places[i]) === best)
        // a photo alone in its row: above or below it
        const alone = inRow.length === 1
        const i = inRow.find((n) => (alone ? (places[n].top + places[n].bottom) / 2 > py : places[n].middle > x))
        const side: Side = i === undefined ? 'after' : 'before'
        const next = { i: i ?? inRow[inRow.length - 1], side, line: alone ? `drop-${side} across` : `drop-${side}` }
        const stays = next.i === from || next.i === from + (next.side === 'before' ? 1 : -1)
        mark(stays ? null : next)
      },
      end(drop) {
        const goal = drop ? to : null
        mark(null)
        const was = new Map(tiles.map((t) => [t.dataset.id!, t.getBoundingClientRect()]))
        tile.classList.remove('up')
        tile.style.translate = tile.style.transformOrigin = ''
        flushSync(() => {
          if (goal) move(photos[from].id, photos[goal.i].id, goal.side)
          setHeld(false)
        })
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) settle(el, was, photos[from].id)
      },
    }
  }
  useLift(box, order && !pick, lift, true)

  let n = 0
  return (
    <div className="rows" ref={box} data-order={(order && !pick) || undefined}>
      {rows.map((r, ri) => (
        <div className="row" key={ri} data-reveal={reveal ? '' : undefined} style={{ height: r.height }}>
          {r.items.map((p) => {
            const i = n++
            const w = (r.height * p.width) / p.height
            const on = pick && !!chosen?.has(p.id)
            const label = `photo ${i + 1} of ${photos.length}`
            const frame = <Frame p={p} sizes={`${Math.ceil(w)}px`} eager={i < LEAD} priority={i < 4} style={{ width: '100%', height: '100%' }} />
            return (
              <div
                key={p.id}
                className={on ? 'tile chosen' : 'tile'}
                style={{ width: w, height: r.height }}
                data-id={p.id}
              >
                {pick ? (
                  <button type="button" className="tile-btn" aria-pressed={on} aria-label={label} onClick={(e) => onPick?.(p.id, e.shiftKey)}>
                    {frame}
                    <span className="tick" aria-hidden="true">
                      <svg viewBox="0 0 16 16" width="12" height="12"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </span>
                  </button>
                ) : (
                  <Link
                    href={p.href}
                    prefetch={false}
                    transitionTypes={['open', 'photo']}
                    draggable={false}
                    aria-label={label}
                    onPointerEnter={() => prefetch(p.href)}
                    onTouchStart={() => prefetch(p.href)}
                    onFocus={() => prefetch(p.href)}
                  >
                    {frame}
                  </Link>
                )}
                {me && i > 0 && (
                  <div className="tools">
                    <button type="button" onClick={() => move(p.id, photos[0].id, 'before')}>make cover</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {!width && (
        <div className="row" style={{ flexWrap: 'wrap', height: 'auto' }}>
          {photos.map((p) => (
            <div key={p.id} className="tile" style={{ width: (target * p.width) / p.height, height: target }} />
          ))}
        </div>
      )}
    </div>
  )
}
