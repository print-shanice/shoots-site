'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import type { CoverProps } from '@/lib/access'
import { READY_EVENT } from './Curtain'

// phones, upright or on their side, open on the trips instead. keep in step with globals.css
const COVER_MEDIA = '(min-width: 701px) and (min-height: 501px), (min-width: 701px) and (hover: hover) and (pointer: fine)'
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='
const DRIFT = 0.6 // the held name rises at this fraction of the scroll while the page's edge passes through it
const GLIDE_MS = 1300
const AUTO_MS = 1000 // first visit: how long the photo is shown before the page moves on by itself
const AUTO_GLIDE_MS = 1400
const SETTLE_MS = 110 // ms without scrolling, and no finger down, before a scroll counts as stopped
const FINISH_MS = [450, 750] // a stopped scroll finishing its way, by distance
const NEAR = 48 // px a finger can move the page off a resting point and have it go back
const BACK = 1 / 3 // scrolling up from the trips returns to the photo only once this much of it shows

let seen = false // the cover has been shown in this document; later arrivals open on the trips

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
const easeCurve = bezier(0.2, 0.7, 0.2, 1) // --ease

function Letters({ word }: { word: string }) {
  return word.split('').map((c, i) => (
    <span key={i} style={{ ['--i' as string]: i }}>{c}</span>
  ))
}

/** Full-screen opening photo on the front page. The page (.cover-sheet) slides up over it; the name, held
 *  on the photo, turns from white to ink as the page's edge passes through it and becomes the masthead.
 *  On the first visit the page moves on by itself after AUTO_MS; later arrivals open on the trips.
 *  The photo and the top of the trips are the only resting points: a scroll that stops between them glides on.
 *  On phones it is hidden, does nothing and loads no photo. */
export default function Cover({ srcSet, width, height, href, text, focus }: CoverProps & { focus: string }) {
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
    let arrival = true // false once the page has arrived; later runs follow a resize across the phone width
    const run = () => {
      const arrived = arrival
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      const drift = still ? 0 : DRIFT
      const land = () => Math.round(sheet.getBoundingClientRect().top + window.scrollY)
      const busy = () => ['curtained', 'leaving', 'showing'].some((c) => root.classList.contains(c))

      let base = 0
      let tall = 0
      let wide = 0
      // reads first, then writes, so a scroll frame lays out once
      const frame = () => {
        const edgeTop = sheet.getBoundingClientRect().top
        const nameTop = name.getBoundingClientRect().top
        const d = Math.max(0, base + tall - edgeTop)
        const covered = Math.min(1, window.scrollY / Math.max(1, edgeTop + window.scrollY))
        const top = base - d * drift
        // the masthead has reached the held name: hand over, so the name scrolls with the page from here
        const here = nameTop <= top + 0.5
        cover.style.setProperty('--covered', covered.toFixed(3))
        place.style.opacity = String(Math.max(0, 1 - d / (tall * 0.4)))
        held.classList.toggle('gone', here)
        mast.classList.toggle('landed', here)
        if (here) return
        held.style.transform = `translateY(${-d * drift}px)`
        const edge = edgeTop - top
        const w = wide + 400
        light.style.clipPath = `polygon(-200px -400px, ${w}px -400px, ${w}px ${edge}px, -200px ${edge}px)`
        dark.style.clipPath = `polygon(-200px ${edge}px, ${w}px ${edge}px, ${w}px 4000px, -200px 4000px)`
      }
      const measure = () => {
        held.style.transform = ''
        const r = held.getBoundingClientRect()
        base = r.top
        tall = r.height
        wide = r.width
        frame()
      }

      // Scrolling is the browser's own: wheel, trackpad, swipe and their momentum are never held back.
      // Only once a scroll has come to rest partway over the photo does the page glide on to a resting point,
      // and any new input takes over from that glide at once.
      let raf = 0
      let gliding = false
      const stop = () => {
        cancelAnimationFrame(raf)
        gliding = false
      }
      const glideTo = (y: number, ms?: number, curve = glideCurve) => {
        stop()
        const from = window.scrollY
        const dist = y - from
        if (Math.abs(dist) < 1) return
        if (still) return window.scrollTo(0, y)
        gliding = true
        const span = ms ?? 450 + (GLIDE_MS - 450) * Math.min(1, Math.abs(dist) / Math.max(1, land()))
        const t0 = performance.now()
        const step = (now: number) => {
          const t = Math.min(1, (now - t0) / span)
          window.scrollTo(0, from + dist * curve(t))
          if (t < 1) raf = requestAnimationFrame(step)
          else gliding = false
        }
        raf = requestAnimationFrame(step)
      }

      let fingers = 0
      let touched = false // the last scroll came from a finger: one barely moved off a resting point goes back
      let lastY = window.scrollY
      let goingUp = false
      let settle = 0
      // finishes from where the scroll stopped, easing out; going up, a little of the photo isn't enough to go back to it
      const rest = () => {
        if (gliding || fingers || busy()) return
        const y = window.scrollY
        const end = land()
        if (y <= 0 || y >= end) return
        const to = (touched && y < NEAR) || (goingUp && end - y > end * BACK) ? 0 : end
        const [min, max] = FINISH_MS
        glideTo(to, min + ((max - min) * Math.abs(to - y)) / end, easeCurve)
      }
      const later = () => {
        clearTimeout(settle)
        settle = window.setTimeout(rest, SETTLE_MS)
      }
      const onScroll = () => {
        frame()
        const y = window.scrollY
        if (y > 0) seen = true
        if (y !== lastY) goingUp = y < lastY
        lastY = y
        if (!gliding) later()
      }
      // first visit: the page moves on by itself once the photo has been seen for AUTO_MS; any input first cancels it
      let auto = 0
      let waiting = false
      const startAuto = () => {
        waiting = false
        clearTimeout(auto)
        auto = window.setTimeout(moveOn, AUTO_MS)
      }
      const cancelAuto = () => {
        clearTimeout(auto)
        if (waiting) document.removeEventListener('visibilitychange', startAuto)
        waiting = false
      }
      const moveOn = () => {
        if (window.scrollY >= 1) return
        if (document.hidden) {
          waiting = true
          return document.addEventListener('visibilitychange', startAuto, { once: true })
        }
        if (busy()) {
          auto = window.setTimeout(moveOn, 200)
          return
        }
        seen = true
        touched = false
        glideTo(land(), AUTO_GLIDE_MS)
      }

      const onWheel = () => {
        cancelAuto()
        stop()
        touched = false
      }
      const onPointer = (e: PointerEvent) => {
        cancelAuto()
        stop()
        if (e.pointerType !== 'touch') touched = false
      }
      // a click or tap on the photo moves on at once
      const onCover = (e: MouseEvent) => {
        if ((e.target as Element | null)?.closest?.('a') || window.scrollY >= land() - 1) return
        touched = false
        glideTo(land())
      }
      const onTouchStart = (e: TouchEvent) => {
        cancelAuto()
        stop()
        fingers = e.touches.length
        touched = true
        clearTimeout(settle)
      }
      const onTouchEnd = (e: TouchEvent) => {
        fingers = e.touches.length
        if (!fingers) later()
      }
      // keys step between the two resting points in one glide; below the trips' top they scroll as usual
      const onKey = (e: KeyboardEvent) => {
        cancelAuto()
        if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element | null)?.closest?.('input, textarea, select, button, [contenteditable]')) return
        const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)
        const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)
        if ((!down && !up) || busy()) return
        const y = window.scrollY
        const end = land()
        if (down && y < end - 1) glideTo(end)
        else if (up && y > 0 && y <= end + 1) glideTo(0)
        else return stop()
        touched = false
        e.preventDefault()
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
        if (arrived && !seen && !still && window.scrollY < 1) startAuto()
      }

      // later in the visit the front page opens on the trips, with the photo still above them
      if (arrived && seen && window.scrollY < 1) {
        root.classList.add('instant')
        window.scrollTo({ top: land(), behavior: 'instant' as ScrollBehavior })
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('instant')))
      }
      if (root.classList.contains('curtained')) window.addEventListener(READY_EVENT, enter, { once: true })
      else enter()

      measure()
      document.fonts?.ready.then(measure)
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', measure)
      window.addEventListener('wheel', onWheel, { passive: true })
      window.addEventListener('pointerdown', onPointer, { passive: true })
      window.addEventListener('keydown', onKey)
      window.addEventListener('touchstart', onTouchStart, { passive: true })
      window.addEventListener('touchend', onTouchEnd, { passive: true })
      window.addEventListener('touchcancel', onTouchEnd, { passive: true })
      cover.addEventListener('click', onCover)
      return () => {
        window.removeEventListener(READY_EVENT, enter)
        cancelAuto()
        cover.removeEventListener('click', onCover)
        stop()
        clearTimeout(settle)
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('resize', measure)
        window.removeEventListener('wheel', onWheel)
        window.removeEventListener('pointerdown', onPointer)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('touchstart', onTouchStart)
        window.removeEventListener('touchend', onTouchEnd)
        window.removeEventListener('touchcancel', onTouchEnd)
      }
    }

    const media = matchMedia(COVER_MEDIA)
    let off: (() => void) | undefined
    const sync = () => {
      off?.()
      off = media.matches ? run() : undefined
    }
    sync()
    arrival = false
    media.addEventListener('change', sync)
    return () => {
      media.removeEventListener('change', sync)
      off?.()
    }
  }, [])

  return (
    <>
      <section className="cover" ref={coverRef} style={{ ['--focus' as string]: focus }}>
        <span className="frame">
          <picture>
            <source media={COVER_MEDIA} srcSet={srcSet} sizes={`max(100vw, ${Math.round((width / height) * 100)}vh)`} />
            <img src={BLANK} width={width} height={height} alt="" fetchPriority="high" decoding="async" draggable={false} suppressHydrationWarning />
          </picture>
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
