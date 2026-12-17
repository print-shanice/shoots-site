'use client'

import { createContext, Fragment, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PhotoProps, SongProps } from '@/lib/access'
import { around } from '@/lib/slideshow'
import { playSong, type Player } from './player'

const TITLE_UP = 500
const TITLE_GONE = 3100
const TITLE_END = 3600
const FADE = 1450 // the dissolve, plus a little
const PLACE_DELAY = 700
const IDLE = 2500
const CLOSE = 600
const RABBIT_WAIT = 450
const PHOTO_GIVE_UP = 8000

/** Overrides the photos Play shows (the owner's audience in view). */
export const PlayList = createContext<PhotoProps[] | null>(null)

/** "play" button for a trip; opens the slideshow over the page, with the trip's song if it has one. */
export default function Play({ name, photos: own, song }: { name: string; photos: PhotoProps[]; song?: SongProps }) {
  const listed = useContext(PlayList)
  const photos = listed ?? own
  const [playing, setPlaying] = useState<PhotoProps[] | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const sound = useRef<Player | null>(null)
  // leaving the page mid-show
  useEffect(() => () => sound.current?.stop(), [])

  if (!photos.length) return null

  const start = () => {
    // both must run inside the click
    sound.current = song ? playSong(song) : null
    document.documentElement.requestFullscreen?.().catch(() => {})
    setPlaying(photos)
  }
  const done = () => {
    setPlaying(null)
    button.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <button ref={button} type="button" className="text-btn play" onClick={start}>
        <svg width="8" height="9" viewBox="0 0 8 9" aria-hidden="true"><path d="M0 0 8 4.5 0 9Z" fill="currentColor" /></svg>
        play
      </button>
      {playing && createPortal(<Show name={name} photos={playing} sound={sound.current} onDone={done} />, document.body)}
    </>
  )
}

/** The name's words as letters, each with the place of its first letter in the name. */
function splitWords(name: string) {
  let at = 0
  return name.split(/\s+/).filter(Boolean).map((w) => {
    const word = { letters: [...w], at }
    at += word.letters.length + 1
    return word
  })
}

type Phase = 'title' | 'up' | 'gone' | 'photos' | 'end'

function Show({ name, photos, sound, onDone }: { name: string; photos: PhotoProps[]; sound: Player | null; onDone: () => void }) {
  const n = photos.length
  const [shown, setShown] = useState(false)
  const [phase, setPhase] = useState<Phase>('title')
  const [cur, setCur] = useState(0)
  const [leaving, setLeaving] = useState<number | null>(null)
  const [running, setRunning] = useState(true)
  const [muted, setMuted] = useState(false)
  const [awake, setAwake] = useState(true)
  const [waiting, setWaiting] = useState(false)
  const [place, setPlace] = useState({ text: '', on: false })
  const [zone, setZone] = useState<'prev' | 'mid' | 'next'>('mid')
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const idle = useRef<number | undefined>(undefined)
  const closing = useRef(false)

  const wake = () => {
    setAwake(true)
    clearTimeout(idle.current)
    idle.current = window.setTimeout(() => setAwake(false), IDLE)
  }
  const step = (d: number) => {
    const to = cur + d
    if (phase !== 'photos' || to < 0 || to >= n) return
    setLeaving(cur)
    setCur(to)
  }
  // after the last photo: fade to the background, then close
  const next = () => {
    if (cur < n - 1) return step(1)
    setPhase('end')
    sound?.stop(FADE / 1000)
    window.setTimeout(() => latest.current.close(), FADE)
  }
  const toggle = () => {
    if (running) sound?.pause()
    else sound?.play()
    setRunning(!running)
    wake()
  }
  const mute = () => {
    if (!sound) return
    sound.mute(!muted)
    setMuted(!muted)
    wake()
  }
  const close = () => {
    if (closing.current) return
    closing.current = true
    sound?.stop(CLOSE / 1000)
    setShown(false)
    document.documentElement.classList.remove('showing')
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    window.setTimeout(onDone, CLOSE)
  }

  // handlers read from here, so listeners added once still see the latest state
  const latest = useRef({ step, toggle, mute, close, wake })
  useEffect(() => { latest.current = { step, toggle, mute, close, wake } })

  // title card, then the first photo once it can be shown
  useEffect(() => {
    let alive = true
    const html = document.documentElement
    html.classList.add('showing')
    root.current?.focus({ preventScroll: true })
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
    latest.current.wake()
    const timers = [
      window.setTimeout(() => setPhase('up'), TITLE_UP),
      window.setTimeout(() => setPhase('gone'), TITLE_GONE),
      window.setTimeout(async () => {
        const img = stage.current?.querySelector<HTMLImageElement>('img[data-i="0"]')
        const rabbits = window.setTimeout(() => alive && setWaiting(true), RABBIT_WAIT)
        await Promise.race([img?.decode().catch(() => {}), new Promise((r) => setTimeout(r, PHOTO_GIVE_UP))])
        clearTimeout(rabbits)
        if (!alive) return
        setWaiting(false)
        setPhase('photos')
      }, TITLE_END),
    ]
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      timers.forEach(clearTimeout)
      clearTimeout(idle.current)
      html.classList.remove('showing')
    }
  }, [])

  // keys stay inside the show
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const l = latest.current
      if (e.key === 'Escape') l.close()
      else if (e.key === 'ArrowRight') { l.step(1); l.wake() }
      else if (e.key === 'ArrowLeft') { l.step(-1); l.wake() }
      else if (e.key === ' ') l.toggle()
      else if (e.key === 'm' && !e.metaKey && !e.ctrlKey) l.mute()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    // leaving full screen (esc in the browser) ends the show
    const onFull = () => { if (!document.fullscreenElement) latest.current.close() }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('fullscreenchange', onFull)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('fullscreenchange', onFull)
    }
  }, [])

  useEffect(() => {
    if (leaving === null) return
    const t = window.setTimeout(() => setLeaving(null), FADE)
    return () => clearTimeout(t)
  }, [leaving])

  // the old place fades out at once; the new one once the photo is mostly in
  useEffect(() => {
    if (phase === 'end') setPlace((p) => ({ ...p, on: false }))
    if (phase !== 'photos') return
    setPlace((p) => ({ ...p, on: false }))
    const text = photos[cur].place
    const t = window.setTimeout(() => setPlace({ text, on: !!text }), PLACE_DELAY)
    return () => clearTimeout(t)
  }, [cur, phase, photos])

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    wake()
    const x = e.clientX / window.innerWidth
    setZone(x < 0.35 ? 'prev' : x > 0.65 ? 'next' : 'mid')
  }
  const onStageClick = (e: React.MouseEvent) => {
    const x = e.clientX / window.innerWidth
    if (x < 0.35) step(-1)
    else if (x > 0.65) step(1)
    else toggle()
    wake()
  }
  const touch = useRef({ x: 0, y: 0 })
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault() // no click after a touch
    const dx = e.changedTouches[0].clientX - touch.current.x
    const dy = e.changedTouches[0].clientY - touch.current.y
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1)
    else if (awake) { clearTimeout(idle.current); setAwake(false) }
    else wake()
  }

  const words = splitWords(name)
  const live = phase === 'photos'
  const titled = phase === 'title' || phase === 'up' || phase === 'gone'
  const cls = ['show', shown && 'in', (awake || !running) && 'awake', waiting && 'waiting'].filter(Boolean).join(' ')
  return (
    <div ref={root} className={cls} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} onPointerMove={onPointerMove}>
      <div ref={stage} className={`show-stage ${zone}`} onClick={onStageClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {around(cur, n, leaving).map((i) => (
          <img
            key={photos[i].id}
            data-i={i}
            className={i === cur && phase === 'end' ? 'out' : live && i === cur ? 'on' : i === leaving ? 'under' : undefined}
            src={photos[i].src}
            srcSet={photos[i].srcSet}
            sizes="100vw"
            width={photos[i].width}
            height={photos[i].height}
            alt=""
            decoding="async"
            draggable={false}
          />
        ))}
        {titled && (
          <div className={`show-title ${phase}`}>
            <h2 className="serif" aria-label={name} style={{ '--longest': Math.max(...words.map((w) => w.letters.length)) } as React.CSSProperties}>
              {words.map(({ letters, at }) => (
                <Fragment key={at}>
                  {at > 0 && ' '}
                  <span className="word" aria-hidden="true">
                    {letters.map((ch, i) => <span key={i} className="ch" style={{ '--i': at + i } as React.CSSProperties}>{ch}</span>)}
                  </span>
                </Fragment>
              ))}
            </h2>
          </div>
        )}
        <img className="show-rabbits" src="/loading.webp" alt="" />
      </div>
      <div className="show-foot" onPointerDown={wake}>
        <span className={`show-place serif${place.on ? ' on' : ''}`}>{place.text}</span>
        <span className="show-bits">
          <span className="show-count">{cur + 1} of {n}</span>
          {sound && <button type="button" className="text-btn" onClick={mute}>{muted ? 'unmute' : 'mute'}</button>}
          <button type="button" className="text-btn" onClick={toggle}>{running ? 'pause' : 'play'}</button>
          <button type="button" className="text-btn" onClick={close}>close</button>
        </span>
        <div className="show-time">
          {!titled && (
            <div
              key={cur}
              className="show-fill"
              style={{ animationPlayState: running ? 'running' : 'paused' }}
              onAnimationEnd={next}
            />
          )}
        </div>
      </div>
    </div>
  )
}
