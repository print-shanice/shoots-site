'use client'

import { useEffect, useState, useTransition } from 'react'
import { setPlaces } from '@/app/actions'

/** Inline-editable places line. */
export default function PlacesInput({ slug, places }: { slug: string; places: string }) {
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
