import { isOwner, linkUnlocked } from './auth'
import { linkFor } from './access'
import { store } from './store'
import { slugify } from './util'
import { contentType } from './images'
import { byteRange } from './song'
import type { Size, Trip } from './types'

const notFound = () => new Response('not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

// Vercel functions return at most 4.5 MB; players ask again for the rest
const SONG_PART = 2 * 1024 * 1024

/** The link a token opens, once its password is entered. */
async function openedLink(trip: Trip, token: string | null) {
  const link = linkFor(trip, token ?? undefined)
  return link && (await linkUnlocked(link)) ? link : undefined
}

/** Shared by /media and /download: checks access (public photo, the share link's photo once its
 *  password is entered, or the owner), then streams the file. Public photos are cached immutably
 *  (versioned URLs); everything else only in the private browser cache. */
export async function servePhoto(req: Request, slug: string, id: string, size: Size): Promise<Response> {
  const download = size === 'dl'
  const url = new URL(req.url)
  const trip = await store.getTrip(slug)
  const photo = trip?.photos.find((p) => p.id === id)
  if (!trip || !photo) return notFound()
  const opened = await openedLink(trip, url.searchParams.get('k'))
  const link = opened?.photos.includes(photo.id) ? opened : undefined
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

/** A trip's song, whole or in parts (Safari only plays audio it can ask for in ranges). For the owner
 *  and opened share links; a public trip doesn't make its song public. */
export async function serveSong(req: Request, slug: string): Promise<Response> {
  const url = new URL(req.url)
  const trip = await store.getTrip(slug)
  if (!trip?.song) return notFound()
  if (!(await openedLink(trip, url.searchParams.get('k'))) && !(await isOwner())) return notFound()

  const { type, version, bytes } = trip.song
  const range = byteRange(req.headers.get('range'), bytes, SONG_PART)
  if (!range) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${bytes}`, 'Cache-Control': 'no-store' } })
  const { from, to } = range === 'all' ? { from: 0, to: bytes - 1 } : range

  let body: Buffer
  try {
    body = await store.songPart(trip, from, to)
  } catch {
    return notFound()
  }
  return new Response(new Uint8Array(body), {
    status: range === 'all' ? 200 : 206,
    headers: {
      'Content-Type': type,
      'Content-Length': String(body.length),
      'Accept-Ranges': 'bytes',
      ...(range !== 'all' && { 'Content-Range': `bytes ${from}-${to}/${bytes}` }),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': url.searchParams.get('v') === version ? 'private, max-age=31536000, immutable' : 'no-cache',
    },
  })
}
