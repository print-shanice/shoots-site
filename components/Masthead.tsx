import Link from 'next/link'
import { signOut } from '@/app/actions'
import NewTrip from './NewTrip'
import { OrderButton } from './TripOrder'

export default function Masthead({ owner, order = false }: { owner: boolean; order?: boolean }) {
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
        {order && <OrderButton />}
        <Link href="/contact" prefetch className={owner ? 'not-phone' : undefined}>contact</Link>
        {owner && (
          <form action={signOut}>
            <button className="text-btn" type="submit">sign out</button>
          </form>
        )}
      </nav>
    </header>
  )
}
