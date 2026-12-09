// Supabase store, used when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
// The service role key is server-only (never NEXT_PUBLIC_). Images live in the private "photos"
// bucket at <trip>/<id>/<version>/<size>.<ext> and are streamed after an access check.
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { Photo, Size, Store, Trip } from '../types'
import { newToken } from '../util'
import { extension } from '../images'

let client: SupabaseClient | null = null
function sb() {
  client ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return client
}

interface TripRow { slug: string; name: string; places: string; visibility: Trip['visibility']; token: string; downloads: boolean; year: number }
interface PhotoRow { trip: string; id: string; width: number; height: number; place: string; hidden: boolean; position: number; version: string; blur: string }

function toTrip(t: TripRow, rows: PhotoRow[]): Trip {
  const photos: Photo[] = rows
    .filter((p) => p.trip === t.slug)
    .sort((a, b) => a.position - b.position)
    .map((p) => ({ id: p.id, file: p.id, width: p.width, height: p.height, place: p.place ?? '', hidden: p.hidden, version: p.version, blur: p.blur ?? '' }))
  return { slug: t.slug, name: t.name, places: t.places ?? '', visibility: t.visibility, token: t.token, downloads: t.downloads, photos }
}

async function load(filter?: { col: 'slug' | 'token'; val: string }): Promise<Trip[]> {
  let q = sb().from('trips').select('*').order('year', { ascending: false }).order('name')
  if (filter) q = q.eq(filter.col, filter.val)
  const { data: trips, error } = await q
  if (error) throw error
  if (!trips?.length) return []
  const { data: photos, error: e2 } = await sb().from('photos').select('*').in('trip', trips.map((t) => t.slug))
  if (e2) throw e2
  return (trips as TripRow[]).map((t) => toTrip(t, (photos ?? []) as PhotoRow[])).filter((t) => t.photos.length)
}

export const supabaseStore: Store = {
  listTrips: () => load(),
  async getTrip(slug) {
    return (await load({ col: 'slug', val: slug }))[0] ?? null
  },
  async getTripByToken(token) {
    return (await load({ col: 'token', val: token }))[0] ?? null
  },
  async updateTrip(slug, patch) {
    const row: Partial<TripRow> = {}
    if (patch.places !== undefined) row.places = patch.places.trim()
    if (patch.visibility) row.visibility = patch.visibility
    if (patch.downloads !== undefined) row.downloads = patch.downloads
    if (patch.newToken) row.token = newToken()
    if (Object.keys(row).length) {
      const { error } = await sb().from('trips').update(row).eq('slug', slug)
      if (error) throw error
    }
    if (patch.order) {
      const results = await Promise.all(
        patch.order.map((id, position) => sb().from('photos').update({ position }).eq('trip', slug).eq('id', id)),
      )
      const bad = results.find((r) => r.error)
      if (bad?.error) throw bad.error
    }
  },
  async updatePhoto(slug, id, patch) {
    const row: Partial<PhotoRow> = {}
    if (patch.hidden !== undefined) row.hidden = patch.hidden
    if (patch.place !== undefined) row.place = patch.place.trim()
    const { error } = await sb().from('photos').update(row).eq('trip', slug).eq('id', id)
    if (error) throw error
  },
  async updatePhotos(slug, ids, patch) {
    if (!ids.length) return
    const row: Partial<PhotoRow> = {}
    if (patch.hidden !== undefined) row.hidden = patch.hidden
    if (patch.place !== undefined) row.place = patch.place.trim()
    const { error } = await sb().from('photos').update(row).eq('trip', slug).in('id', ids)
    if (error) throw error
  },
  async image(trip, photo, size: Size) {
    const { data, error } = await sb()
      .storage.from('photos')
      .download(`${trip.slug}/${photo.id}/${photo.version}/${size}.${extension(size)}`)
    if (error || !data) throw error ?? new Error('missing photo')
    return Buffer.from(await data.arrayBuffer())
  },
}

export async function ping() {
  const { error } = await sb().from('trips').select('slug').limit(1)
  if (error) throw error
}
