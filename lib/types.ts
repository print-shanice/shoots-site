export type Visibility = 'public' | 'link' | 'private'

export interface Photo {
  id: string // url-safe, unique within its trip
  file: string // file name inside the trip folder (local) or storage key stem (supabase)
  width: number
  height: number
  place: string
  hidden: boolean
  version: string // changes when the photo changes, so cached copies can live forever
  blur: string // a tiny webp as a data url, shown while the real photo loads
}

export interface Trip {
  slug: string
  name: string
  places: string
  visibility: Visibility
  token: string // the secret part of the share link
  downloads: boolean
  photos: Photo[] // in display order; the first one is the cover
}

export interface TripPatch {
  places?: string
  visibility?: Visibility
  downloads?: boolean
  order?: string[]
  newToken?: boolean
}

export interface PhotoPatch {
  hidden?: boolean
  place?: string
}

/** webp widths for screens, a 1200 px jpeg for link previews, a 3000 px jpeg for downloads */
export const SIZES = ['640', '1280', '2048', '3000', 'og', 'dl'] as const
export type Size = (typeof SIZES)[number]
export const SCREEN_SIZES = [640, 1280, 2048, 3000] as const

export interface Store {
  listTrips(): Promise<Trip[]>
  getTrip(slug: string): Promise<Trip | null>
  getTripByToken(token: string): Promise<Trip | null>
  updateTrip(slug: string, patch: TripPatch): Promise<void>
  updatePhoto(slug: string, id: string, patch: PhotoPatch): Promise<void>
  updatePhotos(slug: string, ids: string[], patch: PhotoPatch): Promise<void>
  image(trip: Trip, photo: Photo, size: Size): Promise<Buffer>
}
