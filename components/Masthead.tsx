import Link from 'next/link'
import { signOut } from '@/app/actions'
import NewTrip from './NewTrip'

export default function Masthead({ owner }: { owner: boolean }) {
  return (
    <header className="mast" data-reveal>
      <h1>
        <Link href="/" aria-label="shoots">
          {'shoots'.split('').map((c, i) => (
            <span key={i} aria-hidden="true" style={{ ['--i' as string]: i }}>{c}</span>
          ))}
        </Link>
      </h1>
      <nav className="nav" aria-label="site">
        {owner && <NewTrip />}
        <Link href="/contact" prefetch>contact</Link>
        {owner && (
          <form action={signOut}>
            <button className="text-btn" type="submit">sign out</button>
          </form>
        )}
      </nav>
    </header>
  )
}
