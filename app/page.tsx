import Masthead from '@/components/Masthead'
import Strip from '@/components/Strip'
import ChapterTitle from '@/components/ChapterTitle'
import { PageMark } from '@/components/Curtain'
import { isOwner } from '@/lib/auth'
import { photoProps, tripBase } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

const label = { public: '', link: 'link only', private: 'private' } as const

export default async function Home() {
  const owner = await isOwner()
  const trips = (await store.listTrips())
    .filter((t) => owner || t.visibility === 'public')
    .map((trip) => ({ trip, photos: trip.photos.filter((p) => !p.hidden) }))
    .filter((t) => t.photos.length)

  return (
    <div className="page">
      <PageMark />
      <Masthead owner={owner} />
      <main>
        {trips.map(({ trip, photos }, i) => {
          const base = tripBase(trip, false)
          return (
            <section className="chapter" key={trip.slug} aria-label={trip.name}>
              <div className="chapter-head" data-reveal>
                <ChapterTitle href={base} name={trip.name} />
                <span className="status">
                  {owner && trip.visibility !== 'public' && (
                    <>
                      <span className={`dot ${trip.visibility}`} aria-hidden="true" />
                      {label[trip.visibility]}
                      {trip.places && <span aria-hidden="true">·</span>}
                    </>
                  )}
                  {trip.places}
                </span>
              </div>
              <Strip id={trip.slug} name={trip.name} first={i === 0} photos={photos.map((p) => ({ ...photoProps(trip, p, base, false), href: `${base}/${p.id}?from=home` }))} />
            </section>
          )
        })}
      </main>
    </div>
  )
}
