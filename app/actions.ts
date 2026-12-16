'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { endSession, isOwner, noteFailure, passwordMatches, signInAllowed, startSession, unlockLink } from '@/lib/auth'
import { linkFor } from '@/lib/access'
import { store } from '@/lib/store'
import { JPEG_NAME, MAX_UPLOAD, type Visibility } from '@/lib/types'
import { MAX_SONG, SONG_FILE, validSeconds } from '@/lib/song'
import { moved, type Side } from '@/lib/order'
import { newPassword, safeEqual } from '@/lib/util'
import { extendedEnd } from '@/lib/ends'

async function mustOwn() {
  if (!(await isOwner())) throw new Error('sign in first')
}

function refresh() {
  revalidatePath('/', 'layout')
}

const validIds = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.length <= 5000 && ids.every((id) => typeof id === 'string')

export async function signIn(_prev: string | null, form: FormData): Promise<string | null> {
  const { ok, key } = await signInAllowed()
  if (!ok) return 'too many tries. wait 15 minutes'
  const pw = String(form.get('password') ?? '').slice(0, 200)
  if (!passwordMatches(pw)) {
    noteFailure(key)
    await new Promise((r) => setTimeout(r, 600))
    return 'wrong password, try again'
  }
  await startSession()
  redirect('/')
}

/** Share link password. Case, spaces and stray dashes are forgiven: phones capitalise the first letter. */
export async function openLink(token: string, _prev: string | null, form: FormData): Promise<string | null> {
  const { ok, key } = await signInAllowed('link:')
  if (!ok) return 'too many tries. wait 15 minutes'
  const trip = typeof token === 'string' ? await store.getTripByToken(token) : null
  const link = trip ? linkFor(trip, token) : undefined
  const pw = String(form.get('password') ?? '').slice(0, 200).trim().toLowerCase().split(/[\s-]+/).join('-')
  if (!link || !link.password || !safeEqual(pw, link.password)) {
    noteFailure(key)
    await new Promise((r) => setTimeout(r, 600))
    return 'wrong password'
  }
  await unlockLink(link)
  return null
}

export async function signOut() {
  await endSession()
  redirect('/')
}

export async function setVisibility(slug: string, visibility: Visibility) {
  await mustOwn()
  if (!['public', 'private'].includes(visibility)) return
  await store.updateTrip(slug, { visibility })
  refresh()
}

export async function setDownloads(slug: string, downloads: boolean) {
  await mustOwn()
  await store.updateTrip(slug, { downloads: downloads === true })
  refresh()
}

export async function setPlaces(slug: string, places: string) {
  await mustOwn()
  await store.updateTrip(slug, { places: String(places).slice(0, 200) })
  refresh()
}

/** Returns the trip's slug afterwards: an empty trip made on the site takes the slug of its name. */
export async function renameTrip(slug: string, name: string): Promise<string> {
  await mustOwn()
  const clean = String(name).replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!clean) return slug
  await store.updateTrip(slug, { name: clean })
  const now = await store.moveTrip(slug, clean)
  refresh()
  return now
}

export async function createTrip(): Promise<string> {
  await mustOwn()
  const slug = await store.createTrip('new trip')
  refresh()
  return slug
}

export async function deleteTrip(slug: string) {
  await mustOwn()
  if (typeof slug !== 'string') return
  await store.deleteTrip(slug)
  refresh()
}

export async function deletePhotos(slug: string, ids: string[]) {
  await mustOwn()
  if (!validIds(ids)) return
  await store.deletePhotos(slug, ids)
  refresh()
}

const INCOMING = /^_incoming\/[0-9a-f-]{36}\.jpg$/
const validName = (name: unknown): name is string => typeof name === 'string' && name.length <= 200 && JPEG_NAME.test(name)

/** Where to send one photo: a signed storage url online, the upload route locally. */
export async function startUpload(slug: string, name: string, size: number): Promise<{ url: string; key: string } | null> {
  await mustOwn()
  if (!validName(name) || typeof size !== 'number' || !(size > 0 && size <= MAX_UPLOAD)) return null
  if (!(await store.getTrip(slug))) return null
  if (store.incoming) return store.incoming.target('jpg')
  return { url: `/api/upload/${encodeURIComponent(slug)}?name=${encodeURIComponent(name)}`, key: '' }
}

/** Online: makes the sizes from an uploaded original, then removes the original. Returns the photo's id. */
export async function finishUpload(slug: string, key: string, name: string): Promise<string | null> {
  await mustOwn()
  const incoming = store.incoming
  if (!incoming || typeof key !== 'string' || !INCOMING.test(key) || !validName(name)) return null
  try {
    const data = await incoming.take(key)
    const photo = data && (await store.addPhoto(slug, name, data))
    refresh()
    return photo ? photo.id : null
  } finally {
    await incoming.drop(key)
  }
}

const INCOMING_SONG = /^_incoming\/[0-9a-f-]{36}\.(mp3|m4a)$/
const validSong = (name: unknown): name is string => typeof name === 'string' && name.length <= 200 && SONG_FILE.test(name)

/** Where to send a trip's song: a signed storage url online, the song route locally. */
export async function startSong(slug: string, name: string, size: number): Promise<{ url: string; key: string } | null> {
  await mustOwn()
  if (!validSong(name) || typeof size !== 'number' || !(size > 0 && size <= MAX_SONG)) return null
  if (!(await store.getTrip(slug))) return null
  if (store.incoming) return store.incoming.target(name.toLowerCase().endsWith('.m4a') ? 'm4a' : 'mp3')
  return { url: `/song/${encodeURIComponent(slug)}?name=${encodeURIComponent(name)}`, key: '' }
}

/** Online: moves an uploaded song to its trip. False if refused. */
export async function finishSong(slug: string, key: string, name: string, seconds: number): Promise<boolean> {
  await mustOwn()
  const incoming = store.incoming
  if (!incoming || typeof key !== 'string' || !INCOMING_SONG.test(key) || !validSong(name) || !validSeconds(seconds)) return false
  try {
    const data = await incoming.take(key)
    const song = data && data.length <= MAX_SONG && (await store.addSong(slug, name, seconds, data))
    refresh()
    return !!song
  } finally {
    await incoming.drop(key)
  }
}

export async function setSongStart(slug: string, start: number) {
  await mustOwn()
  if (typeof start !== 'number') return
  await store.setSongStart(slug, start)
  refresh()
}

export async function removeSong(slug: string) {
  await mustOwn()
  await store.removeSong(slug)
  refresh()
}

/** Front page order. Trips missing from the list (made meanwhile) stay first. */
export async function orderTrips(slugs: string[]) {
  await mustOwn()
  if (!validIds(slugs)) return
  const all = (await store.listTrips()).map((t) => t.slug)
  const order = [...new Set(slugs.filter((s) => all.includes(s)))]
  await store.orderTrips([...all.filter((s) => !order.includes(s)), ...order])
  refresh()
}

export async function setOrder(slug: string, order: string[]) {
  await mustOwn()
  if (!validIds(order)) return
  await store.updateTrip(slug, { order })
  refresh()
}

/** Moves one photo next to another. Every other photo, hidden ones included, keeps its place. */
export async function movePhoto(slug: string, id: string, beside: string, side: Side) {
  await mustOwn()
  const trip = await store.getTrip(slug)
  const ids = trip?.photos.map((p) => p.id) ?? []
  if (id === beside || !ids.includes(id) || !ids.includes(beside)) return
  await store.updateTrip(slug, { order: moved(ids, id, beside, side === 'after' ? 'after' : 'before') })
  refresh()
}

export async function setHidden(slug: string, id: string, hidden: boolean) {
  await mustOwn()
  await store.updatePhoto(slug, id, { hidden: hidden === true })
  refresh()
}

export async function setHiddenMany(slug: string, ids: string[], hidden: boolean) {
  await mustOwn()
  if (!validIds(ids)) return
  await store.updatePhotos(slug, ids, { hidden: hidden === true })
  refresh()
}

const MAX_LINKS = 50

/** Makes an empty link named "new link" (or "new link 2", …) and returns its id. */
export async function createLink(slug: string): Promise<string | null> {
  await mustOwn()
  const trip = await store.getTrip(slug)
  if (!trip || trip.links.length >= MAX_LINKS) return null
  const names = new Set(trip.links.map((l) => l.name))
  let name = 'new link'
  for (let n = 2; names.has(name); n++) name = `new link ${n}`
  const link = await store.createLink(slug, name)
  refresh()
  return link?.id ?? null
}

export async function renameLink(slug: string, id: string, name: string) {
  await mustOwn()
  const clean = String(name).trim().slice(0, 60)
  if (!clean) return
  await store.updateLink(slug, id, { name: clean })
  refresh()
}

export async function setLinkDownloads(slug: string, id: string, downloads: boolean) {
  await mustOwn()
  await store.updateLink(slug, id, { downloads: downloads === true })
  refresh()
}

export async function setLinkPhotos(slug: string, id: string, ids: string[], included: boolean) {
  await mustOwn()
  if (!validIds(ids)) return
  const trip = await store.getTrip(slug)
  if (!trip) return
  const known = new Set(trip.photos.map((p) => p.id))
  await store.setLinkPhotos(slug, id, ids.filter((p) => known.has(p)), included === true)
  refresh()
}

/** Everyone who entered the old password is asked for the new one. */
export async function newLinkPassword(slug: string, id: string) {
  await mustOwn()
  await store.updateLink(slug, id, { password: newPassword() })
  refresh()
}

export async function extendLink(slug: string, id: string) {
  await mustOwn()
  const link = (await store.getTrip(slug))?.links.find((l) => l.id === id)
  if (!link) return
  await store.updateLink(slug, id, { expires: extendedEnd(link.expires) })
  refresh()
}

export async function deleteLink(slug: string, id: string) {
  await mustOwn()
  await store.deleteLink(slug, id)
  refresh()
}

export async function makeCover(slug: string, id: string) {
  await mustOwn()
  const trip = await store.getTrip(slug)
  if (!trip || !trip.photos.some((p) => p.id === id)) return
  await store.updateTrip(slug, { order: [id, ...trip.photos.map((p) => p.id).filter((x) => x !== id)] })
  refresh()
}

export async function setPhotoPlace(slug: string, id: string, place: string) {
  await mustOwn()
  await store.updatePhoto(slug, id, { place: String(place).slice(0, 120) })
  refresh()
}
