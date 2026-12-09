import Link from 'next/link'
import { PageMark } from '@/components/Curtain'

export default function NotFound() {
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav"><Link href="/" prefetch>← shoots</Link></nav>
      <div className="narrow">
        <h1>nothing here</h1>
        <p className="grey">this page doesn&apos;t exist, or its link has changed.</p>
      </div>
    </div>
  )
}
