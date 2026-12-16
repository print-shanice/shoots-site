'use client'

import { useEffect, useRef } from 'react'
import { stayHere } from './Curtain'

const HOLD = 260 // ms
const SLIP = { mouse: 5, touch: 8 } // px a press may wander and still count as held

/** A photo being dragged. `move` runs every frame, so it can scroll while the pointer rests at an edge. */
export interface Lifted {
  move(x: number, y: number, ms: number): void
  end(drop: boolean): void
}

/** Picks photos up inside `box`: after a short hold, or with `eager`, as soon as a mouse drags one.
 *  The returned ref is true while one is up. */
export function useLift(
  box: React.RefObject<HTMLElement | null>, enabled: boolean, lift: (target: Element, x: number, y: number) => Lifted | null, eager = false,
) {
  const up = useRef(false)
  const latest = useRef(lift)
  latest.current = lift

  useEffect(() => {
    const el = box.current
    if (!el || !enabled) return
    let photo: Lifted | null = null
    let target: Element
    let pointer: number | null = null
    let x = 0, y = 0, x0 = 0, y0 = 0
    let timer = 0
    let raf = 0
    let last = 0
    let dropped = false

    const tick = (now: number) => {
      photo?.move(x, y, Math.min(50, now - last))
      last = now
      raf = requestAnimationFrame(tick)
    }
    const pick = () => {
      clearTimeout(timer)
      photo = latest.current(target, x0, y0)
      if (!photo) return stop(false)
      up.current = dropped = true
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    const stop = (drop: boolean) => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      const was = photo
      photo = pointer = null
      up.current = false
      was?.end(drop)
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      x = e.clientX
      y = e.clientY
      const mouse = e.pointerType === 'mouse'
      if (photo || Math.hypot(x - x0, y - y0) <= (mouse ? SLIP.mouse : SLIP.touch)) return
      if (eager && mouse) pick()
      else stop(false)
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      photo?.move(x, y, 0) // a touch's release may carry no position
      stop(true)
    }
    const onCancel = (e: PointerEvent) => { if (e.pointerId === pointer) stop(false) }
    const onDown = (e: PointerEvent) => {
      dropped = false
      if (e.button !== 0 || !e.isPrimary) return
      if (pointer !== null) stop(false) // its release never came
      if ((e.target as Element).closest('button')) return
      pointer = e.pointerId
      target = e.target as Element
      x = x0 = e.clientX
      y = y0 = e.clientY
      timer = window.setTimeout(pick, HOLD)
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
    }
    // a lifted photo must not scroll the page or reach the cover's swipes
    const onTouchMove = (e: TouchEvent) => {
      if (!photo) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onMenu = (e: Event) => { if (photo) e.preventDefault() }
    // the click that ends a drag
    const onClick = (e: MouseEvent) => {
      if (!dropped) return
      dropped = false
      e.preventDefault()
      e.stopPropagation()
      stayHere({ nativeEvent: e })
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('contextmenu', onMenu)
    el.addEventListener('click', onClick, true)
    return () => {
      stop(false)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('contextmenu', onMenu)
      el.removeEventListener('click', onClick, true)
    }
  }, [box, enabled, eager])

  return up
}

/** Pixels to scroll this frame when `at` is within `near` of either end, faster the closer it gets. */
export function edgeScroll(at: number, start: number, end: number, near: number, ms: number): number {
  const deep = at < start + near ? at - start - near : at > end - near ? at - end + near : 0
  return Math.max(-1, Math.min(1, deep / near)) * ms * 0.9
}
