'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import type { CoverProps } from '@/lib/access'
import { READY_EVENT } from './Curtain'

const DRIFT = 0.6 // the held name rises at this fraction of the scroll while the page's edge passes through it
const GLIDE_MS = 1300
const GESTURE_GAP = 140 // ms between wheel events that still belong to one gesture
const NEAR = 48 // px off a resting point that settles back to it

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
    let target = 0
    // a new step in the other direction turns a glide around
    // The page's own scrolling is off while a glide runs, so momentum the browser won't let us cancel (a
    // trackpad flick or a swipe that began as a normal scroll) can't pull against it; scrollTo still works.
    const lock = (on: boolean) => { root.style.overflow = on ? 'hidden' : '' }
    const glideTo = (y: number, turn = false) => {
      if (gliding && !(turn && y !== target)) return
      cancelAnimationFrame(raf)
      gliding = false
      const from = window.scrollY
      const dist = y - from
      if (!dist) return lock(false)
      if (still || Math.abs(dist) < 2) {
        lock(false)
        return window.scrollTo(0, y)
      }
      gliding = true
      target = y
      lock(true)
      const t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / GLIDE_MS)
        window.scrollTo(0, from + dist * glideCurve(t))
        if (t < 1) raf = requestAnimationFrame(step)
        else {
          gliding = false
          lock(false)
        }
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

    // One wheel gesture, trackpad momentum included, moves at most one step. A gesture is sideways (a strip's)
    // or vertical only once its deltas say so clearly; until then vertical deltas over the cover are held back.
    // Browsers only let the first event of a gesture cancel the rest, so it is held rather than let through.
    type Gesture = { last: number; abs: number; peak: number; sx: number; sy: number; axis: 'x' | 'y' | null; done: boolean }
    const fresh = (): Gesture => ({ last: 0, abs: 0, peak: 0, sx: 0, sy: 0, axis: null, done: false })
    let g = fresh()
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1
      const dx = e.deltaX * k
      const dy = e.deltaY * k
      const abs = Math.abs(dy)
      const now = performance.now()
      // a new gesture: after a pause, a turn, or deltas growing again once they had died down (momentum only shrinks)
      const turned = abs > 2 && Math.sign(dy) !== Math.sign(g.sy) && Math.abs(g.sy) > 2
      const again = g.abs < g.peak * 0.6 && abs > g.abs * 1.5 + 2
      if (now - g.last > GESTURE_GAP || turned || again) g = fresh()
      g.last = now
      g.abs = abs
      g.peak = Math.max(g.peak, abs)
      g.sx += dx
      g.sy += dy
      if (!g.axis) {
        if (Math.abs(g.sx) > Math.abs(g.sy)) g.axis = 'x'
        else if (Math.abs(g.sy) >= 8 && Math.abs(g.sy) >= 2 * Math.abs(g.sx)) g.axis = 'y'
      }
      if (g.axis === 'x') return
      if (busy()) return e.preventDefault()
      const y = window.scrollY
      const end = land()
      const down = g.sy > 0
      if (gliding) {
        e.preventDefault()
        if (g.axis === 'y' && !g.done) {
          g.done = true
          glideTo(down ? end : 0, true)
        }
        return
      }
      if (g.done) {
        if (y <= end + 1) e.preventDefault()
        return
      }
      if (y > end + 1) {
        // coming up through the trips and past their top: carry on to the photo
        if (dy < 0 && y + dy < end) {
          if (e.cancelable) e.preventDefault()
          g.done = true
          glideTo(0)
        }
        return
      }
      const to = towards(down)
      if (to === null) return
      e.preventDefault()
      if (g.axis !== 'y') return
      g.done = true
      glideTo(to)
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.closest?.('input, textarea, select, button, [contenteditable]')) return
      const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
      const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
      if (!down && !up) return
      if (busy()) return e.preventDefault()
      if (gliding) {
        e.preventDefault()
        return glideTo(down ? land() : 0, true)
      }
      const to = towards(down)
      if (to === null) return
      e.preventDefault()
      glideTo(to)
    }

    // A swipe is decided once it has moved 10 px: clearly vertical ones over the cover are taken over, anything
    // else (a strip, a diagonal start) is left to the browser. A swipe that is already scrolling natively can't
    // be cancelled; the settle below finishes it once its momentum has run out.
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
        if (Math.abs(dx) + Math.abs(touch.dy) < 10) return
        touch.decided = true
        const vertical = Math.abs(touch.dy) > 1.5 * Math.abs(dx)
        touch.owned = vertical && e.cancelable && !busy() && (gliding || towards(touch.dy > 0) !== null)
      }
      if (touch.owned && e.cancelable) e.preventDefault()
    }
    const onTouchEnd = () => {
      if (touch?.owned && Math.abs(touch.dy) > 10) {
        if (gliding) glideTo(touch.dy > 0 ? land() : 0, true)
        else {
          const to = towards(touch.dy > 0)
          if (to !== null) glideTo(to)
        }
      } else if (touch && !gliding && Math.abs(touch.dy) > 10) {
        // a swipe the browser scrolled that was let go over the photo: glide on the way it was going
        const y = window.scrollY
        const end = land()
        if (y > 0 && y < end - 1) glideTo(touch.dy > 0 ? end : 0)
      }
      touch = null
    }

    // anything else that stops between the two (the scrollbar, a fling, a resize) settles: back to the nearer end
    // when it has barely moved off it, otherwise on the way it was going
    let settle = 0
    let lastY = window.scrollY
    let goingUp = false
    const onScroll = () => {
      frame()
      const y = window.scrollY
      // momentum from the trips (a fling, page up) running up past their top: glide on to the photo
      if (!gliding && !touch && !busy() && y < lastY && lastY >= land() - 1 && y < land() - 1) glideTo(0)
      if (y !== lastY) goingUp = y < lastY
      lastY = y
      clearTimeout(settle)
      settle = window.setTimeout(() => {
        const y = window.scrollY
        const end = land()
        if (gliding || touch || busy() || y <= 0 || y >= end) return
        glideTo(end - y < NEAR ? end : y < NEAR ? 0 : goingUp ? 0 : end)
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
      lock(false)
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
