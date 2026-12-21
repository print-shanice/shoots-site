'use client'

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'
import { orderTrips } from '@/app/actions'
import type { Visibility } from '@/lib/types'

export interface OrderItem { slug: string; name: string; visibility: Visibility; places: string }

const Ordering = createContext<{ on: boolean; set: (on: boolean) => void } | null>(null)

export function OrderProvider({ children }: { children: React.ReactNode }) {
  const [on, set] = useState(false)
  return <Ordering.Provider value={{ on, set }}>{children}</Ordering.Provider>
}

export function OrderButton() {
  const o = useContext(Ordering)
  if (!o) return null
  if (o.on) return <span className="nav-here">order</span>
  // to the top of the trips, which sit below the cover photo when there is one
  const show = (e: React.MouseEvent<HTMLButtonElement>) => {
    const sheet = e.currentTarget.closest('.cover-sheet')
    o.set(true)
    window.scrollTo(0, sheet ? Math.round(sheet.getBoundingClientRect().top + window.scrollY) : 0)
  }
  return (
    <button type="button" className="text-btn" onClick={show}>order</button>
  )
}

/** The front page's chapters, or while ordering, a list of trip names to drag into place. */
export function OrderView({ trips, children }: { trips: OrderItem[] | null; children: React.ReactNode }) {
  const o = useContext(Ordering)
  const on = !!o?.on && !!trips
  return (
    <>
      {on && <OrderList trips={trips!} done={() => o!.set(false)} />}
      <div hidden={on}>{children}</div>
    </>
  )
}

function OrderList({ trips, done }: { trips: OrderItem[]; done: () => void }) {
  const [list, setList] = useState(trips)
  const order = useRef(trips)
  const rows = useRef(new Map<string, HTMLLIElement>())
  const drag = useRef<{ slug: string; startY: number; from: string } | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [dy, setDy] = useState(0)
  const flip = useRef(new Map<string, number>())
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!pending && !drag.current) {
      order.current = trips
      setList(trips)
    }
  }, [trips, pending])

  // rows that changed place slide from where they were
  useLayoutEffect(() => {
    for (const [slug, from] of flip.current) {
      const el = rows.current.get(slug)
      if (!el) continue
      el.style.transition = 'none'
      el.style.transform = `translateY(${from}px)`
      el.getBoundingClientRect()
      el.style.transition = ''
      el.style.transform = ''
    }
    flip.current.clear()
  }, [list])

  const key = (l: OrderItem[]) => l.map((t) => t.slug).join('\n')
  const save = () => {
    const slugs = order.current.map((t) => t.slug)
    start(() => orderTrips(slugs))
  }
  // swaps the trip at i with the next one; returns how far each moved
  const swap = (i: number) => {
    const l = [...order.current]
    const a = rows.current.get(l[i].slug)!.offsetHeight
    const b = rows.current.get(l[i + 1].slug)!.offsetHeight
    ;[l[i], l[i + 1]] = [l[i + 1], l[i]]
    order.current = l
    return { a, b, l }
  }

  const down = (e: React.PointerEvent, slug: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { slug, startY: e.clientY, from: key(order.current) }
    setDragging(slug)
    setDy(0)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    let off = e.clientY - d.startY
    let l = order.current
    for (;;) {
      const i = l.findIndex((t) => t.slug === d.slug)
      const next = l[i + 1] && rows.current.get(l[i + 1].slug)!.offsetHeight
      const prev = l[i - 1] && rows.current.get(l[i - 1].slug)!.offsetHeight
      if (next && off > next / 2) {
        const s = swap(i)
        flip.current.set(s.l[i].slug, s.a)
        d.startY += s.b
        off -= s.b
        l = s.l
      } else if (prev && off < -prev / 2) {
        const s = swap(i - 1)
        flip.current.set(s.l[i].slug, -s.b)
        d.startY -= s.a
        off += s.a
        l = s.l
      } else break
    }
    if (l !== list) setList(l)
    setDy(off)
  }
  const up = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(null)
    setDy(0)
    if (key(order.current) !== d.from) save()
  }
  const keys = (e: React.KeyboardEvent, slug: string) => {
    const i = order.current.findIndex((t) => t.slug === slug)
    const j = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1
    if (j < 0 || j >= order.current.length || drag.current) return
    e.preventDefault()
    const m = Math.min(i, j)
    const s = swap(m)
    flip.current.set(s.l[m].slug, s.a)
    flip.current.set(s.l[m + 1].slug, -s.b)
    setList(s.l)
    save()
  }

  return (
    <section className="order" aria-label="order trips" data-reveal>
      <div className="order-head">
        <span className="grey">order trips</span>
        <button type="button" className="text-btn" onClick={done}>done</button>
      </div>
      <ol className="order-list">
        {list.map((t) => (
          <li
            key={t.slug}
            ref={(el) => { if (el) rows.current.set(t.slug, el); else rows.current.delete(t.slug) }}
            className={dragging === t.slug ? 'dragging' : undefined}
            style={dragging === t.slug ? { transform: `translateY(${dy}px)` } : undefined}
          >
            <button
              type="button"
              className="grip"
              aria-label={`move ${t.name}`}
              onPointerDown={(e) => down(e, t.slug)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(e) => keys(e, t.slug)}
            >
              <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
                {[3, 8, 13].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
              </svg>
            </button>
            <span className="order-name">{t.name}</span>
            <span className="status">
              {t.visibility !== 'public' && (
                <>
                  <span className={`dot ${t.visibility}`} aria-hidden="true" />
                  {t.visibility}
                  {t.places && <span aria-hidden="true">·</span>}
                </>
              )}
              {t.places}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
