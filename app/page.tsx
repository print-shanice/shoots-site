import Masthead from '@/components/Masthead'
import Strip from '@/components/Strip'
import ChapterTitle from '@/components/ChapterTitle'
import { PageMark } from '@/components/Curtain'
import { isOwner } from '@/lib/auth'
import { photoProps, tripBase } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const owner = await isOwner()
  const trips = (await store.listTrips())
    .filter((t) => owner || t.visibility === 'public')
    // signed in, a trip with no public photos (shared by link only) still shows, with all its photos
    .map((trip) => {
      const open = trip.photos.filter((p) => !p.hidden)
      return { trip, photos: owner && !open.length ? trip.photos : open }
    })
    .filter((t) => t.photos.length)

  return (
    <div className="page">
      <PageMark />
      <Masthead owner={owner} />
      <main>
        {trips.map(({ trip, photos }, i) => {
          const base = tripBase(trip)
          return (
            <section className="chapter" key={trip.slug} aria-label={trip.name}>
              <div className="chapter-head" data-reveal>
                <ChapterTitle href={base} name={trip.name} />
                <span className="status">
                  {owner && trip.visibility !== 'public' && (
                    <>
                      <span className={`dot ${trip.visibility}`} aria-hidden="true" />
                      {trip.visibility}
                      {trip.places && <span aria-hidden="true">·</span>}
                    </>
                  )}
                  {trip.places}
                </span>
              </div>
              <Strip id={trip.slug} name={trip.name} first={i === 0} photos={photos.map((p) => ({ ...photoProps(trip, p, base), href: `${base}/${p.id}?from=home` }))} />
            </section>
          )
        })}
      </main>
    </div>
  )
}
