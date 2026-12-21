'use client'

import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { noteCopies } from './onHand'
import { markReturn, remember, restoreIfReturning, settleInView } from './scrollMemory'

export const PAGE_EVENT = 'shoots:page'
export const READY_EVENT = 'shoots:ready' // fired when the loader hides
const LOADER_DELAY = 450 // ms before the loader shows for a slow navigation
const GIVE_UP = 8000 // ms before pending images stop holding the loader
const PHOTO_WAIT = 600 // ms an incoming page may stay hidden waiting for its first images
const PAGE_GIVE_UP = 10000 // ms before the loader hides even if no page has mounted

// On first load the layout hydrates before the page segment (which waits for its own chunk).
// Touching page elements before then causes hydration mismatches, so everything waits for PageMark.
let pageLive = false

export function pageIsLive() {
  return pageLive
}

// Client navigation: the outgoing page fades out on click (html.leaving) and the incoming page
// fades in once its first images are decoded. Entrance animations only run on the initial load.
let arriving = false
let moves = 0 // bumped on every navigation, so a stale arrival never removes .leaving

function arrive() {
  if (!arriving) return
  arriving = false
  settleInView()
  const root = document.documentElement
  if (!root.classList.contains('leaving')) return
  // Safari doesn't have srcset images ready at commit, even cached ones; decode first to avoid empty frames
  const move = moves
  const first = Array.from(document.querySelectorAll<HTMLImageElement>('.page .frame img')).filter(onScreen)
  const ready = Promise.all(first.map((i) => i.decode().catch(() => undefined)))
  Promise.race([ready, new Promise((r) => window.setTimeout(r, PHOTO_WAIT))]).then(() => {
    if (move !== moves) return
    // force a style flush so removing the class transitions from opacity 0
    void getComputedStyle(document.querySelector('.page') ?? root).opacity
    root.classList.remove('leaving')
  })
}

function onScreen(el: Element, screens = 1) {
  const r = el.getBoundingClientRect()
  return r.bottom > 0 && r.top < window.innerHeight * screens && r.right > 0 && r.left < window.innerWidth
}

/** Photos the loader waits for: those on screen and, under the front page's cover photo, those on the screen it moves on to. */
function wanted(): HTMLImageElement[] {
  const screens = document.querySelector('.cover')?.getClientRects().length ? 2 : 1
  return Array.from(document.querySelectorAll<HTMLImageElement>('.frame img')).filter((i) => onScreen(i, screens))
}

/** Full-screen loader, rendered once in the root layout. */
export default function Curtain() {
  const pathname = usePathname()
  const [on, setOn] = useState(true)
  const [soft, setSoft] = useState(false)
  const run = useRef(0)
  const showTimer = useRef(0)
  const up = useRef(true) // mirrors `on` for use in timers
  const box = useRef<HTMLDivElement>(null)
  // scripts arrived after the CSS fallback had taken the loader down: the page is on screen, so it stays as it is
  const late = useRef(false)

  const show = useCallback((fade: boolean) => {
    setSoft(fade)
    setOn(true)
  }, [])

  const check = useCallback(() => {
    const id = ++run.current
    clearTimeout(showTimer.current)
    requestAnimationFrame(() => {
      if (id !== run.current) return
      if (!pageLive) return // PageMark will call again
      restoreIfReturning()
      arrive()
      const pending = wanted().filter((i) => !i.complete)
      if (!pending.length) return setOn(false)
      let left = pending.length
      const done = () => {
        if (id !== run.current) return
        clearTimeout(showTimer.current)
        setOn(false)
      }
      const one = () => { if (--left <= 0) done() }
      for (const img of pending) {
        img.addEventListener('load', one, { once: true })
        img.addEventListener('error', one, { once: true })
        img.loading = 'eager'
      }
      window.setTimeout(done, GIVE_UP)
      // after a navigation, only show the loader if images are still missing when the page stops waiting
      if (!up.current && !late.current) {
        showTimer.current = window.setTimeout(() => {
          if (id === run.current && left > 0) show(true)
        }, PHOTO_WAIT)
      }
    })
  }, [show])

  useEffect(() => { check() }, [pathname, check])

  useEffect(() => {
    const root = document.documentElement
    late.current = !!box.current && Number(getComputedStyle(box.current).opacity) < 1
    // late: what is showing stays put. hydrated would hide what hasn't risen in yet, so it waits for the page
    const hydrate = () => {
      if (late.current) {
        box.current?.classList.add('leaving')
        root.classList.add('instant')
        document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in'))
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('instant')))
      }
      root.classList.add('hydrated')
    }
    if (!late.current) hydrate()
    else {
      setOn(false)
      if (pageLive) hydrate()
      else window.addEventListener(PAGE_EVENT, hydrate, { once: true })
    }
    // scrollMemory restores positions on return; the browser's own restoration ran later and undid them
    history.scrollRestoration = 'manual'
    const t = window.setTimeout(() => {
      if (pageLive) return
      pageLive = true
      hydrate()
      check()
    }, PAGE_GIVE_UP)
    return () => {
      clearTimeout(t)
      window.removeEventListener(PAGE_EVENT, hydrate)
    }
  }, [check])

  useEffect(() => {
    window.addEventListener(PAGE_EVENT, check)
    return () => window.removeEventListener(PAGE_EVENT, check)
  }, [check])

  useEffect(() => {
    // Next's Link calls preventDefault, so defaultPrevented clicks still count here
    const onClick = (e: MouseEvent) => {
      if ((e as MouseEvent & { [STAY]?: boolean })[STAY]) return
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin || url.pathname === location.pathname) return
      noteCopies()
      remember()
      late.current = false
      arriving = true
      moves++
      run.current++
      clearTimeout(showTimer.current)
      const from = location.pathname
      // photo links use a view transition instead of the page fade
      if (!a.closest('.viewer') && !a.querySelector('.frame')) document.documentElement.classList.add('leaving')
      showTimer.current = window.setTimeout(() => {
        if (location.pathname === from) show(true)
      }, LOADER_DELAY)
      // reset if the navigation never happens
      window.setTimeout(() => {
        if (location.pathname !== from) return
        arriving = false
        document.documentElement.classList.remove('leaving')
        setOn(false)
      }, 15000)
    }
    const onPop = () => {
      late.current = false
      arriving = true
      moves++
      markReturn(location.pathname)
    }
    document.addEventListener('click', onClick)
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', onPop)
    }
  }, [show])

  useEffect(() => {
    up.current = on && !late.current
    document.documentElement.classList.toggle('curtained', up.current)
    if (!on) window.dispatchEvent(new Event(READY_EVENT))
  }, [on])

  return (
    <div ref={box} className={`curtain${soft ? ' soft' : ''}${on ? '' : ' leaving'}`} aria-hidden="true">
      <img src="/loading.webp" width={482} height={450} alt="" suppressHydrationWarning />
    </div>
  )
}

const STAY = '__shootsStay'

/** Call from a click handler that cancels its link (drag, selection) so the loader doesn't show. */
export function stayHere(e: { nativeEvent: Event }) {
  ;(e.nativeEvent as Event & { [STAY]?: boolean })[STAY] = true
}

/** Rendered by every page so the loader knows the page has mounted and hydrated. */
export function PageMark() {
  useEffect(() => {
    pageLive = true
    window.dispatchEvent(new Event(PAGE_EVENT))
  }, [])
  return null
}
