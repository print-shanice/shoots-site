'use client'

import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import Frame from './Frame'
import { usePrefetch } from './usePrefetch'
import { stayHere } from './Curtain'
import { setHidden, setHiddenMany, setOrder } from '@/app/actions'
import type { PhotoProps } from '@/lib/access'

const GAP = 12
const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Justified layout: rows of equal height that fill the width. */
function layout(photos: PhotoProps[], width: number, target: number) {
  const rows: { items: PhotoProps[]; height: number }[] = []
  let row: PhotoProps[] = []
  let sum = 0
  for (const p of photos) {
    row.push(p)
    sum += p.width / p.height
    const h = (width - GAP * (row.length - 1)) / sum
    if (h <= target) {
      rows.push({ items: row, height: h })
      row = []
      sum = 0
    }
  }
  // cap the last row's height at the previous row's
  if (row.length) rows.push({ items: row, height: Math.min(rows.length ? rows[rows.length - 1].height : target, (width - GAP * (row.length - 1)) / sum) })
  return rows
}

/** Trip grid. Owner tools: drag to reorder, set cover, hide/show, and multi-select
 *  (shift-click for a range, cmd/ctrl-click to toggle) with a bulk action bar. */
export default function Rows({ photos: initial, owner = false, slug }: { photos: PhotoProps[]; owner?: boolean; slug: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [photos, setPhotos] = useState(initial)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const anchor = useRef<number | null>(null)
  const [, start] = useTransition()
  const prefetch = usePrefetch()

  useEffect(() => setPhotos(initial), [initial])

  useIsoLayout(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    ro.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])

  // esc clears the selection
  useEffect(() => {
    if (!picked.size) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPicked(new Set()) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picked.size])

  const target = width && width < 700 ? 180 : 260
  const rows = width ? layout(photos, width, target) : []

  const save = (next: PhotoProps[]) => {
    setPhotos(next)
    start(() => setOrder(slug, next.map((p) => p.id)))
  }
  const moveBefore = (id: string, before: string | null) => {
    if (id === before) return
    const moving = photos.find((p) => p.id === id)!
    const rest = photos.filter((p) => p.id !== id)
    const at = before ? rest.findIndex((p) => p.id === before) : rest.length
    save([...rest.slice(0, at), moving, ...rest.slice(at)])
  }
  const toggleHidden = (p: PhotoProps) => {
    setPhotos((ps) => ps.map((x) => (x.id === p.id ? { ...x, hidden: !x.hidden } : x)))
    start(() => setHidden(slug, p.id, !p.hidden))
  }

  const pick = (i: number, range: boolean) => {
    const next = new Set(picked)
    if (range && anchor.current !== null) {
      const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)]
      for (let k = a; k <= b; k++) next.add(photos[k].id)
    } else {
      const id = photos[i].id
      if (next.has(id)) next.delete(id)
      else next.add(id)
      anchor.current = i
    }
    setPicked(next)
  }
  const hideMany = (hidden: boolean) => {
    const ids = [...picked]
    setPhotos((ps) => ps.map((x) => (picked.has(x.id) ? { ...x, hidden } : x)))
    setPicked(new Set())
    start(() => setHiddenMany(slug, ids, hidden))
  }

  const selecting = owner && picked.size > 0
  let n = 0
  return (
    <>
      <div
        className={`rows${selecting ? ' selecting' : ''}`}
        ref={box}
        onDragOver={owner ? (e) => e.preventDefault() : undefined}
        onDrop={owner ? (e) => { if (drag && e.target === box.current) moveBefore(drag, null); setDrag(null); setOver(null) } : undefined}
      >
        {rows.map((r, ri) => (
          <div className="row" key={ri} data-reveal style={{ height: r.height }}>
            {r.items.map((p) => {
              const i = n++
              const w = (r.height * p.width) / p.height
              const isPicked = picked.has(p.id)
              const cls = ['tile', p.hidden && 'hidden', isPicked && 'picked', drag === p.id && 'dragging', over === p.id && drag !== p.id && 'drop-before']
                .filter(Boolean).join(' ')
              return (
                <div
                  key={p.id}
                  className={cls}
                  style={{ width: w, height: r.height }}
                  draggable={owner && !selecting}
                  onDragStart={owner ? (e) => { setDrag(p.id); e.dataTransfer.effectAllowed = 'move' } : undefined}
                  onDragOver={owner ? (e) => { e.preventDefault(); setOver(p.id) } : undefined}
                  onDrop={owner ? (e) => { e.preventDefault(); e.stopPropagation(); if (drag) moveBefore(drag, p.id); setDrag(null); setOver(null) } : undefined}
                  onDragEnd={owner ? () => { setDrag(null); setOver(null) } : undefined}
                >
                  <Link
                    href={p.href}
                    prefetch={false}
                    transitionTypes={['open']}
                    draggable={false}
                    aria-label={`photo ${i + 1} of ${photos.length}`}
                    onPointerEnter={() => prefetch(p.href)}
                    onTouchStart={() => prefetch(p.href)}
                    onFocus={() => prefetch(p.href)}
                    onClick={owner ? (e) => {
                      if (selecting || e.shiftKey || e.metaKey || e.ctrlKey) {
                        e.preventDefault()
                        e.stopPropagation()
                        stayHere(e)
                        pick(i, e.shiftKey)
                      }
                    } : undefined}
                  >
                    <Frame p={p} sizes={`${Math.ceil(w)}px`} eager priority={i < 4} style={{ width: '100%', height: '100%' }} />
                  </Link>
                  {owner && p.hidden && <span className="tag">hidden</span>}
                  {owner && (
                    <button
                      type="button"
                      className="pick"
                      aria-pressed={isPicked}
                      aria-label={isPicked ? 'unselect' : 'select'}
                      onClick={(e) => pick(i, e.shiftKey)}
                    >
                      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>
                  )}
                  {owner && !selecting && (
                    <div className="tools">
                      {i > 0 && <button type="button" onClick={() => moveBefore(p.id, photos[0].id)}>make cover</button>}
                      <button type="button" onClick={() => toggleHidden(p)}>{p.hidden ? 'show' : 'hide'}</button>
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
      {selecting && (
        <div className="select-bar" role="toolbar" aria-label="selected photos">
          <span>{picked.size} selected</span>
          <button type="button" className="text-btn" onClick={() => hideMany(true)}>hide</button>
          <button type="button" className="text-btn" onClick={() => hideMany(false)}>show</button>
          <button type="button" className="text-btn" onClick={() => setPicked(new Set(photos.map((p) => p.id)))}>select all</button>
          <button type="button" className="text-btn" onClick={() => setPicked(new Set())}>clear</button>
        </div>
      )}
    </>
  )
}
