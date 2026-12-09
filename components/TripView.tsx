import Link from 'next/link'
import Rows from './Rows'
import { PageMark } from './Curtain'
import DownloadAll from './DownloadAll'
import { PlacesInput, TripControls } from './TripControls'
import { downloadHref, photoProps, shownPhotos, tripBase } from '@/lib/access'
import type { Trip } from '@/lib/types'

/** Trip page, rendered at /trip/<slug> and at /t/<token> for share links. */
export default function TripView({ trip, owner: signedIn, shared }: { trip: Trip; owner: boolean; shared: boolean }) {
  // share links always render the visitor view
  const owner = signedIn && !shared
  const base = tripBase(trip, shared)
  const photos = shownPhotos(trip, { owner })
  const hidden = photos.filter((p) => p.hidden).length
  // only publicly visible photos, named like single downloads
  const files = trip.downloads
    ? photos.filter((p) => !p.hidden).map((p) => ({ href: downloadHref(trip, p, shared), name: `${p.id.startsWith(trip.slug) ? p.id : `${trip.slug}-${p.id}`}.jpg` }))
    : []
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav" aria-label="site">
        {shared ? <span className="wordmark">shoots</span> : <Link href="/" prefetch transitionTypes={['back']}>← shoots</Link>}
        <span className="topnav-end">
          {files.length > 0 && <DownloadAll files={files} name={trip.slug} />}
          {!shared && <Link href="/contact" prefetch>contact</Link>}
        </span>
      </nav>
      <header className="trip-head" data-reveal>
        <div className="trip-title">
          <h1>{trip.name}</h1>
          {owner ? <PlacesInput slug={trip.slug} places={trip.places} /> : trip.places && <p className="grey">{trip.places}</p>}
        </div>
        {owner && <TripControls slug={trip.slug} visibility={trip.visibility} token={trip.token} downloads={trip.downloads} />}
      </header>
      {owner && <p className="owner-note">{photos.length} photos{hidden ? `, ${hidden} hidden` : ''}</p>}
      <Rows slug={trip.slug} owner={owner} photos={photos.map((p) => photoProps(trip, p, base, shared))} />
    </div>
  )
}
