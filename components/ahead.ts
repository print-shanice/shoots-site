import { READY_EVENT } from './Curtain'

/** Starts loading the lazy photos in `box` once they come within `margin` of `root` (the screen when null),
 *  after the loader is down, so they never hold up the photos on screen. Returns a cleanup. */
export function loadAhead(box: Element, root: Element | null, margin: string): () => void {
  let io: IntersectionObserver | undefined
  let mo: MutationObserver | undefined
  const watch = () => box.querySelectorAll<HTMLImageElement>('.frame img[loading="lazy"]').forEach((i) => io!.observe(i))
  const start = () => {
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          ;(e.target as HTMLImageElement).loading = 'eager'
          io!.unobserve(e.target)
        }
      },
      { root, rootMargin: margin },
    )
    watch()
    mo = new MutationObserver(watch)
    mo.observe(box, { childList: true, subtree: true })
  }
  if (document.documentElement.classList.contains('curtained')) window.addEventListener(READY_EVENT, start, { once: true })
  else start()
  return () => {
    window.removeEventListener(READY_EVENT, start)
    io?.disconnect()
    mo?.disconnect()
  }
}
