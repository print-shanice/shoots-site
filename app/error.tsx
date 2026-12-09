'use client'

import Link from 'next/link'
import { PageMark } from '@/components/Curtain'

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav"><Link href="/">← shoots</Link></nav>
      <div className="narrow">
        <h1>something broke</h1>
        <p className="grey">the page couldn&apos;t load. try again, or go back to the front page.</p>
        <button className="fill-btn" type="button" onClick={reset} style={{ alignSelf: 'flex-start' }}>try again</button>
      </div>
    </div>
  )
}
