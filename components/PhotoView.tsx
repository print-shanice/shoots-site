'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState, useTransition, ViewTransition } from 'react'
import { flushSync } from 'react-dom'
import { makeCover, setHidden, setPhotoPlace } from '@/app/actions'
import { PageMark, stayHere } from './Curtain'
import { glideBack, hurry, landed, slide, within } from './glide'
import { SIZES, load, onHand, underFor } from './onHand'
import { FROM, markReturn, showing } from './scrollMemory'
import type { ViewProps } from '@/lib/access'

interface Props {
  slug: string; name: string; photos: ViewProps[]; id: string
  back: string; backLabel: string; editable: boolean
}

const PHOTO_WAIT = 600 // ms a step may wait for a photo with nothing to show yet

/** Every photo of the trip, one at a time. Steps happen here, without a request; the address follows. */
export default function PhotoView(p: Props) {
  const router = useRouter()
  const path = usePathname()
  // forward and back return with the first photo's props, but the address of the one stepped to
  const [view, setView] = useState(() => {
    const first = p.photos.find((x) => x.href.split('?')[0] === path) ?? p.photos.find((x) => x.id === p.id)!
    return { id: first.id, under: underFor(first) }
  })
  const i = Math.max(0, p.photos.findIndex((x) => x.id === view.id))
  const photo = p.photos[i]
  const prev = p.photos[i - 1]
  const next = p.photos[i + 1]

  const shown = useRef(view.id)
  const goal = useRef(view.id) // ahead of `shown` while a step is under way
  const stepping = useRef(false)
  const leaving = useRef(false)
  const way = useRef(1)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const placeRef = useRef<HTMLInputElement>(null)
  const [hidden, setHiddenLocal] = useState(photo.hidden)
  const [note, setNote] = useState({ text: '', n: 0 })
  const noteTimer = useRef(0)
  const [, start] = useTransition()

  useEffect(() => setHiddenLocal(photo.hidden), [photo.hidden, photo.id])
  // layout effects: React holds the others back until the opening transition ends
  useLayoutEffect(() => {
    leaving.current = false
    return () => { leaving.current = true }
  }, [])

  const say = (text: string) => {
    setNote((o) => ({ text, n: o.n + 1 }))
    clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setNote((o) => ({ ...o, text: '' })), 1600)
  }

  const show = (to: ViewProps) => {
    shown.current = to.id
    flushSync(() => {
      setView({ id: to.id, under: underFor(to) })
      setNote((o) => ({ ...o, text: '' }))
    })
  }

  /** Moves the goal by one and slides there. Steps asked for on the way join into the next slide. */
  const go = async (by: 1 | -1, repeat = false) => {
    if (leaving.current || (repeat && stepping.current)) return
    const at = (id: string) => p.photos.findIndex((x) => x.id === id)
    const to = p.photos[at(goal.current) + by]
    if (!to) return
    goal.current = to.id
    way.current = by
    hurry()
    if (stepping.current) return
    stepping.current = true
    while (!leaving.current && goal.current !== shown.current) {
      const n = p.photos[at(goal.current)]
      await within(onHand(n), PHOTO_WAIT)
      if (leaving.current || goal.current !== n.id) continue
      // the address replaces the history entry, so Back returns to the trip
      await slide(at(n.id) > at(shown.current) ? 'next' : 'prev', () => show(n), () => window.history.replaceState(null, '', n.href))
    }
    stepping.current = false
  }

  const step = (e: React.MouseEvent, by: 1 | -1) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    stayHere(e)
    go(by)
  }

  // history.back() when we came from that page (restores state), otherwise push
  const goBack = async () => {
    if (leaving.current) return
    leaving.current = true
    hurry()
    await landed()
    markReturn(p.back)
    let from: string | null = null
    try { from = sessionStorage.getItem(FROM) } catch {}
    const { vt } = p.photos.find((x) => x.id === shown.current) ?? photo
    if (from === p.back && window.history.length > 1) glideBack(() => router.back(), vt)
    else router.push(p.back, { scroll: false, transitionTypes: ['back', 'photo'] })
  }

  // ←/→ navigate, Esc goes back; owner: h public on/off, c set cover, p edit place
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft') go(-1, e.repeat)
      else if (e.key === 'ArrowRight') go(1, e.repeat)
      else if (e.key === 'Escape') goBack()
      else if (p.editable && e.key === 'h') {
        const on = !hidden
        setHiddenLocal(on)
        say(on ? 'not public' : 'public')
        start(() => setHidden(p.slug, photo.id, on))
      } else if (p.editable && e.key === 'c') {
        say('now the cover')
        start(() => makeCover(p.slug, photo.id))
      } else if (p.editable && e.key === 'p') {
        e.preventDefault()
        placeRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => showing(p.back, photo.vt), [p.back, photo.vt])

  // load the next two on the way, and the one behind
  useLayoutEffect(() => {
    for (const n of [i + way.current, i + 2 * way.current, i - way.current]) if (p.photos[n]) load(p.photos[n])
  }, [i, p.photos])

  useEffect(() => { router.prefetch(p.back, { kind: 'full' }) }, [p.back, router])

  return (
    <div className="viewer">
      <PageMark />
      <nav className="topnav" aria-label="photo">
        <Link href={p.back} scroll={false} transitionTypes={['back', 'photo']} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); goBack() }}>← {p.backLabel}</Link>
        <span className="topnav-end">
          {note.text && <span className="note" key={note.n} role="status">{note.text}</span>}
          {photo.download && <a href={photo.download} download>download</a>}
          <span className="grey"><span className="count-n">{i + 1}</span> of {p.photos.length}</span>
        </span>
      </nav>
      <div
        className="viewer-stage"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={(e) => {
          const t = touch.current
          touch.current = null
          if (!t) return
          const dx = e.changedTouches[0].clientX - t.x
          const dy = e.changedTouches[0].clientY - t.y
          if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return
          if (dx < 0) go(1)
          else go(-1)
        }}
      >
        <ViewTransition name={photo.vt} share={{ photo: 'morph', default: 'none' }} default="none">
          <div className="hero" key={photo.id} style={{ ['--ar' as string]: photo.width / photo.height }}>
            {/* a copy already on hand shows immediately; full-res fades in over it */}
            {view.under && <img className="under" src={view.under} alt="" aria-hidden="true" draggable={false} suppressHydrationWarning />}
            <img
              className="hi"
              src={photo.src}
              srcSet={photo.srcSet}
              sizes={SIZES}
              width={photo.width}
              height={photo.height}
              alt={photo.place ? `${p.name}, ${photo.place}` : p.name}
              fetchPriority="high"
              decoding="async"
              draggable={false}
              suppressHydrationWarning
            />
          </div>
        </ViewTransition>
      </div>
      <div className="viewer-foot">
        {prev ? <Link href={prev.href} prefetch={false} replace scroll={false} onClick={(e) => step(e, -1)}>previous</Link> : <span />}
        {p.editable ? <PlaceInput key={photo.id} ref={placeRef} slug={p.slug} id={photo.id} place={photo.place} /> : <span className="grey">{photo.place}</span>}
        {next ? <Link href={next.href} prefetch={false} replace scroll={false} onClick={(e) => step(e, 1)}>next</Link> : <span />}
      </div>
    </div>
  )
}

function PlaceInput({ slug, id, place, ref }: { slug: string; id: string; place: string; ref?: React.Ref<HTMLInputElement> }) {
  const [value, setValue] = useState(place)
  const [, start] = useTransition()
  useEffect(() => setValue(place), [place, id])
  const save = () => { if (value.trim() !== place) start(() => setPhotoPlace(slug, id, value)) }
  return (
    <input
      ref={ref}
      className="place-input"
      aria-label="place"
      placeholder="add a place"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
    />
  )
}
