import { notFound } from 'next/navigation'
import PhotoView from './PhotoView'
import { canDownload, downloadHref, mediaSrc, photoProps, shownPhotos, tripBase } from '@/lib/access'
import type { Trip } from '@/lib/types'

export default function PhotoPage({ trip, id, owner: signedIn, token, fromHome = false }: { trip: Trip; id: string; owner: boolean; token?: string; fromHome?: boolean }) {
  const owner = signedIn && !token
  const photos = shownPhotos(trip, { owner, token })
  const i = photos.findIndex((p) => p.id === id)
  if (i < 0) notFound()
  const base = tripBase(trip, token)
  const p = photos[i]
  const prev = photos[i - 1]
  const next = photos[i + 1]
  // opened from the home page: back and prev/next stay in that context
  const q = fromHome && !token ? '?from=home' : ''
  const step = (n: typeof p | undefined) => (n ? { ...photoProps(trip, n, base, token), href: `${base}/${n.id}${q}` } : null)
  return (
    <PhotoView
      slug={trip.slug}
      photo={photoProps(trip, p, base, token)}
      under={mediaSrc(trip, p, '1280', token)}
      alt={p.place ? `${trip.name}, ${p.place}` : trip.name}
      back={q ? '/' : base}
      backLabel={q ? 'shoots' : trip.name}
      prev={step(prev)}
      next={step(next)}
      position={i + 1}
      total={photos.length}
      place={p.place}
      editable={owner}
      download={canDownload(trip, { owner, token }) && (token || !p.hidden) ? downloadHref(trip, p, token) : null}
    />
  )
}
