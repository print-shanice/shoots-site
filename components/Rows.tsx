'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import Frame from './Frame'
import { usePrefetch } from './usePrefetch'
import { setOrder } from '@/app/actions'
import type { PhotoProps } from '@/lib/access'
import { layout } from '@/lib/layout'

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** view: visitors and previews. me: the owner's trip, with drag to reorder and make cover.
 *  pick: clicks add or remove photos (onPick) instead of opening them. */
export type RowsMode = 'view' | 'me' | 'pick'

export default function Rows({
  photos: initial, slug, mode = 'view', chosen, onPick, reveal = true,
}: {
  photos: PhotoProps[]; slug: string; mode?: RowsMode; chosen?: ReadonlySet<string>
  onPick?: (id: string, range: boolean) => void; reveal?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [photos, setPhotos] = useState(initial)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [, start] = useTransition()
  const prefetch = usePrefetch()
  const me = mode === 'me'
  const pick = mode === 'pick'

  useEffect(() => setPhotos(initial), [initial])

  useIsoLayout(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])

  // narrow screens: break rows nearest a width-based target, so a landscape photo spans the width;
  // while picking, two landscapes share a row
  const narrow = width > 0 && width < 700
  const target = !narrow ? 260 : pick ? Math.round(width * 0.3) : Math.min(260, Math.round(width * 0.6))
  const rows = width ? layout(photos, width, target, { closest: narrow }) : []

  const moveBefore = (id: string, before: string | null) => {
    if (id === before) return
    const moving = photos.find((p) => p.id === id)!
    const rest = photos.filter((p) => p.id !== id)
    const at = before ? rest.findIndex((p) => p.id === before) : rest.length
    const next = [...rest.slice(0, at), moving, ...rest.slice(at)]
    setPhotos(next)
    start(() => setOrder(slug, next.map((p) => p.id)))
  }

  let n = 0
  return (
    <div
      className="rows"
      ref={box}
      onDragOver={me ? (e) => e.preventDefault() : undefined}
      onDrop={me ? (e) => { if (drag && e.target === box.current) moveBefore(drag, null); setDrag(null); setOver(null) } : undefined}
    >
      {rows.map((r, ri) => (
        <div className="row" key={ri} data-reveal={reveal ? '' : undefined} style={{ height: r.height }}>
          {r.items.map((p) => {
            const i = n++
            const w = (r.height * p.width) / p.height
            const on = pick && !!chosen?.has(p.id)
            const cls = ['tile', on && 'chosen', drag === p.id && 'dragging', over === p.id && drag !== p.id && 'drop-before'].filter(Boolean).join(' ')
            const label = `photo ${i + 1} of ${photos.length}`
            const frame = <Frame p={p} sizes={`${Math.ceil(w)}px`} eager priority={i < 4} style={{ width: '100%', height: '100%' }} />
            return (
              <div
                key={p.id}
                className={cls}
                style={{ width: w, height: r.height }}
                draggable={me}
                onDragStart={me ? (e) => { setDrag(p.id); e.dataTransfer.effectAllowed = 'move' } : undefined}
                onDragOver={me ? (e) => { e.preventDefault(); setOver(p.id) } : undefined}
                onDrop={me ? (e) => { e.preventDefault(); e.stopPropagation(); if (drag) moveBefore(drag, p.id); setDrag(null); setOver(null) } : undefined}
                onDragEnd={me ? () => { setDrag(null); setOver(null) } : undefined}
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
                    <button type="button" onClick={() => moveBefore(p.id, photos[0].id)}>make cover</button>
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
