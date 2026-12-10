import { isOwner, linkUnlocked } from './auth'
import { linkFor } from './access'
import { store } from './store'
import { slugify } from './util'
import { contentType } from './images'
import type { Size } from './types'

const notFound = () => new Response('not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

/** Shared by /media and /download: checks access (public photo, the share link's photo once its
 *  password is entered, or the owner), then streams the file. Public photos are cached immutably
 *  (versioned URLs); everything else only in the private browser cache. */
export async function servePhoto(req: Request, slug: string, id: string, size: Size): Promise<Response> {
  const download = size === 'dl'
  const url = new URL(req.url)
  const token = url.searchParams.get('k') ?? undefined
  const trip = await store.getTrip(slug)
  const photo = trip?.photos.find((p) => p.id === id)
  if (!trip || !photo) return notFound()
  const found = linkFor(trip, token)
  const link = found && found.photos.includes(photo.id) && (await linkUnlocked(found)) ? found : undefined
  const openToAll = trip.visibility === 'public' && !photo.hidden
  const allowed = download ? (openToAll && trip.downloads) || !!link?.downloads : openToAll || !!link
  if (!allowed && !(await isOwner())) return notFound()

  let body: Buffer
  try {
    body = await store.image(trip, photo, size)
  } catch {
    return notFound()
  }
  const current = url.searchParams.get('v') === photo.version
  const headers: Record<string, string> = {
    'Content-Type': contentType(size),
    'Content-Length': String(body.length),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': !current
      ? 'no-cache'
      : openToAll
        ? 'public, max-age=31536000, immutable'
        : 'private, max-age=31536000, immutable',
  }
  // the Vercel CDN keeps public photos for up to a day after a visibility change
  if (current && openToAll) headers['Vercel-CDN-Cache-Control'] = 'max-age=86400'
  if (download) {
    const name = photo.id.startsWith(trip.slug) ? photo.id : `${slugify(trip.name)}-${photo.id}`
    headers['Content-Disposition'] = `attachment; filename="${name}.jpg"`
  }
  return new Response(new Uint8Array(body), { headers })
}
