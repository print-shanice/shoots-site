import type { Photo, ShareLink, Size, Trip } from './types'
import { SCREEN_SIZES } from './types'
import { safeEqual } from './util'
import { linkEnded } from './ends'

export interface Viewer { owner: boolean; token?: string }

/** The link a token opens. Links stop working once they end. */
export function linkFor(trip: Trip, token: string | undefined): ShareLink | undefined {
  if (!token) return undefined
  return trip.links.find((l) => safeEqual(l.token, token) && !linkEnded(l.expires))
}

export function canSee(trip: Trip, v: Viewer): boolean {
  return v.owner || trip.visibility === 'public' || !!linkFor(trip, v.token)
}

/** Owner: every photo. Link: the link's photos. Anyone else: the public ones. */
export function shownPhotos(trip: Trip, v: Viewer): Photo[] {
  if (v.owner) return trip.photos
  const link = linkFor(trip, v.token)
  if (link) {
    const ids = new Set(link.photos)
    return trip.photos.filter((p) => ids.has(p.id))
  }
  return trip.photos.filter((p) => !p.hidden)
}

/** Whether a page offers downloads: the link's setting for link holders, the trip's otherwise. */
export function canDownload(trip: Trip, v: Viewer): boolean {
  return linkFor(trip, v.token)?.downloads ?? trip.downloads
}

/** Base path for a trip: /trip/<slug>, or /t/<token> for share links. */
export function tripBase(trip: Trip, token?: string): string {
  return token ? `/t/${token}` : `/trip/${trip.slug}`
}

/** Versioned URL, so a changed photo gets a new address and copies can be cached immutably. */
export function mediaSrc(trip: Trip, photo: Photo, size: Size, token?: string): string {
  return `/media/${trip.slug}/${photo.id}/${size}?v=${photo.version}` + (token ? `&k=${token}` : '')
}

/** srcset with each size's actual pixel width. */
export function srcSet(trip: Trip, photo: Photo, token?: string): string {
  const long = Math.max(photo.width, photo.height)
  const used = SCREEN_SIZES.filter((s, i) => i === 0 || SCREEN_SIZES[i - 1] < long)
  return used
    .map((s) => `${mediaSrc(trip, photo, String(s) as Size, token)} ${Math.round((photo.width * Math.min(s, long)) / long)}w`)
    .join(', ')
}

export function downloadHref(trip: Trip, photo: Photo, token?: string): string {
  return `/download/${trip.slug}/${photo.id}?v=${photo.version}` + (token ? `&k=${token}` : '')
}

export interface SongProps { src: string; seconds: number; start: number }

/** The song a viewer hears with the slideshow: the owner and share links only. */
export function songFor(trip: Trip, v: Viewer): SongProps | undefined {
  if (!trip.song || !(v.owner || linkFor(trip, v.token))) return undefined
  const { version, seconds, start } = trip.song
  return { src: `/song/${trip.slug}?v=${version}` + (v.token ? `&k=${v.token}` : ''), seconds, start }
}

/** Props a client component needs to render one photo. */
export interface PhotoProps { id: string; href: string; src: string; srcSet: string; width: number; height: number; blur: string; hidden: boolean; vt: string; place: string }

export function photoProps(trip: Trip, p: Photo, base: string, token?: string): PhotoProps {
  return {
    id: p.id,
    href: `${base}/${p.id}`,
    src: mediaSrc(trip, p, '1280', token),
    srcSet: srcSet(trip, p, token),
    width: p.width,
    height: p.height,
    blur: p.blur,
    hidden: p.hidden,
    vt: `p-${trip.slug}-${p.id}`,
    place: p.place,
  }
}

/** A photo as the photo page shows it, `under` while the full one loads. */
export interface ViewProps extends PhotoProps { under: string; download: string | null }

export interface CoverProps { src: string; srcSet: string; width: number; height: number; href: string; text: string }

/** The front page's opening photo, `<trip slug>/<photo id>`: only a public photo of a public trip. */
export function coverFor(trips: Trip[], ref: string): CoverProps | undefined {
  const [slug, id] = ref.split('/')
  const trip = trips.find((t) => t.slug === slug && t.visibility === 'public')
  const p = trip?.photos.find((x) => x.id === id && !x.hidden)
  if (!trip || !p) return undefined
  return {
    src: mediaSrc(trip, p, '2048'),
    srcSet: srcSet(trip, p),
    width: p.width,
    height: p.height,
    href: tripBase(trip),
    text: [p.place, trip.name].filter(Boolean).join(' · '),
  }
}

/** Long edge of the og size, in step with VARIANTS in lib/images.ts. */
export const PREVIEW_EDGE = 1200

export interface Preview { url: string; width: number; height: number }

/** A photo's link-preview image: only for a public photo of a public trip, since previews are fetched without cookies. */
export function previewOf(trip: Trip | undefined, p: Photo | undefined): Preview | undefined {
  if (!trip || !p || trip.visibility !== 'public' || p.hidden) return undefined
  const scale = Math.min(1, PREVIEW_EDGE / Math.max(p.width, p.height))
  return { url: mediaSrc(trip, p, 'og'), width: Math.round(p.width * scale), height: Math.round(p.height * scale) }
}

/** The front page's preview: the cover photo (`<trip slug>/<photo id>`), or else the first public photo of the first public trip. */
export function homePreview(trips: Trip[], ref: string): Preview | undefined {
  const [slug, id] = ref.split('/')
  const cover = trips.find((t) => t.slug === slug)
  const own = previewOf(cover, cover?.photos.find((x) => x.id === id))
  if (own) return own
  for (const t of trips) {
    const first = previewOf(t, t.photos.find((x) => !x.hidden))
    if (first) return first
  }
  return undefined
}
