'use client'

import Link from 'next/link'
import { usePrefetch } from './usePrefetch'

export default function ChapterTitle({ href, name }: { href: string; name: string }) {
  const prefetch = usePrefetch()
  const warm = () => prefetch(href)
  return (
    <div className="chapter-title">
      <h2>
        <Link className="chapter-name" href={href} prefetch transitionTypes={['open']} onPointerEnter={warm} onTouchStart={warm} onFocus={warm}>
          {name}
        </Link>
      </h2>
      <Link className="see-trip" href={href} prefetch transitionTypes={['open']} onPointerEnter={warm} onTouchStart={warm} onFocus={warm} tabIndex={-1}>
        see trip
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M2.5 8h10M8.5 3.5 13 8l-4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    </div>
  )
}
