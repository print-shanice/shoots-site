'use client'

import { useEffect, useRef, useState } from 'react'
import { playSong, type Player } from './player'
import type { SongProps } from '@/lib/access'
import { clampStart, lastStart } from '@/lib/song'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const KEYS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -Infinity, End: Infinity }

/** A trip's song: listen to it, choose where it starts, replace or remove it. */
export default function SongLine({ song, onStart, onReplace, onRemove }: { song: SongProps; onStart: (start: number) => void; onReplace: () => void; onRemove: () => void }) {
  const [moving, setMoving] = useState<number | null>(null) // not saved yet
  const [at, setAt] = useState<number | null>(null) // position while listening
  const [confirm, setConfirm] = useState(false)
  const player = useRef<Player | null>(null)
  const start = moving ?? song.start

  useEffect(() => () => player.current?.stop(), [])
  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(false), 4000)
    return () => clearTimeout(t)
  }, [confirm])

  const listen = () => {
    if (at !== null) return player.current?.stop(0.3)
    setAt(start)
    player.current = playSong({ src: song.src, start }, setAt)
  }
  const save = () => {
    if (moving === null) return
    setMoving(null)
    if (moving === song.start) return
    player.current?.seek(moving)
    onStart(moving)
  }
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setMoving(clampStart(((e.clientX - box.left) / box.width) * song.seconds, song.seconds))
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const by = KEYS[e.key]
    if (!by) return
    e.preventDefault()
    setMoving(Math.min(lastStart(song.seconds), Math.max(0, start + by)))
  }
  const left = (s: number) => ({ left: `${(s / song.seconds) * 100}%` })

  return (
    <div className="song-line">
      <button type="button" className="text-btn listen" onClick={listen}>{at === null ? 'listen' : 'stop'}</button>
      <div
        className="song-scrub"
        role="slider"
        tabIndex={0}
        aria-label="where the song starts"
        aria-valuemin={0}
        aria-valuemax={lastStart(song.seconds)}
        aria-valuenow={start}
        aria-valuetext={clock(start)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e) }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e) }}
        onPointerUp={save}
        onPointerCancel={() => setMoving(null)}
        onKeyDown={onKeyDown}
        onKeyUp={save}
        onBlur={save}
      >
        <span className="plays" style={left(start)} />
        <span className="from" style={left(start)} />
        {at !== null && <span className="at" style={left(at)} />}
      </div>
      <span className="grey starts">starts {clock(start)}</span>
      <button type="button" className="text-btn" onClick={onReplace}>replace</button>
      <button type="button" className="text-btn" onClick={() => (confirm ? onRemove() : setConfirm(true))}>{confirm ? 'file is deleted. confirm' : 'remove'}</button>
    </div>
  )
}
