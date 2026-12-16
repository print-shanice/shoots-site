import Link from 'next/link'
import Rows from './Rows'
import Audiences from './Audiences'
import { PageMark } from './Curtain'
import DownloadAll from './DownloadAll'
import OwnerTitle from './OwnerTitle'
import Play from './Slideshow'
import { canDownload, downloadHref, photoProps, shownPhotos, songFor, tripBase } from '@/lib/access'
import { readable } from '@/lib/song'
import type { Trip } from '@/lib/types'

/** Trip page, rendered at /trip/<slug> and at /t/<token> for share links. */
export default function TripView({ trip, owner: signedIn, token }: { trip: Trip; owner: boolean; token?: string }) {
  // share links always render the visitor view
  const owner = signedIn && !token
  const base = tripBase(trip, token)
  const photos = shownPhotos(trip, { owner, token })
  // what visitors of this page may download, named like single downloads
  const files = canDownload(trip, { owner, token })
    ? photos.filter((p) => token || !p.hidden).map((p) => ({ href: downloadHref(trip, p, token), name: `${p.id.startsWith(trip.slug) ? p.id : `${trip.slug}-${p.id}`}.jpg` }))
    : []
  const props = photos.map((p) => photoProps(trip, p, base, token))
  const song = songFor(trip, { owner, token })
  return (
    <div className="page">
      <PageMark />
      <nav className="topnav" aria-label="site">
        {token ? <Link href="/" prefetch className="wordmark">shoots</Link> : <Link href="/" prefetch transitionTypes={['back']}>← shoots</Link>}
        <span className="topnav-end">
          {files.length > 0 && <DownloadAll files={files} name={trip.slug} />}
          {!token && !owner && <Link href="/contact" prefetch>contact</Link>}
        </span>
      </nav>
      {owner ? (
        <Audiences slug={trip.slug} name={trip.name} title={<OwnerTitle slug={trip.slug} name={trip.name} places={trip.places} photos={props} song={song} songName={trip.song && readable(trip.song.name)} />} photos={props} visibility={trip.visibility} downloads={trip.downloads} links={trip.links} />
      ) : (
        <>
          <header className="trip-head" data-reveal>
            <div className="trip-title">
              <div className="trip-name">
                <h1>{trip.name}</h1>
                <Play name={trip.name} photos={props} song={song} />
              </div>
              {trip.places && <p className="grey">{trip.places}</p>}
            </div>
          </header>
          <Rows slug={trip.slug} photos={props} />
        </>
      )}
    </div>
  )
}
