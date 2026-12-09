'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { endSession, isOwner, noteFailure, passwordMatches, signInAllowed, startSession } from '@/lib/auth'
import { store } from '@/lib/store'
import type { Visibility } from '@/lib/types'

async function mustOwn() {
  if (!(await isOwner())) throw new Error('sign in first')
}

function refresh() {
  revalidatePath('/', 'layout')
}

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

export async function signOut() {
  await endSession()
  redirect('/')
}

export async function setVisibility(slug: string, visibility: Visibility) {
  await mustOwn()
  if (!['public', 'link', 'private'].includes(visibility)) return
  await store.updateTrip(slug, { visibility })
  refresh()
}

export async function newLink(slug: string) {
  await mustOwn()
  await store.updateTrip(slug, { newToken: true })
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

export async function setOrder(slug: string, order: string[]) {
  await mustOwn()
  if (!Array.isArray(order) || order.length > 5000 || order.some((id) => typeof id !== 'string')) return
  await store.updateTrip(slug, { order })
  refresh()
}

export async function setHidden(slug: string, id: string, hidden: boolean) {
  await mustOwn()
  await store.updatePhoto(slug, id, { hidden: hidden === true })
  refresh()
}

export async function setHiddenMany(slug: string, ids: string[], hidden: boolean) {
  await mustOwn()
  if (!Array.isArray(ids) || ids.length > 5000 || ids.some((id) => typeof id !== 'string')) return
  await store.updatePhotos(slug, ids, { hidden: hidden === true })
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
