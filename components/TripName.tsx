'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { renameTrip } from '@/app/actions'
import { NAME_NEW } from './NewTrip'

const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 80)
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Editable trip name. React renders the first name once; later names are set through the ref so
 *  React never reconciles what was typed. */
export default function TripName({ slug, name }: { slug: string; name: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  const [first] = useState(name)
  const [, start] = useTransition()
  const router = useRouter()

  useEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el) el.textContent = name
  }, [name])

  // a trip just made: select "new trip" so typing replaces it
  useEffect(() => {
    try {
      if (sessionStorage.getItem(NAME_NEW) !== slug) return
      sessionStorage.removeItem(NAME_NEW)
    } catch {
      return
    }
    const el = ref.current!
    el.focus()
    getSelection()?.selectAllChildren(el)
  }, [slug])

  const save = () => {
    const el = ref.current!
    const text = clean(el.textContent ?? '')
    el.textContent = text || name
    if (text && text !== name) {
      start(async () => {
        const now = await renameTrip(slug, text)
        if (now !== slug) router.replace(`/trip/${now}`, { scroll: false })
      })
    }
  }

  return (
    <h1
      ref={ref}
      contentEditable="plaintext-only"
      dangerouslySetInnerHTML={{ __html: escape(first) }}
      role="textbox"
      aria-label="trip name"
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      onBlur={save}
      // Safari pastes lines as <div>s, which textContent joins without a space
      onPaste={(e) => {
        e.preventDefault()
        document.execCommand('insertText', false, clean(e.clipboardData.getData('text/plain')))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          e.currentTarget.textContent = name
          e.currentTarget.blur()
        }
      }}
    />
  )
}
