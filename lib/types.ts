export type Visibility = 'public' | 'private'

export interface Photo {
  id: string // url-safe, unique within its trip
  file: string // file name inside the trip folder (local) or storage key stem (supabase)
  width: number
  height: number
  place: string
  hidden: boolean // left out of the public trip
  version: string // changes when the photo changes, so cached copies can live forever
  blur: string // a tiny webp as a data url, shown while the real photo loads
}

/** A share link: its own set of photos and download setting. */
export interface ShareLink {
  id: string
  token: string // the secret part of /t/<token>
  name: string
  downloads: boolean
  photos: string[] // photo ids, in trip order
  password: string // asked for before anything is shown
  expires: string // ISO time the link stops working
}

/** Plays with the trip's slideshow, for the owner and share links. */
export interface Song {
  name: string
  type: 'audio/mpeg' | 'audio/mp4'
  version: string // from the file's contents
  bytes: number
  seconds: number
  start: number // seconds into the song
}

export interface Trip {
  slug: string
  name: string
  places: string
  visibility: Visibility
  downloads: boolean // for the public trip
  photos: Photo[] // in display order; the first one is the cover
  links: ShareLink[]
  made?: boolean // created on the site rather than from a photo folder
  song?: Song
}

export interface TripPatch {
  name?: string
  places?: string
  visibility?: Visibility
  downloads?: boolean
  order?: string[]
}

export interface LinkPatch {
  name?: string
  downloads?: boolean
  password?: string
  expires?: string
}

export interface PhotoPatch {
  hidden?: boolean
  place?: string
}

/** webp widths for screens, a 1200 px jpeg for link previews, a 3000 px jpeg for downloads */
export const SIZES = ['640', '1280', '2048', '3000', 'og', 'dl'] as const
export type Size = (typeof SIZES)[number]
export const SCREEN_SIZES = [640, 1280, 2048, 3000] as const

/** Uploads: jpegs up to 50 MB. */
export const MAX_UPLOAD = 50 * 1024 * 1024
export const JPEG_NAME = /\.jpe?g$/i

/** Where the browser puts an original before it is processed (online only). */
export interface Incoming {
  /** A signed url to PUT one file to, and the key it lands at. */
  target(ext: 'jpg' | 'mp3' | 'm4a'): Promise<{ url: string; key: string }>
  take(key: string): Promise<Buffer | null>
  drop(key: string): Promise<void>
  /** Removes files left by uploads that never finished. */
  sweep(): Promise<void>
}

export interface Store {
  incoming?: Incoming
  listTrips(): Promise<Trip[]>
  /** An empty private trip; returns its slug. */
  createTrip(name: string): Promise<string>
  /** Gives an empty site-made trip without links the slug of its name; returns the slug it ends at. */
  moveTrip(slug: string, name: string): Promise<string>
  getTrip(slug: string): Promise<Trip | null>
  getTripByToken(token: string): Promise<Trip | null>
  /** Adds an uploaded jpeg at the end of the trip, hidden from everyone. Null if refused. */
  addPhoto(slug: string, fileName: string, data: Buffer): Promise<Photo | null>
  /** Removes photos for good; sync never brings them back. */
  deletePhotos(slug: string, ids: string[]): Promise<void>
  /** Removes a trip, its photos and links for good; sync never brings it back. */
  deleteTrip(slug: string): Promise<void>
  updateTrip(slug: string, patch: TripPatch): Promise<void>
  /** Saves the front page order of trips, first to last. */
  orderTrips(slugs: string[]): Promise<void>
  updatePhoto(slug: string, id: string, patch: PhotoPatch): Promise<void>
  updatePhotos(slug: string, ids: string[], patch: PhotoPatch): Promise<void>
  createLink(slug: string, name: string): Promise<ShareLink | null>
  updateLink(slug: string, id: string, patch: LinkPatch): Promise<void>
  setLinkPhotos(slug: string, id: string, ids: string[], included: boolean): Promise<void>
  deleteLink(slug: string, id: string): Promise<void>
  image(trip: Trip, photo: Photo, size: Size): Promise<Buffer>
  /** Sets the trip's song from an uploaded file, in place of any other. Null if refused. */
  addSong(slug: string, fileName: string, seconds: number, data: Buffer): Promise<Song | null>
  setSongStart(slug: string, start: number): Promise<void>
  removeSong(slug: string): Promise<void>
  /** Bytes from..to of the song, both included. */
  songPart(trip: Trip, from: number, to: number): Promise<Buffer>
}
