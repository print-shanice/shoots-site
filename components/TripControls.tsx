'use client'

import { useEffect, useState, useTransition } from 'react'
import { newLink, setDownloads, setPlaces, setVisibility } from '@/app/actions'
import type { Visibility } from '@/lib/types'

const modes: { v: Visibility; label: string }[] = [
  { v: 'public', label: 'public' },
  { v: 'link', label: 'link only' },
  { v: 'private', label: 'private' },
]

/** Owner controls: visibility, share link, downloads. */
export function TripControls({ slug, visibility, token, downloads }: { slug: string; visibility: Visibility; token: string; downloads: boolean }) {
  const [vis, setVis] = useState(visibility)
  const [dl, setDl] = useState(downloads)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [, start] = useTransition()

  useEffect(() => setVis(visibility), [visibility])
  useEffect(() => setDl(downloads), [downloads])
  useEffect(() => {
    if (!confirming) return
    const t = setTimeout(() => setConfirming(false), 4000)
    return () => clearTimeout(t)
  }, [confirming])

  const copy = async () => {
    const path = vis === 'link' ? `/t/${token}` : `/trip/${slug}`
    await navigator.clipboard.writeText(window.location.origin + path)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="controls">
      {modes.map((m) => (
        <button
          key={m.v}
          type="button"
          className="seg"
          aria-pressed={vis === m.v}
          onClick={() => { setVis(m.v); start(() => setVisibility(slug, m.v)) }}
        >
          <span className={`dot ${m.v}`} aria-hidden="true" />
          {m.label}
        </button>
      ))}
      <div className="end">
        <label className="check">
          <input type="checkbox" checked={dl} onChange={(e) => { setDl(e.target.checked); start(() => setDownloads(slug, e.target.checked)) }} />
          allow downloads
        </label>
        {vis === 'link' && (
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              if (!confirming) return setConfirming(true)
              setConfirming(false)
              start(() => newLink(slug))
            }}
          >
            {confirming ? 'old link stops working. confirm' : 'new link'}
          </button>
        )}
        {vis !== 'private' && (
          <button type="button" className="fill-btn" onClick={copy}>{copied ? 'copied' : 'copy link'}</button>
        )}
      </div>
    </div>
  )
}

/** Inline-editable places line. */
export function PlacesInput({ slug, places }: { slug: string; places: string }) {
  const [value, setValue] = useState(places)
  const [, start] = useTransition()
  useEffect(() => setValue(places), [places])
  const save = () => { if (value.trim() !== places) start(() => setPlaces(slug, value)) }
  return (
    <input
      className="places-input"
      aria-label="places"
      placeholder="add places"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
    />
  )
}
