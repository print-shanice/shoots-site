'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import type { CoverProps } from '@/lib/access'
import { READY_EVENT } from './Curtain'

const DRIFT = 0.6 // the held name rises at this fraction of the scroll while the page's edge passes through it
const GLIDE_MS = 1300
const GESTURE_GAP = 140 // ms between wheel events that still belong to one gesture

/** cubic-bezier(x1, y1, x2, y2) as a function of progress, solved with Newton's method. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t
  const sy = (t: number) => ((ay * t + by) * t + cy) * t
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    let t = x
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x
      const d = dx(t)
      if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break
      t -= e / d
    }
    return sy(Math.min(1, Math.max(0, t)))
  }
}
const glideCurve = bezier(0.76, 0, 0.24, 1) // --glide

function Letters({ word }: { word: string }) {
  return word.split('').map((c, i) => (
    <span key={i} style={{ ['--i' as string]: i }}>{c}</span>
  ))
}

/** Full-screen opening photo on the front page. The page (.cover-sheet) slides up over it; the name, held
 *  on the photo, turns from white to ink as the page's edge passes through it and becomes the masthead.
 *  The photo and the top of the trips are the only resting points: one scroll, swipe or key glides between them. */
export default function Cover({ src, srcSet, width, height, href, text, focus, phoneFocus }: CoverProps & { focus: string; phoneFocus: string }) {
  const coverRef = useRef<HTMLElement>(null)
  const heldRef = useRef<HTMLDivElement>(null)
  const lightRef = useRef<HTMLParagraphElement>(null)
  const darkRef = useRef<HTMLParagraphElement>(null)
  const placeRef = useRef<HTMLAnchorElement>(null)
  const inRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const cover = coverRef.current
    const held = heldRef.current
    const light = lightRef.current
    const dark = darkRef.current
    const place = placeRef.current
    const letters = inRef.current
    const sheet = document.querySelector<HTMLElement>('.cover-sheet')
    const mast = sheet?.querySelector<HTMLElement>('.mast')
    const name = mast?.querySelector<HTMLElement>('h1')
    if (!cover || !held || !light || !dark || !place || !letters || !sheet || !mast || !name) return
    const root = document.documentElement
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const drift = still ? 0 : DRIFT
    const land = () => Math.round(sheet.getBoundingClientRect().top + window.scrollY)
    const busy = () => ['curtained', 'leaving', 'showing'].some((c) => root.classList.contains(c))

    let base = 0
    let tall = 0
    const frame = () => {
      const edgeTop = sheet.getBoundingClientRect().top
      const d = Math.max(0, base + tall - edgeTop)
      cover.style.setProperty('--covered', Math.min(1, window.scrollY / Math.max(1, land())).toFixed(3))
      place.style.opacity = String(Math.max(0, 1 - d / (tall * 0.4)))
      const top = base - d * drift
      // the masthead has reached the held name: hand over, so the name scrolls with the page from here
      const here = name.getBoundingClientRect().top <= top + 0.5
      held.classList.toggle('gone', here)
      mast.classList.toggle('landed', here)
      if (here) return
      held.style.transform = `translateY(${-d * drift}px)`
      const edge = edgeTop - top
      const w = held.offsetWidth + 400
      light.style.clipPath = `polygon(-200px -400px, ${w}px -400px, ${w}px ${edge}px, -200px ${edge}px)`
      dark.style.clipPath = `polygon(-200px ${edge}px, ${w}px ${edge}px, ${w}px 4000px, -200px 4000px)`
    }
    const measure = () => {
      held.style.transform = ''
      const r = held.getBoundingClientRect()
      base = r.top
      tall = r.height
      frame()
    }

    let gliding = false
    let raf = 0
    const glideTo = (y: number) => {
      const from = window.scrollY
      const dist = y - from
      if (gliding || !dist) return
      if (still || Math.abs(dist) < 2) return window.scrollTo(0, y)
      gliding = true
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / GLIDE_MS)
        window.scrollTo(0, from + dist * glideCurve(t))
        if (t < 1) raf = requestAnimationFrame(step)
        else gliding = false
      }
      raf = requestAnimationFrame(step)
    }
    // where one step from here goes, or null where the page scrolls as usual
    const towards = (down: boolean) => {
      const y = window.scrollY
      const end = land()
      if (down && y < end - 1) return end
      if (!down && y > 0 && y <= end + 1) return 0
      return null
    }

    // one wheel gesture (trackpad momentum included) moves at most one step
    let gesture = 0
    let lastWheel = 0
    let spent = -1
    const onWheel = (e: WheelEvent) => {
      const now = performance.now()
      if (now - lastWheel > GESTURE_GAP) gesture++
      lastWheel = now
      if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      if (gliding || busy()) return e.preventDefault()
      const y = window.scrollY
      const end = land()
      const down = e.deltaY > 0
      if (spent === gesture && y <= end + 1) return e.preventDefault()
      // coming up through the trips: stop at their top first
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      if (!down && y > end + 1 && y + dy < end) {
        e.preventDefault()
        window.scrollTo(0, end)
        spent = gesture
        return
      }
      const to = towards(down)
      if (to === null) return
      e.preventDefault()
      spent = gesture
      glideTo(to)
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.closest?.('input, textarea, select, button, [contenteditable]')) return
      const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
      const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
      if (!down && !up) return
      if (gliding || busy()) return e.preventDefault()
      const to = towards(down)
      if (to === null) return
      e.preventDefault()
      glideTo(to)
    }

    // a swipe is taken over only if its first move can still be cancelled; otherwise it scrolls natively
    // and the settle below finishes it once its momentum has run out
    let touch: { x: number; y: number; dy: number; decided: boolean; owned: boolean } | null = null
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0]
      touch = e.touches.length > 1 || (e.target as Element | null)?.closest?.('.grip, .scrub')
        ? null
        : { x: t.clientX, y: t.clientY, dy: 0, decided: false, owned: false }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!touch) return
      const t = e.touches[0]
      const dx = touch.x - t.clientX
      touch.dy = touch.y - t.clientY
      if (!touch.decided) {
        if (Math.abs(dx) + Math.abs(touch.dy) < 3) return
        touch.decided = true
        // sideways belongs to a strip
        touch.owned = Math.abs(touch.dy) > Math.abs(dx) && e.cancelable && !busy() && (gliding || towards(touch.dy > 0) !== null)
      }
      if (touch.owned && e.cancelable) e.preventDefault()
    }
    const onTouchEnd = () => {
      if (touch?.owned && Math.abs(touch.dy) > 8) {
        const to = towards(touch.dy > 0)
        if (to !== null) glideTo(to)
      }
      touch = null
    }

    // anything else that stops between the two (the scrollbar, a fling, a resize) carries on the way it was going
    let settle = 0
    let lastY = window.scrollY
    let goingUp = false
    const onScroll = () => {
      frame()
      if (window.scrollY !== lastY) goingUp = window.scrollY < lastY
      lastY = window.scrollY
      clearTimeout(settle)
      settle = window.setTimeout(() => {
        const y = window.scrollY
        const end = land()
        if (gliding || touch || busy() || y <= 0 || y >= end) return
        // a pixel or two off (a restored position, rounding) closes up; further carries on the way it was going
        glideTo(end - y < 2 ? end : goingUp ? 0 : end)
      }, 160)
    }

    // the page arrives as one sheet: what lands on screen with it is already there, so only what lies further down rises in
    const below = land() + window.innerHeight
    const first = Array.from(sheet.querySelectorAll('[data-reveal]:not(.in)')).filter((el) => el.getBoundingClientRect().top + window.scrollY < below)
    if (first.length) {
      root.classList.add('instant')
      first.forEach((el) => el.classList.add('in'))
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('instant')))
    }

    // the name rises letter by letter and the place fades in once the loader lifts
    // (near the bottom edge, where the reveal observer doesn't look)
    const enter = () => {
      letters.classList.add('in')
      place.classList.add('in')
    }
    if (root.classList.contains('curtained')) window.addEventListener(READY_EVENT, enter, { once: true })
    else enter()

    measure()
    document.fonts?.ready.then(measure)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measure)
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener(READY_EVENT, enter)
      cancelAnimationFrame(raf)
      clearTimeout(settle)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measure)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])

  return (
    <>
      <section className="cover" ref={coverRef} style={{ ['--focus' as string]: focus, ['--phone-focus' as string]: phoneFocus }}>
        <span className="frame">
          <img src={src} srcSet={srcSet} sizes="100vw" width={width} height={height} alt="" fetchPriority="high" decoding="async" draggable={false} suppressHydrationWarning />
        </span>
        <Link className="cover-place" href={href} prefetch ref={placeRef}>
          <span>{text}</span>
        </Link>
      </section>
      <div className="held" ref={heldRef} aria-hidden="true">
        <div className="held-in" ref={inRef}>
          <p className="held-name light" ref={lightRef}><Letters word="shoots" /></p>
          <p className="held-name dark" ref={darkRef}><Letters word="shoots" /></p>
        </div>
      </div>
    </>
  )
}
