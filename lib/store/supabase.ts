// Supabase store, used when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
// The service role key is server-only (never NEXT_PUBLIC_). Images live in the private "photos"
// bucket at <trip>/<id>/<version>/<size>.<ext>, songs at <trip>/_song/<version>.<ext>; both are
// streamed after an access check.
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { Incoming, Photo, ShareLink, Size, Song, Store, Trip } from '../types'
import path from 'path'
import { arrange, contentVersion, newPassword, newToken, slugify, uniqueSlug } from '../util'
import { linkEnd } from '../ends'
import { contentType, extension, isJpeg, probe, renderAll } from '../images'
import { SIZES } from '../types'
import { clampStart, songExtension } from '../song'
import { newSong } from './song'
import { randomUUID } from 'crypto'

let client: SupabaseClient | null = null
function sb() {
  client ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return client
}

interface TripRow { slug: string; name: string; places: string; visibility: Trip['visibility']; downloads: boolean; year: number; made: boolean; position: number | null; song?: Song | null }
interface LinkRow { id: string; trip: string; token: string; name: string; downloads: boolean; position: number; password: string; expires_at: string }
interface LinkPhotoRow { link: string; photo: string }
interface PhotoRow { trip: string; id: string; width: number; height: number; place: string; hidden: boolean; position: number; version: string; blur: string }

function toTrip(t: TripRow, rows: PhotoRow[], links: LinkRow[], linked: LinkPhotoRow[]): Trip {
  const photos: Photo[] = rows
    .filter((p) => p.trip === t.slug)
    .sort((a, b) => a.position - b.position)
    .map((p) => ({ id: p.id, file: p.id, width: p.width, height: p.height, place: p.place ?? '', hidden: p.hidden, version: p.version, blur: p.blur ?? '' }))
  const toLink = (l: LinkRow): ShareLink => {
    const ids = new Set(linked.filter((r) => r.link === l.id).map((r) => r.photo))
    return {
      id: l.id, token: l.token, name: l.name, downloads: l.downloads, photos: photos.filter((p) => ids.has(p.id)).map((p) => p.id),
      password: l.password ?? '', expires: l.expires_at ? new Date(l.expires_at).toISOString() : '',
    }
  }
  const own = links.filter((l) => l.trip === t.slug).sort((a, b) => a.position - b.position)
  return {
    slug: t.slug, name: t.name, places: t.places ?? '', visibility: t.visibility, downloads: t.downloads, photos, links: own.map(toLink),
    ...(t.made && { made: true }),
    ...(t.song && { song: t.song }),
  }
}

async function load(slug?: string): Promise<Trip[]> {
  let q = sb().from('trips').select('*').order('year', { ascending: false }).order('slug')
  if (slug) q = q.eq('slug', slug)
  const { data: trips, error } = await q
  if (error) throw error
  if (!trips?.length) return []
  const slugs = trips.map((t) => t.slug)
  const [photos, links] = await Promise.all([
    sb().from('photos').select('*').in('trip', slugs),
    sb().from('links').select('*').in('trip', slugs),
  ])
  if (photos.error) throw photos.error
  if (links.error) throw links.error
  const linkRows = (links.data ?? []) as LinkRow[]
  let linked: LinkPhotoRow[] = []
  if (linkRows.length) {
    const r = await sb().from('link_photos').select('link, photo').in('link', linkRows.map((l) => l.id))
    if (r.error) throw r.error
    linked = r.data as LinkPhotoRow[]
  }
  const rows = trips as TripRow[]
  const position = new Map(rows.map((t) => [t.slug, t.position]))
  const all = rows.map((t) => toTrip(t, (photos.data ?? []) as PhotoRow[], linkRows, linked)).filter((t) => t.photos.length || t.made)
  return arrange(all, (slug) => position.get(slug))
}

const yearOf = (name: string) => Math.max(0, ...(name.match(/\b(19|20)\d\d\b/g) ?? []).map(Number))

async function takenSlugs(): Promise<Set<string>> {
  const [trips, gone] = await Promise.all([sb().from('trips').select('slug'), sb().from('deleted').select('trip').eq('photo', '')])
  if (trips.error) throw trips.error
  if (gone.error) throw gone.error
  return new Set([...(trips.data ?? []), ...(gone.data ?? [])].map((r) => ('slug' in r ? r.slug : r.trip) as string))
}

/** Every object under the given storage prefixes, reading up to 20 folders at a time. */
async function listTrees(prefixes: string[]): Promise<string[]> {
  const out: string[] = []
  let folders = prefixes
  while (folders.length) {
    const next: string[] = []
    for (let i = 0; i < folders.length; i += 20) {
      const found = await Promise.all(folders.slice(i, i + 20).map(listFolder))
      for (const f of found) {
        out.push(...f.files)
        next.push(...f.folders)
      }
    }
    folders = next
  }
  return out
}

async function listFolder(prefix: string) {
  const files: string[] = []
  const folders: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb().storage.from('photos').list(prefix, { limit: 1000, offset })
    if (error) throw error
    for (const e of data ?? []) (e.id ? files : folders).push(`${prefix}/${e.name}`)
    if (!data || data.length < 1000) return { files, folders }
  }
}

/** Removes many trees together: one at a time, a big delete outlasts the function's time limit. */
async function removeTrees(prefixes: string[]) {
  const files = await listTrees(prefixes)
  for (let i = 0; i < files.length; i += 500) {
    const { error } = await sb().storage.from('photos').remove(files.slice(i, i + 500))
    if (error) throw error
  }
}

async function check(p: PromiseLike<{ error: unknown }>) {
  const { error } = await p
  if (error) throw error
}

const INCOMING = '_incoming'

/** Originals the browser uploads before they are processed; private, removed once used. */
const incoming: Incoming = {
  async target(ext) {
    const key = `${INCOMING}/${randomUUID()}.${ext}`
    const { data, error } = await sb().storage.from('photos').createSignedUploadUrl(key)
    if (error || !data) throw error ?? new Error('no upload url')
    return { url: data.signedUrl, key }
  },
  async take(key) {
    const { data, error } = await sb().storage.from('photos').download(key)
    return error || !data ? null : Buffer.from(await data.arrayBuffer())
  },
  async drop(key) {
    await sb().storage.from('photos').remove([key])
  },
  async sweep() {
    const { data, error } = await sb().storage.from('photos').list(INCOMING, { limit: 1000 })
    if (error) throw error
    const old = (data ?? []).filter((f) => f.id && Date.parse(f.created_at ?? '') < Date.now() - 86_400_000).map((f) => `${INCOMING}/${f.name}`)
    if (old.length) await sb().storage.from('photos').remove(old)
  },
}

const songPath = (slug: string, s: Song) => `${slug}/_song/${s.version}.${songExtension(s.type)}`

export const supabaseStore: Store = {
  incoming,
  listTrips: () => load(),
  async getTrip(slug) {
    return (await load(slug))[0] ?? null
  },
  async createTrip(name) {
    const slug = uniqueSlug(slugify(name), await takenSlugs())
    await check(sb().from('trips').insert({ slug, name: name.trim(), year: yearOf(name), places: '', visibility: 'private', downloads: false, made: true }))
    return slug
  },
  async moveTrip(slug, name) {
    const trip = (await load(slug))[0]
    if (!trip?.made || trip.photos.length || trip.links.length || trip.song) return slug
    const taken = await takenSlugs()
    taken.delete(slug)
    const next = uniqueSlug(slugify(name), taken)
    if (next !== slug) await check(sb().from('trips').update({ slug: next, year: yearOf(name) }).eq('slug', slug))
    return next
  },
  async addPhoto(slug, fileName, data) {
    const trip = (await load(slug))[0]
    if (!trip || !(await isJpeg(data))) return null
    const { width, height, blur } = await probe(data)
    const { sizes } = await renderAll(data, SIZES)
    const version = contentVersion(data)
    const { data: gone } = await sb().from('deleted').select('photo').eq('trip', slug)
    const taken = new Set([...trip.photos.map((p) => p.id), ...(gone ?? []).map((r) => r.photo as string)])
    const base = slugify(path.basename(fileName).replace(/\.jpe?g$/i, ''))
    // phones can name every photo image.jpg: a same-named upload finishing first takes the id, so try the next
    for (let tries = 0; ; tries++) {
      const id = uniqueSlug(base, taken)
      for (const size of SIZES) {
        const { error } = await sb().storage.from('photos').upload(`${slug}/${id}/${version}/${size}.${extension(size)}`, sizes[size]!, {
          contentType: contentType(size), upsert: true, cacheControl: '31536000',
        })
        if (error) throw error
      }
      const { data: last } = await sb().from('photos').select('position').eq('trip', slug).order('position', { ascending: false }).limit(1)
      const position = (last?.[0]?.position ?? -1) + 1
      const { error } = await sb().from('photos').insert({ trip: slug, id, width, height, version, blur, place: '', hidden: true, position })
      if (!error) return { id, file: id, width, height, place: '', hidden: true, version, blur }
      if (error.code !== '23505' || tries >= 4) throw error
      taken.add(id)
    }
  },
  async deletePhotos(slug, ids) {
    if (!ids.length) return
    const { data, error } = await sb().from('photos').select('id').eq('trip', slug).in('id', ids)
    if (error) throw error
    const found = (data ?? []).map((r) => r.id as string)
    if (!found.length) return
    await check(sb().from('deleted').upsert(found.map((photo) => ({ trip: slug, photo })), { ignoreDuplicates: true }))
    await check(sb().from('photos').delete().eq('trip', slug).in('id', found))
    await removeTrees(found.map((id) => `${slug}/${id}`))
  },
  async deleteTrip(slug) {
    const { data, error } = await sb().from('trips').select('made').eq('slug', slug).maybeSingle()
    if (error) throw error
    if (!data) return
    if (!data.made) await check(sb().from('deleted').upsert({ trip: slug, photo: '' }, { ignoreDuplicates: true }))
    await check(sb().from('deleted').delete().eq('trip', slug).neq('photo', ''))
    await check(sb().from('trips').delete().eq('slug', slug))
    await removeTrees([slug])
  },
  async getTripByToken(token) {
    const { data, error } = await sb().from('links').select('trip').eq('token', token).maybeSingle()
    if (error) throw error
    return data ? ((await load(data.trip))[0] ?? null) : null
  },
  async updateTrip(slug, patch) {
    const row: Partial<TripRow> = {}
    if (patch.name?.trim()) row.name = patch.name.trim()
    if (patch.places !== undefined) row.places = patch.places.trim()
    if (patch.visibility) row.visibility = patch.visibility
    if (patch.downloads !== undefined) row.downloads = patch.downloads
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
  async orderTrips(slugs) {
    const results = await Promise.all(slugs.map((slug, position) => sb().from('trips').update({ position }).eq('slug', slug)))
    const bad = results.find((r) => r.error)
    if (bad?.error) throw bad.error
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
  async createLink(slug, name) {
    const { data: trip } = await sb().from('trips').select('slug').eq('slug', slug).maybeSingle()
    if (!trip) return null
    const { count } = await sb().from('links').select('id', { count: 'exact', head: true }).eq('trip', slug)
    const link: ShareLink = { id: newToken(), token: newToken(), name: name.trim(), downloads: false, photos: [], password: newPassword(), expires: linkEnd() }
    await check(sb().from('links').insert({
      id: link.id, trip: slug, token: link.token, name: link.name, downloads: false, position: count ?? 0, password: link.password, expires_at: link.expires,
    }))
    return link
  },
  async updateLink(slug, id, patch) {
    const row: Partial<LinkRow> = {}
    if (patch.name !== undefined) row.name = patch.name.trim()
    if (patch.downloads !== undefined) row.downloads = patch.downloads
    if (patch.password) row.password = patch.password
    if (patch.expires) row.expires_at = patch.expires
    if (Object.keys(row).length) await check(sb().from('links').update(row).eq('trip', slug).eq('id', id))
  },
  async setLinkPhotos(slug, id, ids, included) {
    if (!ids.length) return
    const { data: link } = await sb().from('links').select('id').eq('trip', slug).eq('id', id).maybeSingle()
    if (!link) return
    if (included) {
      await check(sb().from('link_photos').upsert(ids.map((photo) => ({ link: id, trip: slug, photo })), { ignoreDuplicates: true }))
    } else {
      await check(sb().from('link_photos').delete().eq('link', id).in('photo', ids))
    }
  },
  async deleteLink(slug, id) {
    await check(sb().from('links').delete().eq('trip', slug).eq('id', id))
  },
  async image(trip, photo, size: Size) {
    const { data, error } = await sb()
      .storage.from('photos')
      .download(`${trip.slug}/${photo.id}/${photo.version}/${size}.${extension(size)}`)
    if (error || !data) throw error ?? new Error('missing photo')
    return Buffer.from(await data.arrayBuffer())
  },
  async addSong(slug, fileName, seconds, data) {
    const trip = (await load(slug))[0]
    const song = trip && newSong(fileName, seconds, data)
    if (!song) return null
    await check(sb().storage.from('photos').upload(songPath(slug, song), data, { contentType: song.type, upsert: true }))
    await check(sb().from('trips').update({ song }).eq('slug', slug))
    if (trip.song && trip.song.version !== song.version) await sb().storage.from('photos').remove([songPath(slug, trip.song)])
    return song
  },
  async setSongStart(slug, start) {
    const song = (await load(slug))[0]?.song
    if (song) await check(sb().from('trips').update({ song: { ...song, start: clampStart(start, song.seconds) } }).eq('slug', slug))
  },
  async removeSong(slug) {
    const song = (await load(slug))[0]?.song
    if (!song) return
    await check(sb().from('trips').update({ song: null }).eq('slug', slug))
    await check(sb().storage.from('photos').remove([songPath(slug, song)]))
  },
  async songPart(trip, from, to) {
    const { data, error } = await sb().storage.from('photos').createSignedUrl(songPath(trip.slug, trip.song!), 60)
    if (error) throw error
    const res = await fetch(data.signedUrl, { headers: { Range: `bytes=${from}-${to}` }, cache: 'no-store' })
    if (res.status !== 206) throw new Error(`song part: ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  },
}

/** Daily: keeps the project awake and clears uploads that never finished. */
export async function ping() {
  const { error } = await sb().from('trips').select('slug').limit(1)
  if (error) throw error
  await incoming.sweep()
}
