'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition, ViewTransition } from 'react'
import { makeCover, setHidden, setPhotoPlace } from '@/app/actions'
import { PageMark } from './Curtain'
import { GLIDE_EVENT, glide, type Glide } from './glide'
import { FROM, markReturn, showing } from './scrollMemory'
import type { PhotoProps } from '@/lib/access'

interface Props {
  slug: string; photo: PhotoProps; under: string; alt: string
  back: string; backLabel: string; prev: PhotoProps | null; next: PhotoProps | null
  position: number; total: number; place: string; editable: boolean; download: string | null
}

const SIZES = '(max-width: 700px) 100vw, 92vw'

export default function PhotoView(p: Props) {
  const router = useRouter()
  const touch = useRef<{ x: number; y: number } | null>(null)
  const placeRef = useRef<HTMLInputElement>(null)
  const [hidden, setHiddenLocal] = useState(p.photo.hidden)
  const [note, setNote] = useState({ text: '', n: 0 })
  const noteTimer = useRef(0)
  const [, start] = useTransition()

  useEffect(() => setHiddenLocal(p.photo.hidden), [p.photo.hidden, p.photo.id])

  const say = (text: string) => {
    setNote((o) => ({ text, n: o.n + 1 }))
    clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setNote((o) => ({ ...o, text: '' })), 1600)
  }
  // prev/next replace the history entry so Back returns to the trip
  const go = (to: PhotoProps | null, dir: Glide) => {
    if (to) glide(dir, () => router.replace(to.href, { scroll: false }))
  }

  const step = (e: React.MouseEvent, to: PhotoProps | null, dir: Glide) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    go(to, dir)
  }

  // history.back() when we came from that page (restores state), otherwise push
  const goBack = () => {
    markReturn(p.back)
    let from: string | null = null
    try { from = sessionStorage.getItem(FROM) } catch {}
    if (from === p.back && window.history.length > 1) glide('back', () => router.back(), p.photo.vt)
    else router.push(p.back, { scroll: false, transitionTypes: ['back', 'photo'] })
  }

  // ←/→ navigate, Esc goes back; owner: h hide/show, c set cover, p edit place
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft') go(p.prev, 'prev')
      else if (e.key === 'ArrowRight') go(p.next, 'next')
      else if (e.key === 'Escape') goBack()
      else if (p.editable && e.key === 'h') {
        const next = !hidden
        setHiddenLocal(next)
        if (!next) say('shown')
        start(() => setHidden(p.slug, p.photo.id, next))
      } else if (p.editable && e.key === 'c') {
        say('now the cover')
        start(() => makeCover(p.slug, p.photo.id))
      } else if (p.editable && e.key === 'p') {
        e.preventDefault()
        placeRef.current?.focus()
      }
    }
    // a step asked for while the last one was still sliding
    const onGlide = (e: Event) => {
      const k = (e as CustomEvent<Glide>).detail
      if (k === 'back') goBack()
      else go(k === 'next' ? p.next : p.prev, k)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(GLIDE_EVENT, onGlide)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(GLIDE_EVENT, onGlide)
    }
  })

  useEffect(() => showing(p.back, p.photo.vt), [p.back, p.photo.vt])

  // prefetch neighbouring photos
  useEffect(() => {
    for (const n of [p.next, p.prev]) {
      if (!n) continue
      router.prefetch(n.href, { kind: 'full' })
      const img = new Image()
      img.sizes = SIZES
      img.srcset = n.srcSet
    }
    router.prefetch(p.back, { kind: 'full' })
  }, [p.next, p.prev, p.back, router])

  return (
    <div className="viewer">
      <PageMark />
      <nav className="topnav" aria-label="photo">
        <Link href={p.back} scroll={false} transitionTypes={['back', 'photo']} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); goBack() }}>← {p.backLabel}</Link>
        <span className="topnav-end">
          {note.text && <span className="note" key={note.n} role="status">{note.text}</span>}
          {p.editable && hidden && <span className="tag-inline">hidden</span>}
          {p.download && <a href={p.download} download>download</a>}
          <span className="grey"><span className="count-n">{p.position}</span> of {p.total}</span>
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
          if (dx < 0) go(p.next, 'next')
          else go(p.prev, 'prev')
        }}
      >
        <ViewTransition name={p.photo.vt} share={{ photo: 'morph', default: 'none' }} default="none">
          <div className="hero" style={{ ['--ar' as string]: p.photo.width / p.photo.height }}>
            {/* low-res copy shows immediately; full-res fades in over it */}
            <img className="under" src={p.under} alt="" aria-hidden="true" draggable={false} suppressHydrationWarning />
            <img
              className="hi"
              key={p.photo.id}
              src={p.photo.src}
              srcSet={p.photo.srcSet}
              sizes={SIZES}
              width={p.photo.width}
              height={p.photo.height}
              alt={p.alt}
              fetchPriority="high"
              decoding="async"
              draggable={false}
              suppressHydrationWarning
            />
          </div>
        </ViewTransition>
      </div>
      <div className="viewer-foot">
        {p.prev ? <Link href={p.prev.href} replace scroll={false} onClick={(e) => step(e, p.prev, 'prev')}>previous</Link> : <span />}
        {p.editable ? <PlaceInput ref={placeRef} slug={p.slug} id={p.photo.id} place={p.place} /> : <span className="grey">{p.place}</span>}
        {p.next ? <Link href={p.next.href} replace scroll={false} onClick={(e) => step(e, p.next, 'next')}>next</Link> : <span />}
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
