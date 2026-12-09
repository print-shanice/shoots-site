import type { Photo, Size, Trip } from './types'
import { SCREEN_SIZES } from './types'
import { safeEqual } from './util'

export interface Viewer { owner: boolean; token?: string }

export function canSee(trip: Trip, v: Viewer): boolean {
  if (v.owner || trip.visibility === 'public') return true
  return trip.visibility === 'link' && !!v.token && safeEqual(v.token, trip.token)
}

export function shownPhotos(trip: Trip, v: Viewer): Photo[] {
  return v.owner ? trip.photos : trip.photos.filter((p) => !p.hidden)
}

/** Base path for a trip: /trip/<slug>, or /t/<token> for share links. */
export function tripBase(trip: Trip, shared: boolean): string {
  return shared ? `/t/${trip.token}` : `/trip/${trip.slug}`
}

/** Versioned URL, so a changed photo gets a new address and copies can be cached immutably. */
export function mediaSrc(trip: Trip, photo: Photo, size: Size, shared: boolean): string {
  return `/media/${trip.slug}/${photo.id}/${size}?v=${photo.version}` + (shared ? `&k=${trip.token}` : '')
}

/** srcset with each size's actual pixel width. */
export function srcSet(trip: Trip, photo: Photo, shared: boolean): string {
  const long = Math.max(photo.width, photo.height)
  const used = SCREEN_SIZES.filter((s, i) => i === 0 || SCREEN_SIZES[i - 1] < long)
  return used
    .map((s) => `${mediaSrc(trip, photo, String(s) as Size, shared)} ${Math.round((photo.width * Math.min(s, long)) / long)}w`)
    .join(', ')
}

export function downloadHref(trip: Trip, photo: Photo, shared: boolean): string {
  return `/download/${trip.slug}/${photo.id}?v=${photo.version}` + (shared ? `&k=${trip.token}` : '')
}

/** Props a client component needs to render one photo. */
export interface PhotoProps { id: string; href: string; src: string; srcSet: string; width: number; height: number; blur: string; hidden: boolean; vt: string }

export function photoProps(trip: Trip, p: Photo, base: string, shared: boolean): PhotoProps {
  return {
    id: p.id,
    href: `${base}/${p.id}`,
    src: mediaSrc(trip, p, '1280', shared),
    srcSet: srcSet(trip, p, shared),
    width: p.width,
    height: p.height,
    blur: p.blur,
    hidden: p.hidden,
    vt: `p-${trip.slug}-${p.id}`,
  }
}
