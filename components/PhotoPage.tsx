import { notFound } from 'next/navigation'
import PhotoView from './PhotoView'
import { canDownload, downloadHref, mediaSrc, photoProps, shownPhotos, tripBase, type ViewProps } from '@/lib/access'
import type { Trip } from '@/lib/types'

export default function PhotoPage({ trip, id, owner: signedIn, token, fromHome = false }: { trip: Trip; id: string; owner: boolean; token?: string; fromHome?: boolean }) {
  const owner = signedIn && !token
  const shown = shownPhotos(trip, { owner, token })
  if (!shown.some((p) => p.id === id)) notFound()
  const base = tripBase(trip, token)
  const downloads = canDownload(trip, { owner, token })
  // opened from the home page: back and prev/next stay in that context
  const q = fromHome && !token ? '?from=home' : ''
  const photos: ViewProps[] = shown.map((p) => ({
    ...photoProps(trip, p, base, token),
    href: `${base}/${p.id}${q}`,
    under: mediaSrc(trip, p, '1280', token),
    download: downloads && (token || !p.hidden) ? downloadHref(trip, p, token) : null,
  }))
  return <PhotoView slug={trip.slug} name={trip.name} photos={photos} id={id} back={q ? '/' : base} backLabel={q ? 'shoots' : trip.name} editable={owner} />
}
