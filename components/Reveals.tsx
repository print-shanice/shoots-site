'use client'

import { useEffect } from 'react'
import { PAGE_EVENT, READY_EVENT, pageIsLive } from './Curtain'

// A touch fling outruns the rise, leaving blank rows on screen. On touch screens only what is in view
// when the page shows animates; everything else is shown without a transition.
const TOUCH = '(hover: none) and (pointer: coarse)'

function settle(el: Element) {
  el.classList.add('settle', 'in')
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('settle')))
}

/** Adds .in to [data-reveal] elements as they enter the viewport. Waits for the loader and for hydration (pageIsLive). */
export default function Reveals() {
  useEffect(() => {
    const touch = window.matchMedia(TOUCH).matches
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) e.target.classList.add('in')
          else if (touch) settle(e.target)
          else continue
          io.unobserve(e.target)
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    )
    const root = document.documentElement
    const scan = () => {
      if (!pageIsLive() || root.classList.contains('curtained')) return
      requestAnimationFrame(() => document.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => io.observe(el)))
    }
    scan()
    // observe elements added later (resize, reorder)
    const mo = new MutationObserver((records) => {
      if (!pageIsLive() || root.classList.contains('curtained')) return
      for (const r of records) {
        r.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return
          if (n.matches('[data-reveal]:not(.in)')) io.observe(n)
          n.querySelectorAll('[data-reveal]:not(.in)').forEach((el) => io.observe(el))
        })
      }
    })
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener(READY_EVENT, scan)
    window.addEventListener(PAGE_EVENT, scan)
    return () => {
      io.disconnect()
      mo.disconnect()
      window.removeEventListener(READY_EVENT, scan)
      window.removeEventListener(PAGE_EVENT, scan)
    }
  }, [])
  return null
}
