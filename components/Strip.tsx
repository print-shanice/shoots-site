'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import Frame from './Frame'
import { usePrefetch } from './usePrefetch'
import { stayHere } from './Curtain'
import type { PhotoProps } from '@/lib/access'

/** Horizontal photo strip: mouse drag with momentum, a scrub bar, touch/trackpad scrolling and arrow keys. */
export default function Strip({ photos, name, first, id }: { photos: PhotoProps[]; name: string; first: boolean; id: string }) {
  const row = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  // scroll progress (0-1) and whether the row overflows
  const [bar, setBar] = useState({ at: 0, fits: true })
  const [dragging, setDragging] = useState(false)
  const prefetch = usePrefetch()
  const glide = useRef(0)
  const moved = useRef(false)

  const measure = useCallback(() => {
    const el = row.current
    if (!el || !el.scrollWidth) return
    const room = el.scrollWidth - el.clientWidth
    setBar({ at: room > 1 ? Math.min(1, Math.max(0, el.scrollLeft / room)) : 0, fits: room <= 1 })
  }, [])

  useEffect(() => {
    const el = row.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', measure)
      cancelAnimationFrame(glide.current)
    }
  }, [measure])

  // mouse drag with momentum
  const onPointerDown = (e: React.PointerEvent) => {
    const el = row.current
    if (!el || e.pointerType !== 'mouse' || e.button !== 0) return
    cancelAnimationFrame(glide.current)
    const startX = e.clientX
    const startLeft = el.scrollLeft
    let lastX = e.clientX
    let lastT = performance.now()
    let v = 0
    moved.current = false
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      if (!moved.current && Math.abs(dx) < 5) return
      if (!moved.current) {
        moved.current = true
        setDragging(true)
        el.style.scrollSnapType = 'none'
      }
      el.scrollLeft = startLeft - dx
      const now = performance.now()
      v = (ev.clientX - lastX) / Math.max(1, now - lastT)
      lastX = ev.clientX
      lastT = now
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragging(false)
      if (!moved.current) return
      let speed = -v * 16
      const step = () => {
        speed *= 0.94
        el.scrollLeft += speed
        if (Math.abs(speed) > 0.4) glide.current = requestAnimationFrame(step)
        else el.style.scrollSnapType = ''
      }
      glide.current = requestAnimationFrame(step)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // suppress the click that ends a drag
  const onClickCapture = (e: React.MouseEvent) => {
    if (moved.current) {
      e.preventDefault()
      e.stopPropagation()
      stayHere(e)
      moved.current = false
    }
  }

  // scrub bar: click to jump or drag the thumb (fixed length; --at sets its position)
  const onTrackDown = (e: React.PointerEvent) => {
    const el = row.current
    const t = track.current
    const th = thumb.current
    if (!el || !t || !th) return
    e.preventDefault()
    cancelAnimationFrame(glide.current)
    t.setPointerCapture(e.pointerId)
    const rect = t.getBoundingClientRect()
    const size = th.offsetWidth
    const travel = Math.max(1, rect.width - size)
    const room = el.scrollWidth - el.clientWidth
    const thumbLeft = th.offsetLeft
    const x0 = e.clientX - rect.left
    const grabbed = x0 >= thumbLeft && x0 <= thumbLeft + size
    const offset = grabbed ? x0 - thumbLeft : size / 2
    el.style.scrollSnapType = 'none'
    const go = (x: number, smooth: boolean) => {
      const at = Math.min(1, Math.max(0, (x - rect.left - offset) / travel))
      el.scrollTo({ left: at * room, behavior: smooth ? 'smooth' : 'auto' })
    }
    if (!grabbed) go(e.clientX, true)
    setDragging(true)
    const move = (ev: PointerEvent) => go(ev.clientX, false)
    const up = () => {
      t.removeEventListener('pointermove', move)
      t.removeEventListener('pointerup', up)
      t.removeEventListener('pointercancel', up)
      setDragging(false)
      el.style.scrollSnapType = ''
    }
    t.addEventListener('pointermove', move)
    t.addEventListener('pointerup', up)
    t.addEventListener('pointercancel', up)
  }

  return (
    <div className="strip-wrap" data-reveal>
      <div
        className={`strip${dragging ? ' dragging' : ''}`}
        ref={row}
        data-strip={id}
        tabIndex={0}
        aria-label={`${name}: drag, swipe or use the arrow keys to see more`}
        onPointerDown={onPointerDown}
        onClickCapture={onClickCapture}
      >
        {photos.map((p, i) => {
          const ar = p.width / p.height
          return (
            <Link
              key={p.id}
              href={p.href}
              prefetch={false}
              draggable={false}
              transitionTypes={['open', 'photo']}
              aria-label={`${name}, photo ${i + 1} of ${photos.length}`}
              style={{ ['--i' as string]: Math.min(i, 8) }}
              onPointerEnter={() => prefetch(p.href)}
              onTouchStart={() => prefetch(p.href)}
              onFocus={() => prefetch(p.href)}
            >
              {/* explicit width: iOS Safari sized links from aspect-ratio against a different viewport height */}
              <Frame
                p={p}
                sizes={`(max-width: 700px) ${Math.round(260 * ar)}px, ${Math.round(320 * ar)}px`}
                eager
                priority={first && i < 3}
                style={{ height: 'var(--strip-h)', width: `calc(var(--strip-h) * ${p.width} / ${p.height})` }}
              />
            </Link>
          )
        })}
      </div>
      {!bar.fits && (
        <div className="scrub" ref={track} onPointerDown={onTrackDown} aria-hidden="true">
          <span className="scrub-thumb" ref={thumb} style={{ ['--at' as string]: bar.at }} />
        </div>
      )}
    </div>
  )
}
