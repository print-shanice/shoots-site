'use client'

// Per-path window and strip scroll positions in sessionStorage, restored on back navigation.

const POS = 'shoots:pos:'
const RETURN = 'shoots:return'
const AT = 'shoots:at'
export const FROM = 'shoots:from'

function store(): Storage | null {
  try { return window.sessionStorage } catch { return null }
}

/** Save the current page's scroll positions. Called on internal link clicks. */
export function remember() {
  const s = store()
  // skip photo pages so the trip's saved position isn't overwritten
  if (!s || document.querySelector('.viewer')) return
  const strips: Record<string, number> = {}
  document.querySelectorAll<HTMLElement>('[data-strip]').forEach((el) => { strips[el.dataset.strip!] = el.scrollLeft })
  s.setItem(POS + location.pathname, JSON.stringify({ y: window.scrollY, strips }))
  s.setItem(FROM, location.pathname)
}

/** Record the photo on screen, so returning to `back` brings its frame into view. */
export function showing(back: string, vt: string) {
  store()?.setItem(AT, JSON.stringify({ back, vt }))
}

/** Restore this path's saved position on its next arrival. */
export function markReturn(pathname: string) {
  store()?.setItem(RETURN, pathname)
}

/** Restore the saved position if this arrival was marked as a return. */
export function restoreIfReturning() {
  const s = store()
  if (!s || s.getItem(RETURN) !== location.pathname) return
  s.removeItem(RETURN)
  const raw = s.getItem(POS + location.pathname)
  if (raw) {
    try {
      const { y, strips } = JSON.parse(raw) as { y: number; strips: Record<string, number> }
      // returning: skip entrance animations
      const root = document.documentElement
      root.classList.add('instant')
      document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in'))
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('instant')))
      document.querySelectorAll<HTMLElement>('[data-strip]').forEach((el) => {
        const left = strips[el.dataset.strip!]
        if (left) scrollStrip(el, left)
      })
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior })
    } catch {}
  }
  follow(s)
}

function scrollStrip(el: HTMLElement, left: number) {
  el.style.scrollSnapType = 'none'
  el.scrollLeft = left
  requestAnimationFrame(() => { el.style.scrollSnapType = '' })
}

/** Bring the last photo shown into view: prev/next may have stepped past what was on screen. */
function follow(s: Storage) {
  const raw = s.getItem(AT)
  s.removeItem(AT)
  if (!raw) return
  try {
    const { back, vt } = JSON.parse(raw) as { back: string; vt: string }
    if (back !== location.pathname) return
    const frame = document.querySelector<HTMLElement>(`.frame[data-vt="${CSS.escape(vt)}"]`)
    if (!frame) return
    const strip = frame.closest<HTMLElement>('[data-strip]')
    if (strip) {
      const f = frame.getBoundingClientRect()
      const r = strip.getBoundingClientRect()
      const pad = parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0
      if (f.left < r.left - 1 || f.right > r.right + 1) scrollStrip(strip, strip.scrollLeft + f.left - r.left - pad)
    }
    const f = frame.getBoundingClientRect()
    if (f.top < 0 || f.bottom > window.innerHeight) {
      // never stop partway over the front page's cover photo
      const sheet = document.querySelector('.cover-sheet')
      const floor = sheet ? sheet.getBoundingClientRect().top + window.scrollY : 0
      window.scrollTo({ top: Math.max(floor, window.scrollY + f.top - (window.innerHeight - f.height) / 2), behavior: 'instant' as ScrollBehavior })
    }
  } catch {}
}

/** Reveal everything already in the viewport without animation (after client navigation). */
export function settleInView() {
  const vh = window.innerHeight
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not(.in)')).filter((el) => {
    const r = el.getBoundingClientRect()
    return r.top < vh && r.bottom > 0
  })
  if (!els.length) return
  const root = document.documentElement
  root.classList.add('instant')
  els.forEach((el) => el.classList.add('in'))
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('instant')))
}
