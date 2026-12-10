import Link from 'next/link'
import { PageMark } from './Curtain'
import LinkForm from './LinkForm'

/** What a share link shows until its password is entered: nothing about the trip. */
export default function LinkGate({ token }: { token: string }) {
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav" aria-label="site">
        <Link href="/" prefetch className="wordmark">shoots</Link>
      </nav>
      <div className="narrow gate">
        <LinkForm token={token} />
      </div>
    </div>
  )
}
