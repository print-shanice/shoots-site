import Link from 'next/link'
import { PageMark } from '@/components/Curtain'
import { site } from '@/site.config'

export const metadata = { title: 'contact' }

const Arrow = () => (
  <svg className="contact-arrow" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M4 12 12 4M5.5 4H12v6.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export default function Contact() {
  const rows = [
    { label: 'email', value: site.email || '[your email]', href: site.email ? `mailto:${site.email}` : '' },
    ...site.links.filter((l) => l.href),
  ]
  return (
    <div className="page contact-page">
      <PageMark />
      <nav className="topnav"><Link href="/" prefetch transitionTypes={['back']}>← shoots</Link></nav>
      <main className="contact">
        <h1 data-reveal>write to me</h1>
        <ul className="contact-list">
          {rows.map((r, i) => (
            <li key={r.label} data-reveal style={{ ['--i' as string]: i + 1 }}>
              {r.href ? (
                <a href={r.href} target={r.href.startsWith('mailto:') ? undefined : '_blank'} rel="noopener noreferrer">
                  <span className="contact-label">{r.label}</span>
                  <span className="contact-value">{r.value || r.label}</span>
                  <Arrow />
                </a>
              ) : (
                <span className="contact-row empty">
                  <span className="contact-label">{r.label}</span>
                  <span className="contact-value">{r.value}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
