import Masthead from '@/components/Masthead'
import Strip from '@/components/Strip'
import ChapterTitle from '@/components/ChapterTitle'
import { OrderProvider, OrderView } from '@/components/TripOrder'
import { PageMark } from '@/components/Curtain'
import Cover from '@/components/Cover'
import { isOwner } from '@/lib/auth'
import type { Metadata } from 'next'
import { coverFor, homePreview, photoProps, tripBase } from '@/lib/access'
import { store } from '@/lib/store'
import { site } from '@/site.config'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const preview = homePreview(await store.listTrips(), process.env.SHOOTS_COVER ?? site.cover.photo)
  return { openGraph: { title: site.name, description: site.description, images: preview ? [preview] : [] } }
}

export default async function Home() {
  const owner = await isOwner()
  const all = await store.listTrips()
  const cover = coverFor(all, process.env.SHOOTS_COVER ?? site.cover.photo)
  const trips = all
    .filter((t) => owner || t.visibility === 'public')
    // signed in, a trip with no public photos (shared by link only) still shows, with all its photos
    .map((trip) => {
      const open = trip.photos.filter((p) => !p.hidden)
      return { trip, photos: owner && !open.length ? trip.photos : open }
    })
    // an empty trip shows only to the owner, without a strip
    .filter((t) => t.photos.length || owner)

  const strips = trips.filter((t) => t.photos.length).map((t) => t.trip)

  const order = owner && trips.length > 1
    ? trips.map(({ trip }) => ({ slug: trip.slug, name: trip.name, visibility: trip.visibility, places: trip.places }))
    : null

  const content = (
    <OrderProvider>
      <Masthead owner={owner} order={!!order} />
      <main>
        <OrderView trips={order}>
          {trips.map(({ trip, photos }) => {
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
                {photos.length > 0 && <Strip order={owner} id={trip.slug} name={trip.name} rank={strips.indexOf(trip)} photos={photos.map((p) => ({ ...photoProps(trip, p, base), href: `${base}/${p.id}?from=home` }))} />}
              </section>
            )
          })}
        </OrderView>
      </main>
    </OrderProvider>
  )

  return (
    <div className={cover ? 'page has-cover' : 'page'}>
      <PageMark />
      {cover ? (
        <>
          <Cover {...cover} focus={site.cover.focus} />
          <div className="cover-sheet">{content}</div>
        </>
      ) : content}
    </div>
  )
}
