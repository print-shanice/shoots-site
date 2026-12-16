'use client'

import { useRouter } from 'next/navigation'
import { useOptimistic, useRef, useState, useTransition } from 'react'
import { finishSong, removeSong, setSongStart, startSong } from '@/app/actions'
import type { PhotoProps, SongProps } from '@/lib/access'
import { MAX_SONG, SONG_FILE, validSeconds } from '@/lib/song'
import PlacesInput from './PlacesInput'
import Play from './Slideshow'
import SongLine from './SongLine'
import TripName from './TripName'
import { send } from './send'

const NEEDS = 'needs an mp3 or m4a up to 20 mb'

/** How long a song file plays, or NaN if this browser can't play it. */
function songLength(file: File): Promise<number> {
  const url = URL.createObjectURL(file)
  return new Promise<number>((resolve) => {
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => resolve(audio.duration)
    audio.onerror = () => resolve(NaN)
    setTimeout(resolve, 10_000, NaN)
    audio.src = url
  }).finally(() => URL.revokeObjectURL(url))
}

async function upload(slug: string, file: File, seconds: number, onProgress: (p: number) => void): Promise<boolean> {
  const target = await startSong(slug, file.name, file.size)
  if (!target) return false
  const type = /\.m4a$/i.test(file.name) ? 'audio/mp4' : 'audio/mpeg'
  if (!target.key) return (await send('POST', `${target.url}&seconds=${seconds}`, file, type, onProgress)).status === 201
  const { status } = await send('PUT', target.url, file, type, onProgress)
  return status >= 200 && status < 300 && finishSong(slug, target.key, file.name, seconds)
}

/** A trip's editable title, with play and its song. */
export default function OwnerTitle({ slug, name, places, photos, song: saved, songName }: { slug: string; name: string; places: string; photos: PhotoProps[]; song?: SongProps; songName?: string }) {
  const router = useRouter()
  const [song, change] = useOptimistic(saved, (s, to: number | null) => (s && to !== null ? { ...s, start: to } : undefined))
  const [adding, startAdding] = useTransition()
  const [, startSaving] = useTransition()
  const [progress, setProgress] = useState(0)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const choose = () => input.current?.click()

  const add = (file: File) => {
    setNote('')
    if (!SONG_FILE.test(file.name) || file.size > MAX_SONG) return setNote(NEEDS)
    setProgress(0)
    startAdding(async () => {
      const seconds = await songLength(file)
      if (!validSeconds(seconds)) return setNote(NEEDS)
      if (!(await upload(slug, file, seconds, setProgress).catch(() => false))) return setNote("couldn't add it")
      setOpen(true)
      startAdding(() => router.refresh())
    })
  }

  return (
    <>
      <div className="trip-title">
        <div className="trip-name">
          <TripName slug={slug} name={name} />
          <Play name={name} photos={photos} song={song} />
          {photos.length > 0 && (adding ? (
            <span className="song-btn grey" role="status">adding song {Math.round(progress * 100)}%</span>
          ) : song ? (
            <button type="button" className="text-btn song-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{songName}</button>
          ) : (
            <button type="button" className="text-btn song-btn" onClick={choose}>add a song</button>
          ))}
          {note && <span className="song-btn grey" role="status">{note}</span>}
        </div>
        <PlacesInput slug={slug} places={places} />
      </div>
      {open && song && !adding && (
        <SongLine
          key={song.src}
          song={song}
          onStart={(start) => startSaving(async () => { change(start); await setSongStart(slug, start) })}
          onReplace={choose}
          onRemove={() => startSaving(async () => { change(null); await removeSong(slug) })}
        />
      )}
      <input
        ref={input}
        type="file"
        accept=".mp3,.m4a,audio/mpeg,audio/mp4"
        className="file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files?.[0]) add(e.target.files[0])
          e.target.value = ''
        }}
      />
    </>
  )
}
