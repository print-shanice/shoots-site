'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Frame from './Frame'
import { loadAhead } from './ahead'
import { edgeScroll, useLift, type Lifted } from './useLift'
import { usePhotoOrder } from './usePhotoOrder'
import { usePrefetch } from './usePrefetch'
import { stayHere } from './Curtain'
import type { PhotoProps } from '@/lib/access'

const LAND_MS = 280 // in step with .strip[data-lift]
const LEAD = 4 // photos loaded at once in each of the first two strips; the rest load as they come near

/** Horizontal photo strip: mouse drag with momentum, a scrub bar, touch/trackpad scrolling and arrow keys.
 *  `rank`: its place among the strips on the page, 0 for the top one.
 *  With `order` (owner), a photo that is held first can be dragged to another place. */
export default function Strip({ photos: given, name, rank, id, order = false }: { photos: PhotoProps[]; name: string; rank: number; id: string; order?: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  // whether the row overflows; the thumb's place is set on it directly, so scrolling doesn't re-render the strip
  const [fits, setFits] = useState(true)
  const at = useRef(0)
  const [dragging, setDragging] = useState(false)
  const prefetch = usePrefetch()
  const glide = useRef(0)
  const moved = useRef(false)
  const [held, setHeld] = useState(false)
  const { photos, move } = usePhotoOrder(id, given, held)

  const measure = useCallback(() => {
    const el = row.current
    if (!el || !el.scrollWidth) return
    const room = el.scrollWidth - el.clientWidth
    at.current = room > 1 ? Math.min(1, Math.max(0, el.scrollLeft / room)) : 0
    thumb.current?.style.setProperty('--at', at.current.toFixed(4))
    setFits(room <= 1)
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

  // within a screen of the strip, load the photos up to a strip's width past what it shows
  useEffect(() => {
    const el = row.current
    if (!el) return
    let off: (() => void) | undefined
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      near.disconnect()
      off = loadAhead(el, el, '0px 100%')
    }, { rootMargin: '100% 0px' })
    near.observe(el)
    return () => {
      near.disconnect()
      off?.()
    }
  }, [])

  // Only transforms change until the photo lands, and on the frames: Safari moves a strip whose links move.
  const lift = (target: Element, x0: number): Lifted | null => {
    const el = row.current
    const link = target.closest<HTMLElement>('a')
    if (!el || !link || held || photos.length < 2) return null
    const links = Array.from(el.children) as HTMLElement[]
    const frames = links.map((l) => l.firstElementChild as HTMLElement)
    const left = links.map((l) => l.offsetLeft)
    const wide = links.map((l) => l.offsetWidth)
    const from = links.indexOf(link)
    const last = links.length - 1
    const shift = wide[from] + left[1] - left[0] - wide[0]
    const scroll0 = el.scrollLeft
    const room = el.scrollWidth - el.clientWidth
    const box = el.getBoundingClientRect()
    const near = Math.min(110, box.width * 0.2)
    const right = Math.min(box.right, window.innerWidth)
    let to = from
    cancelAnimationFrame(glide.current)
    el.style.scrollSnapType = 'none'
    el.dataset.lift = 'up'
    frames[from].classList.add('up')
    setHeld(true)

    return {
      move(x, _, ms) {
        const by = edgeScroll(x, box.left, right, near, ms)
        if (by) el.scrollLeft = Math.max(0, Math.min(room, el.scrollLeft + by))
        const off = Math.max(left[0] - left[from], Math.min(left[last] + wide[last] - wide[from] - left[from], x - x0 + el.scrollLeft - scroll0))
        frames[from].style.transform = `translateX(${off}px)`
        // a neighbour makes way once the photo's edge passes its middle
        const at = left[from] + off
        const next = links.filter((_, i) => (i < from ? at : at + wide[from]) > left[i] + wide[i] / 2 && i !== from).length
        if (next === to) return
        to = next
        frames.forEach((f, i) => {
          if (i !== from) f.style.transform = i > from && i <= to ? `translateX(${-shift}px)` : i < from && i >= to ? `translateX(${shift}px)` : ''
        })
      },
      end(drop) {
        if (!drop) {
          to = from
          frames.forEach((f, i) => { if (i !== from) f.style.transform = '' })
        }
        el.dataset.lift = 'landing'
        frames[from].style.transform = `translateX(${(to > from ? left[to] + wide[to] - wide[from] : left[to]) - left[from]}px)`
        setTimeout(() => {
          const at = el.scrollLeft
          el.dataset.lift = 'still'
          flushSync(() => {
            if (to !== from) move(photos[from].id, photos[to].id, to > from ? 'after' : 'before')
            setHeld(false)
          })
          frames[from].classList.remove('up')
          frames.forEach((f) => { f.style.transform = '' })
          el.scrollLeft = at
          el.getBoundingClientRect()
          delete el.dataset.lift
          el.style.scrollSnapType = ''
        }, LAND_MS)
      },
    }
  }
  const lifted = useLift(row, order, lift)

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
    const drag = (ev: PointerEvent) => {
      if (lifted.current) return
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
      window.removeEventListener('pointermove', drag)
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
    window.addEventListener('pointermove', drag)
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
        data-order={order || undefined}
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
                eager={rank < 2 && i < LEAD}
                priority={rank === 0 && i < 3}
                style={{ height: 'var(--strip-h)', width: `calc(var(--strip-h) * ${p.width} / ${p.height})` }}
              />
            </Link>
          )
        })}
      </div>
      {!fits && (
        <div className="scrub" ref={track} onPointerDown={onTrackDown} aria-hidden="true">
          <span className="scrub-thumb" ref={thumb} style={{ ['--at' as string]: at.current }} />
        </div>
      )}
    </div>
  )
}
