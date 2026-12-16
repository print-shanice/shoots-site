// Local store: reads trips from SHOOTS_DIR. Used when Supabase isn't configured.
// A trip is a top-level folder (not starting with "_" or ".") containing JPEGs; RAW files are ignored.
// Site settings (visibility, order, places, hidden, share links) are stored in .data/site.json.
// Photos and songs uploaded on the site are kept in .data/uploads/<slug>/, never in the trip folders.
import { promises as fs } from 'fs'
import path from 'path'
import type { LinkPatch, Photo, PhotoPatch, ShareLink, Size, Song, Store, Trip, TripPatch, Visibility } from '../types'
import { SCREEN_SIZES } from '../types'
import { arrange, byName, newPassword, newToken, slugify, uniqueSlug } from '../util'
import { linkEnd } from '../ends'
import { extension, isJpeg, probe, renderAll } from '../images'
import { clampStart, songExtension } from '../song'
import { newSong } from './song'

const ROOT = process.env.SHOOTS_DIR || path.resolve(/*turbopackIgnore: true*/ process.cwd(), '..')
const DATA = process.env.SITE_DATA || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'site.json')
const UPLOADS = process.env.UPLOADS_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'uploads')
const CACHE = process.env.MEDIA_CACHE || path.join(/*turbopackIgnore: true*/ process.cwd(), '.cache', 'media')
const JPEG = /\.jpe?g$/i

interface PhotoState { hidden?: boolean; place?: string; w?: number; h?: number; v?: string; blur?: string }
interface TripState {
  folder: string // empty for trips made on the site
  made?: boolean
  name?: string // shown instead of the folder name
  places: string
  visibility: Visibility | 'link'
  token?: string // before share links: the trip's one link
  downloads: boolean
  order: string[]
  photos: Record<string, PhotoState>
  links?: ShareLink[]
  song?: Song
}
interface State {
  trips: Record<string, TripState>
  order?: string[] // trip slugs, front page order
  // deleted on the site: never shown again, though the folders keep their files
  deleted?: { trips: string[]; photos: Record<string, string[]> }
}

let lock: Promise<unknown> = Promise.resolve()
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn)
  lock = run.catch(() => {})
  return run
}

async function readState(): Promise<State> {
  try {
    return JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ DATA, 'utf8'))
  } catch {
    return { trips: {} }
  }
}

async function writeState(s: State) {
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(DATA), { recursive: true })
  const tmp = DATA + '.tmp'
  await fs.writeFile(/*turbopackIgnore: true*/ tmp, JSON.stringify(s, null, 2))
  await fs.rename(/*turbopackIgnore: true*/ tmp, DATA)
}

// newest first
const year = (name: string) => Math.max(0, ...(name.match(/\b(19|20)\d\d\b/g) ?? []).map(Number))

async function inBatches<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn))
}

interface Scan { trips: Trip[]; files: Map<string, string>; at: number; stamp: string }
let last: Scan | null = null

// the data file's mtime and size: other module copies (route handlers) write it too
const stamp = () => fs.stat(/*turbopackIgnore: true*/ DATA).then((st) => `${st.mtimeMs}:${st.size}`, () => '')
const fresh = (s: Scan | null, now: string): s is Scan => !!s && Date.now() - s.at < 2000 && s.stamp === now

/** Folder scan, cached for 2 s unless the settings change. */
async function scan(): Promise<Scan> {
  if (fresh(last, await stamp())) return last
  return locked(async () => {
    if (fresh(last, await stamp())) return last
    const read = await stamp()
    const state = await readState()
    let dirty = false
    const trips: (Trip & { folder: string })[] = []
    const paths = new Map<string, string>() // "slug/id" -> absolute path
    const entries = await fs.readdir(/*turbopackIgnore: true*/ ROOT, { withFileTypes: true }).catch(() => [])
    // slug -> [folder, files in it]
    const sources = new Map<string, { folder: string; dir: string; names: string[] }>()
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('_') || e.name.startsWith('.')) continue
      const dir = path.join(/*turbopackIgnore: true*/ ROOT, e.name)
      const names = (await fs.readdir(/*turbopackIgnore: true*/ dir)).filter((n) => JPEG.test(n) && !n.startsWith('.')).sort(byName)
      if (names.length) sources.set(slugify(e.name), { folder: e.name, dir, names })
    }
    for (const slug of state.deleted?.trips ?? []) sources.delete(slug)
    for (const [slug, t] of Object.entries(state.trips)) {
      if (t.made && !sources.has(slug)) sources.set(slug, { folder: '', dir: '', names: [] })
    }
    for (const [slug, src] of sources) {
      const up = path.join(/*turbopackIgnore: true*/ UPLOADS, slug)
      const uploaded = (await fs.readdir(/*turbopackIgnore: true*/ up).catch(() => [] as string[])).filter((n) => JPEG.test(n) && !n.startsWith('.')).sort(byName)
      const files = [...src.names.map((n) => [src.dir, n]), ...uploaded.map((n) => [up, n])]
      let t = state.trips[slug]
      if (!t) {
        t = state.trips[slug] = { folder: src.folder, places: '', visibility: 'private', downloads: false, order: [], photos: {}, links: [] }
        dirty = true
      }
      const items: { id: string; name: string; abs: string; ps: PhotoState; v: string }[] = []
      const seen = new Set<string>()
      const gone = new Set(state.deleted?.photos[slug])
      for (const [dir, name] of files) {
        let id = slugify(name.replace(JPEG, ''))
        while (seen.has(id)) id += '-2'
        seen.add(id)
        if (gone.has(id)) continue
        const abs = path.join(/*turbopackIgnore: true*/ dir, name)
        const st = await fs.stat(/*turbopackIgnore: true*/ abs)
        const v = (Math.round(st.mtimeMs) ^ st.size).toString(36).replace('-', 'n')
        items.push({ id, name, abs, ps: (t.photos[id] ??= {}), v })
        paths.set(`${slug}/${id}`, abs)
      }
      // probe new or changed photos, 4 at a time
      const stale = items.filter((it) => !it.ps.w || !it.ps.blur || it.ps.v !== it.v)
      await inBatches(stale, 4, async (it) => {
        const p = await probe(it.abs).catch(() => ({ width: 3, height: 2, blur: '' }))
        it.ps.w = p.width; it.ps.h = p.height; it.ps.blur = p.blur; it.ps.v = it.v
      })
      if (stale.length) dirty = true
      const photos: Photo[] = items.map(({ id, name, ps }) => ({
        id, file: name, width: ps.w!, height: ps.h!, place: ps.place ?? '', hidden: !!ps.hidden, version: ps.v!, blur: ps.blur ?? '',
      }))
      const rank = new Map(t.order.map((id, i) => [id, i]))
      photos.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
      if (migrate(t, photos)) dirty = true
      const pos = new Map(photos.map((p, i) => [p.id, i]))
      const links = t.links!.map((l) => ({
        ...l,
        photos: l.photos.filter((id) => pos.has(id)).sort((a, b) => pos.get(a)! - pos.get(b)!),
      }))
      const name = t.name || src.folder
      trips.push({
        slug, name, folder: src.folder || name, places: t.places, visibility: t.visibility as Visibility, downloads: t.downloads, photos, links,
        ...(t.made && { made: true }),
        ...(t.song && { song: t.song }),
      })
    }
    // probe results are only a cache: never save over settings another copy saved meanwhile
    let seen = read
    if (dirty && (await stamp()) === read) {
      await writeState(state)
      seen = await stamp()
    }
    trips.sort((a, b) => year(b.folder) - year(a.folder) || byName(a.folder, b.folder))
    const rank = new Map((state.order ?? []).map((slug, i) => [slug, i]))
    last = { trips: arrange(trips, (slug) => rank.get(slug)).map(({ folder: _, ...t }) => t), files: paths, at: Date.now(), stamp: seen }
    return last
  })
}

/** Older settings: a "link only" trip becomes private with one link holding its public photos, and
 *  links made before passwords get one, ending a week from now. */
function migrate(t: TripState, photos: Photo[]): boolean {
  let changed = false
  if (!t.links) {
    t.links = []
    if (t.visibility === 'link' && t.token) {
      t.links.push({ id: newToken(), token: t.token, name: 'link', downloads: t.downloads, photos: photos.filter((p) => !p.hidden).map((p) => p.id), password: '', expires: '' })
      t.visibility = 'private'
      t.downloads = false
    }
    delete t.token
    changed = true
  }
  for (const l of t.links) {
    if (!l.password) { l.password = newPassword(); changed = true }
    if (!l.expires) { l.expires = linkEnd(); changed = true }
  }
  return changed
}

const cachePath = (slug: string, p: Photo, size: Size) => path.join(/*turbopackIgnore: true*/ CACHE, slug, p.id, p.version, `${size}.${extension(size)}`)

const songPath = (slug: string, s: Song) => path.join(/*turbopackIgnore: true*/ UPLOADS, slug, `song-${s.version}.${songExtension(s.type)}`)

const inflight = new Map<string, Promise<void>>()
const SCREEN = SCREEN_SIZES.map(String) as Size[]
const exists = (f: string) => fs.access(/*turbopackIgnore: true*/ f).then(() => true, () => false)

/** Render a photo's sizes once into .cache. The four screen sizes come from one decode (3000 is written
 *  last as the completion marker); og/dl are rendered on demand. */
async function ensure(slug: string, p: Photo, src: string, size: Size) {
  const want = SCREEN.includes(size) ? SCREEN : [size]
  const marker = cachePath(slug, p, want[want.length - 1])
  if (await exists(marker)) return
  const key = `${slug}/${p.id}/${p.version}/${want.join()}`
  let job = inflight.get(key)
  if (!job) {
    job = (async () => {
      const { sizes } = await renderAll(src, want)
      await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(marker), { recursive: true })
      for (const s of want) await fs.writeFile(/*turbopackIgnore: true*/ cachePath(slug, p, s), sizes[s]!)
    })().finally(() => inflight.delete(key))
    inflight.set(key, job)
  }
  await job
}

async function mutate<T>(fn: (s: State, trips: Trip[]) => T): Promise<T> {
  const { trips } = await scan()
  return locked(async () => {
    const s = await readState()
    const out = fn(s, trips)
    await writeState(s)
    last = null
    return out
  })
}

export const localStore: Store = {
  async listTrips() {
    return (await scan()).trips
  },
  async getTrip(slug) {
    return (await scan()).trips.find((t) => t.slug === slug) ?? null
  },
  async createTrip(name) {
    return mutate((s) => {
      const slug = uniqueSlug(slugify(name), new Set([...Object.keys(s.trips), ...(s.deleted?.trips ?? [])]))
      s.trips[slug] = { folder: '', made: true, name: name.trim(), places: '', visibility: 'private', downloads: false, order: [], photos: {}, links: [] }
      return slug
    })
  },
  async moveTrip(slug, name) {
    return mutate((s, trips) => {
      const t = s.trips[slug]
      const now = trips.find((x) => x.slug === slug)
      if (!t?.made || !now || now.photos.length || now.links.length || now.song) return slug
      const taken = new Set([...Object.keys(s.trips), ...(s.deleted?.trips ?? [])])
      taken.delete(slug)
      const next = uniqueSlug(slugify(name), taken)
      if (next !== slug) {
        s.trips[next] = t
        delete s.trips[slug]
        if (s.order) s.order = s.order.map((x) => (x === slug ? next : x))
      }
      return next
    })
  },
  async addPhoto(slug, fileName, data) {
    const trip = (await scan()).trips.find((t) => t.slug === slug)
    if (!trip || !(await isJpeg(data))) return null
    const id = await locked(async () => {
      const s = await readState()
      const t = s.trips[slug]
      if (!t) return null
      const dir = path.join(/*turbopackIgnore: true*/ UPLOADS, slug)
      await fs.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true })
      const onDisk = (await fs.readdir(/*turbopackIgnore: true*/ dir)).map((n) => slugify(n.replace(JPEG, '')))
      const shown = trip.photos.map((p) => p.id)
      const gone = s.deleted?.photos[slug] ?? []
      const id = uniqueSlug(slugify(path.basename(fileName).replace(JPEG, '')), new Set([...shown, ...onDisk, ...gone, ...Object.keys(t.photos)]))
      await fs.writeFile(/*turbopackIgnore: true*/ path.join(dir, `${id}.jpg`), data)
      // pin the current order so the new photo lands last
      t.order = [...new Set([...shown, ...t.order, id])]
      t.photos[id] = { hidden: true }
      await writeState(s)
      last = null
      return id
    })
    return id ? ((await scan()).trips.find((t) => t.slug === slug)?.photos.find((p) => p.id === id) ?? null) : null
  },
  async deletePhotos(slug, ids) {
    const { files } = await scan()
    const uploads = path.join(/*turbopackIgnore: true*/ UPLOADS, slug) + path.sep
    const removed = await mutate((s) => {
      const t = s.trips[slug]
      if (!t) return []
      const out: string[] = []
      const ours = new Set(ids.filter((id) => files.has(`${slug}/${id}`)))
      for (const id of ours) {
        const file = files.get(`${slug}/${id}`)!
        if (file.startsWith(uploads)) out.push(file)
        else {
          s.deleted ??= { trips: [], photos: {} }
          ;(s.deleted.photos[slug] ??= []).push(id)
        }
        delete t.photos[id]
      }
      t.order = t.order.filter((id) => !ours.has(id))
      for (const l of t.links ?? []) l.photos = l.photos.filter((id) => !ours.has(id))
      return out
    })
    for (const file of removed) await fs.rm(/*turbopackIgnore: true*/ file, { force: true })
    last = null
  },
  async deleteTrip(slug) {
    const known = await mutate((s) => {
      const t = s.trips[slug]
      if (!t) return false
      if (!t.made) {
        s.deleted ??= { trips: [], photos: {} }
        s.deleted.trips.push(slug)
      }
      if (s.deleted) delete s.deleted.photos[slug]
      delete s.trips[slug]
      if (s.order) s.order = s.order.filter((x) => x !== slug)
      return true
    })
    if (known) await fs.rm(/*turbopackIgnore: true*/ path.join(UPLOADS, slug), { recursive: true, force: true })
    last = null
  },
  async getTripByToken(token) {
    return (await scan()).trips.find((t) => t.links.some((l) => l.token === token)) ?? null
  },
  async updateTrip(slug, patch: TripPatch) {
    await mutate((s) => {
      const t = s.trips[slug]
      if (!t) return
      if (patch.name?.trim()) t.name = patch.name.trim()
      if (patch.places !== undefined) t.places = patch.places.trim()
      if (patch.visibility) t.visibility = patch.visibility
      if (patch.downloads !== undefined) t.downloads = patch.downloads
      if (patch.order) t.order = patch.order
    })
  },
  async orderTrips(slugs) {
    await mutate((s) => {
      s.order = [...new Set(slugs.filter((slug) => s.trips[slug]))]
    })
  },
  async updatePhoto(slug, id, patch: PhotoPatch) {
    await mutate((s) => {
      const p = s.trips[slug]?.photos[id]
      if (!p) return
      if (patch.hidden !== undefined) p.hidden = patch.hidden
      if (patch.place !== undefined) p.place = patch.place.trim()
    })
  },
  async updatePhotos(slug, ids, patch: PhotoPatch) {
    await mutate((s) => {
      const t = s.trips[slug]
      if (!t) return
      for (const id of ids) {
        const p = t.photos[id]
        if (!p) continue
        if (patch.hidden !== undefined) p.hidden = patch.hidden
        if (patch.place !== undefined) p.place = patch.place.trim()
      }
    })
  },
  async createLink(slug, name) {
    let made: ShareLink | null = null
    await mutate((s) => {
      const t = s.trips[slug]
      if (!t) return
      made = { id: newToken(), token: newToken(), name: name.trim(), downloads: false, photos: [], password: newPassword(), expires: linkEnd() }
      ;(t.links ??= []).push(made)
    })
    return made
  },
  async updateLink(slug, id, patch: LinkPatch) {
    await mutate((s) => {
      const l = s.trips[slug]?.links?.find((x) => x.id === id)
      if (!l) return
      if (patch.name !== undefined) l.name = patch.name.trim()
      if (patch.downloads !== undefined) l.downloads = patch.downloads
      if (patch.password) l.password = patch.password
      if (patch.expires) l.expires = patch.expires
    })
  },
  async setLinkPhotos(slug, id, ids, included) {
    await mutate((s) => {
      const t = s.trips[slug]
      const l = t?.links?.find((x) => x.id === id)
      if (!t || !l) return
      const now = new Set(l.photos)
      for (const p of ids) {
        if (!t.photos[p]) continue
        if (included) now.add(p)
        else now.delete(p)
      }
      l.photos = [...now]
    })
  },
  async deleteLink(slug, id) {
    await mutate((s) => {
      const t = s.trips[slug]
      if (t?.links) t.links = t.links.filter((l) => l.id !== id)
    })
  },
  async image(trip: Trip, photo: Photo, size: Size) {
    const src = (await scan()).files.get(`${trip.slug}/${photo.id}`)
    if (!src) throw new Error('missing photo')
    const out = cachePath(trip.slug, photo, size)
    try {
      return await fs.readFile(/*turbopackIgnore: true*/ out)
    } catch {
      await ensure(trip.slug, photo, src, size)
      return fs.readFile(/*turbopackIgnore: true*/ out)
    }
  },
  async addSong(slug, fileName, seconds, data) {
    const song = newSong(fileName, seconds, data)
    if (!song || !(await localStore.getTrip(slug))) return null
    const file = songPath(slug, song)
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true })
    await fs.writeFile(/*turbopackIgnore: true*/ file, data)
    const old = await mutate((s) => {
      const t = s.trips[slug]
      const before = t?.song
      if (t) t.song = song
      return before
    })
    if (old && old.version !== song.version) await fs.rm(/*turbopackIgnore: true*/ songPath(slug, old), { force: true })
    return song
  },
  async setSongStart(slug, start) {
    await mutate((s) => {
      const song = s.trips[slug]?.song
      if (song) song.start = clampStart(start, song.seconds)
    })
  },
  async removeSong(slug) {
    const old = await mutate((s) => {
      const t = s.trips[slug]
      const before = t?.song
      if (t) delete t.song
      return before
    })
    if (old) await fs.rm(/*turbopackIgnore: true*/ songPath(slug, old), { force: true })
  },
  async songPart(trip, from, to) {
    const file = await fs.open(/*turbopackIgnore: true*/ songPath(trip.slug, trip.song!), 'r')
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(to - from + 1), 0, to - from + 1, from)
      return buffer.subarray(0, bytesRead)
    } finally {
      await file.close()
    }
  },
}

/** Pre-render all photos on startup, covers first. */
export async function warmLocal() {
  const { trips, files } = await scan()
  const queue = [
    ...trips.flatMap((t) => t.photos.slice(0, 8).map((p) => [t, p] as const)),
    ...trips.flatMap((t) => t.photos.slice(8).map((p) => [t, p] as const)),
  ]
  let made = 0
  for (const [t, p] of queue) {
    const src = files.get(`${t.slug}/${p.id}`)
    if (!src) continue
    if (await exists(cachePath(t.slug, p, '3000'))) continue
    await ensure(t.slug, p, src, '1280').catch(() => {})
    made++
  }
  if (made) console.log(`shoots: prepared ${made} photos`)
}
