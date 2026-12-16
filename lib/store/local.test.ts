import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

let dir: string
let root: string
let data: string
let localStore: typeof import('./local').localStore

const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#1f5060' } }).jpeg().toBuffer()

async function put(file: string, body: Buffer | string) {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true })
  await writeFile(path.join(root, file), body)
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'shoots-store-'))
  root = path.join(dir, 'shoots')
  data = path.join(dir, 'site.json')
  const land = await jpeg(300, 200)
  await put('alps 2026/img10.jpg', land)
  await put('alps 2026/img2.JPG', await jpeg(200, 300))
  await put('alps 2026/img1.jpeg', land)
  await put('alps 2026/dup.jpg', land)
  await put('alps 2026/dup.jpeg', land)
  await put('alps 2026/img1.ARW', 'raw')
  await put('alps 2026/._img1.jpg', 'appledouble')
  await put('alps 2026/trip.json', '{"keep":true}')
  await put('alps 2026/extra/sub.jpg', land)
  await put('lisbon 2025/a.jpg', land)
  await put('berlin 2025/a.jpg', land)
  await put('_pipeline/a.jpg', land)
  await put('.trash/a.jpg', land)
  await put('raws only 2024/a.ARW', 'raw')
  await put('nested 2024/inner/a.jpg', land)
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(data, { force: true })
  await rm(path.join(dir, 'uploads'), { recursive: true, force: true })
  vi.stubEnv('UPLOADS_DIR', path.join(dir, 'uploads'))
  vi.stubEnv('SHOOTS_DIR', root)
  vi.stubEnv('SITE_DATA', data)
  vi.stubEnv('MEDIA_CACHE', path.join(dir, 'cache'))
  vi.resetModules()
  ;({ localStore } = await import('./local'))
})

const reload = async () => {
  vi.resetModules()
  return (await import('./local')).localStore
}

describe('reading trip folders', () => {
  it('finds trips with top-level jpegs, newest first', async () => {
    const trips = await localStore.listTrips()
    expect(trips.map((t) => t.name)).toEqual(['alps 2026', 'berlin 2025', 'lisbon 2025'])
  })

  it('lists photos by name, ignoring raws, dot files and subfolders', async () => {
    const t = (await localStore.getTrip('alps-2026'))!
    expect(t.photos.map((p) => p.id)).toEqual(['dup', 'dup-2', 'img1', 'img2', 'img10'])
    expect(t.photos.map((p) => p.file)).toEqual(['dup.jpeg', 'dup.jpg', 'img1.jpeg', 'img2.JPG', 'img10.jpg'])
  })

  it('reads dimensions and a blur image', async () => {
    const t = (await localStore.getTrip('alps-2026'))!
    expect(t.photos.find((p) => p.id === 'img2')).toMatchObject({ width: 200, height: 300, hidden: false, place: '' })
    expect(t.photos[0].blur).toMatch(/^data:image\/webp;base64,/)
    expect(t.photos[0].version).toMatch(/^[a-z0-9]+$/)
  })

  it('starts new trips private, without downloads or links', async () => {
    const t = (await localStore.getTrip('lisbon-2025'))!
    expect(t).toMatchObject({ visibility: 'private', downloads: false, places: '', links: [] })
  })

  it('keeps settings in the data file, never in the trip folders', async () => {
    await localStore.listTrips()
    expect(JSON.parse(await readFile(data, 'utf8')).trips['alps-2026'].folder).toBe('alps 2026')
    expect(await readFile(path.join(root, 'alps 2026/trip.json'), 'utf8')).toBe('{"keep":true}')
    expect((await readdir(path.join(root, 'alps 2026'))).sort()).toEqual(
      ['._img1.jpg', 'dup.jpeg', 'dup.jpg', 'extra', 'img1.ARW', 'img1.jpeg', 'img10.jpg', 'img2.JPG', 'trip.json'].sort(),
    )
  })
})

describe('changed photos', () => {
  it('get a new version and fresh dimensions', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const before = (await localStore.getTrip('berlin-2025'))!.photos[0]
      await put('berlin 2025/a.jpg', await jpeg(400, 100))
      // folder scans are cached for 2 s
      vi.setSystemTime(Date.now() + 3000)
      const after = (await localStore.getTrip('berlin-2025'))!.photos[0]
      expect(after.version).not.toBe(before.version)
      expect([after.width, after.height]).toEqual([400, 100])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('two copies of the store', () => {
  it("see each other's changes at once", async () => {
    await localStore.listTrips()
    vi.resetModules()
    const { localStore: other } = await import('./local')
    await other.updateTrip('lisbon-2025', { places: 'lisbon' })
    expect((await localStore.getTrip('lisbon-2025'))!.places).toBe('lisbon')
  })
})

describe('a scan and a save in another copy at the same time', () => {
  it('never undo the save', async () => {
    vi.resetModules()
    const { localStore: other } = await import('./local')
    await other.listTrips()
    // new photos make this copy's first scan probe and save, while the other copy's scan is still cached
    for (let i = 0; i < 12; i++) await put(`berlin 2025/new${i}.jpg`, await jpeg(400, 300))
    try {
      const scanning = localStore.listTrips()
      await other.updateTrip('lisbon-2025', { name: 'portugal' })
      await scanning
      expect(JSON.parse(await readFile(data, 'utf8')).trips['lisbon-2025'].name).toBe('portugal')
    } finally {
      for (let i = 0; i < 12; i++) await rm(path.join(root, `berlin 2025/new${i}.jpg`))
    }
  })
})

describe('saving settings', () => {
  it('updates a trip', async () => {
    await localStore.updateTrip('alps-2026', { visibility: 'public', places: '  zermatt  ', downloads: true })
    expect(await localStore.getTrip('alps-2026')).toMatchObject({ visibility: 'public', places: 'zermatt', downloads: true })
  })

  it('renames a trip without touching its folder or slug', async () => {
    await localStore.updateTrip('alps-2026', { name: '  the alps  ' })
    expect(await localStore.getTrip('alps-2026')).toMatchObject({ slug: 'alps-2026', name: 'the alps' })
    expect(await readdir(root)).toContain('alps 2026')
    expect(JSON.parse(await readFile(data, 'utf8')).trips['alps-2026'].folder).toBe('alps 2026')
  })

  it('keeps the order by folder after a rename', async () => {
    await localStore.updateTrip('alps-2026', { name: 'zzz' })
    await localStore.updateTrip('lisbon-2025', { name: 'aaa' })
    expect((await localStore.listTrips()).map((t) => t.slug)).toEqual(['alps-2026', 'berlin-2025', 'lisbon-2025'])
  })

  it('orders photos, putting unlisted ones last', async () => {
    await localStore.updateTrip('alps-2026', { order: ['img10', 'img1'] })
    const t = (await localStore.getTrip('alps-2026'))!
    expect(t.photos.map((p) => p.id)).toEqual(['img10', 'img1', 'dup', 'dup-2', 'img2'])
  })

  it('hides and places photos, one or many', async () => {
    await localStore.updatePhoto('alps-2026', 'img1', { place: ' zermatt ' })
    await localStore.updatePhotos('alps-2026', ['img2', 'img10', 'missing'], { hidden: true })
    const t = (await localStore.getTrip('alps-2026'))!
    expect(t.photos.filter((p) => p.hidden).map((p) => p.id)).toEqual(['img2', 'img10'])
    expect(t.photos.find((p) => p.id === 'img1')!.place).toBe('zermatt')
  })

  it('ignores unknown trips and photos', async () => {
    await localStore.updateTrip('nope', { visibility: 'public' })
    await localStore.updatePhoto('alps-2026', 'nope', { hidden: true })
    await localStore.updatePhotos('nope', ['a'], { hidden: true })
    expect(JSON.parse(await readFile(data, 'utf8')).trips.nope).toBeUndefined()
  })

  it('survives a reload', async () => {
    await localStore.updateTrip('berlin-2025', { visibility: 'public' })
    await localStore.createLink('berlin-2025', 'mum')
    vi.resetModules()
    const { localStore: fresh } = await import('./local')
    const t = (await fresh.getTrip('berlin-2025'))!
    expect(t.visibility).toBe('public')
    expect(t.links.map((l) => l.name)).toEqual(['mum'])
  })
})

describe('share links', () => {
  it('creates links with their own token and no photos', async () => {
    const a = (await localStore.createLink('alps-2026', 'lena & jo'))!
    const b = (await localStore.createLink('alps-2026', 'mum'))!
    expect(a).toMatchObject({ name: 'lena & jo', downloads: false, photos: [] })
    expect(a.token).toMatch(/^[\w-]{12}$/)
    expect(a.password).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/)
    expect(a.password).not.toBe(b.password)
    const days = (Date.parse(a.expires) - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.99)
    expect(days).toBeLessThanOrEqual(7)
    expect(a.id).not.toBe(b.id)
    expect(a.token).not.toBe(b.token)
    expect((await localStore.getTrip('alps-2026'))!.links.map((l) => l.name)).toEqual(['lena & jo', 'mum'])
    expect(await localStore.getTripByToken(b.token)).toMatchObject({ slug: 'alps-2026' })
    expect(await localStore.getTripByToken('nope')).toBeNull()
    expect(await localStore.createLink('nope', 'x')).toBeNull()
  })

  it('adds and removes photos, keeping trip order and ignoring unknown ids', async () => {
    const l = (await localStore.createLink('alps-2026', 'x'))!
    await localStore.setLinkPhotos('alps-2026', l.id, ['img10', 'dup', 'missing'], true)
    await localStore.setLinkPhotos('alps-2026', l.id, ['dup'], true)
    expect((await localStore.getTrip('alps-2026'))!.links[0].photos).toEqual(['dup', 'img10'])
    await localStore.setLinkPhotos('alps-2026', l.id, ['dup'], false)
    expect((await localStore.getTrip('alps-2026'))!.links[0].photos).toEqual(['img10'])
  })

  it('renames, sets downloads and deletes', async () => {
    const l = (await localStore.createLink('alps-2026', 'x'))!
    await localStore.updateLink('alps-2026', l.id, { name: '  mum ', downloads: true })
    const after = (await localStore.getTrip('alps-2026'))!.links[0]
    expect(after).toMatchObject({ id: l.id, token: l.token, name: 'mum', downloads: true })
    await localStore.deleteLink('alps-2026', l.id)
    expect((await localStore.getTrip('alps-2026'))!.links).toEqual([])
    expect(await localStore.getTripByToken(l.token)).toBeNull()
  })

  it('sets a new password and end', async () => {
    const l = (await localStore.createLink('alps-2026', 'x'))!
    await localStore.updateLink('alps-2026', l.id, { password: 'new-pass-word-12', expires: '2030-01-01T00:00:00.000Z' })
    expect((await localStore.getTrip('alps-2026'))!.links[0]).toMatchObject({ token: l.token, password: 'new-pass-word-12', expires: '2030-01-01T00:00:00.000Z' })
  })

  it('gives links saved before passwords a password and a week', async () => {
    const l = (await localStore.createLink('alps-2026', 'x'))!
    const s = JSON.parse(await readFile(data, 'utf8'))
    delete s.trips['alps-2026'].links[0].password
    delete s.trips['alps-2026'].links[0].expires
    await writeFile(data, JSON.stringify(s))
    vi.resetModules()
    const { localStore: fresh } = await import('./local')
    const after = (await fresh.getTrip('alps-2026'))!.links[0]
    expect(after.token).toBe(l.token)
    expect(after.password).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/)
    expect(Date.parse(after.expires)).toBeGreaterThan(Date.now() + 6.99 * 86_400_000)
    expect(JSON.parse(await readFile(data, 'utf8')).trips['alps-2026'].links[0].password).toBe(after.password)
  })

  it('ignores unknown trips and links', async () => {
    await localStore.updateLink('alps-2026', 'nope', { name: 'x' })
    await localStore.setLinkPhotos('nope', 'nope', ['dup'], true)
    await localStore.deleteLink('nope', 'nope')
    expect((await localStore.getTrip('alps-2026'))!.links).toEqual([])
  })

  it('turns an old link-only trip into a private trip with one link', async () => {
    await localStore.listTrips()
    const s = JSON.parse(await readFile(data, 'utf8'))
    Object.assign(s.trips['alps-2026'], { visibility: 'link', token: 'old-token', downloads: true })
    s.trips['alps-2026'].photos.img2.hidden = true
    s.trips['berlin-2025'].token = 'gone'
    delete s.trips['alps-2026'].links
    delete s.trips['berlin-2025'].links
    await writeFile(data, JSON.stringify(s))
    vi.resetModules()
    const { localStore: fresh } = await import('./local')
    const t = (await fresh.getTripByToken('old-token'))!
    expect(t).toMatchObject({ slug: 'alps-2026', visibility: 'private', downloads: false })
    expect(t.links).toMatchObject([{ name: 'link', token: 'old-token', downloads: true, photos: ['dup', 'dup-2', 'img1', 'img10'] }])
    expect((await fresh.getTrip('berlin-2025'))!.links).toEqual([])
    expect(await fresh.getTripByToken('gone')).toBeNull()
  })
})

describe('trip order', () => {
  const slugs = async (s = localStore) => (await s.listTrips()).map((t) => t.slug)

  it('follows the saved order, and a reload keeps it', async () => {
    await localStore.orderTrips(['lisbon-2025', 'alps-2026', 'berlin-2025', 'nowhere'])
    expect(await slugs()).toEqual(['lisbon-2025', 'alps-2026', 'berlin-2025'])
    expect(JSON.parse(await readFile(data, 'utf8')).order).toEqual(['lisbon-2025', 'alps-2026', 'berlin-2025'])
    vi.resetModules()
    expect(await slugs((await import('./local')).localStore)).toEqual(['lisbon-2025', 'alps-2026', 'berlin-2025'])
  })

  it('puts a new trip first, and keeps its place when it moves to its name', async () => {
    await localStore.orderTrips(['lisbon-2025', 'alps-2026', 'berlin-2025'])
    const slug = await localStore.createTrip('new trip')
    expect(await slugs()).toEqual([slug, 'lisbon-2025', 'alps-2026', 'berlin-2025'])
    await localStore.orderTrips(['lisbon-2025', slug, 'alps-2026', 'berlin-2025'])
    expect(await localStore.moveTrip(slug, 'japan 2027')).toBe('japan-2027')
    expect(await slugs()).toEqual(['lisbon-2025', 'japan-2027', 'alps-2026', 'berlin-2025'])
  })

  it('drops a deleted trip from the order', async () => {
    await localStore.orderTrips(['lisbon-2025', 'berlin-2025', 'alps-2026'])
    await localStore.deleteTrip('berlin-2025')
    expect(JSON.parse(await readFile(data, 'utf8')).order).toEqual(['lisbon-2025', 'alps-2026'])
  })
})

describe('trips made on the site', () => {
  it('starts empty and private, and is listed', async () => {
    const slug = await localStore.createTrip('new trip')
    expect(slug).toBe('new-trip')
    expect(await localStore.getTrip(slug)).toMatchObject({ name: 'new trip', visibility: 'private', downloads: false, photos: [], links: [], made: true })
    expect((await localStore.listTrips()).map((t) => t.slug)).toContain('new-trip')
    expect(await readdir(root)).not.toContain('new trip')
  })

  it('gets a free slug', async () => {
    expect(await localStore.createTrip('new trip')).toBe('new-trip')
    expect(await localStore.createTrip('new trip')).toBe('new-trip-2')
    expect(await localStore.createTrip('alps 2026')).toBe('alps-2026-2')
  })

  it('moves to the slug of its name while empty', async () => {
    const slug = await localStore.createTrip('new trip')
    await localStore.updateTrip(slug, { name: 'japan 2027' })
    expect(await localStore.moveTrip(slug, 'japan 2027')).toBe('japan-2027')
    expect(await localStore.getTrip(slug)).toBeNull()
    expect(await localStore.getTrip('japan-2027')).toMatchObject({ name: 'japan 2027', made: true })
    expect((await localStore.listTrips()).map((t) => t.slug)[0]).toBe('japan-2027')
  })

  it("never takes another trip's slug", async () => {
    const slug = await localStore.createTrip('new trip')
    expect(await localStore.moveTrip(slug, 'alps 2026')).toBe('alps-2026-2')
    expect((await localStore.getTrip('alps-2026'))!.photos.length).toBe(5)
  })

  it('stays put once it has a link, and folder trips never move', async () => {
    const slug = await localStore.createTrip('new trip')
    await localStore.createLink(slug, 'mum')
    expect(await localStore.moveTrip(slug, 'japan 2027')).toBe(slug)
    expect(await localStore.moveTrip('lisbon-2025', 'portugal')).toBe('lisbon-2025')
    expect(await localStore.moveTrip('nope', 'x')).toBe('nope')
  })

  it('leaves folder trips unmarked', async () => {
    expect((await localStore.getTrip('lisbon-2025'))!.made).toBeFalsy()
  })
})

describe('uploads', () => {
  it('adds a photo to a site-made trip, hidden, at the end', async () => {
    const slug = await localStore.createTrip('new trip')
    const a = await localStore.addPhoto(slug, 'IMG_0001.JPG', await jpeg(300, 200))
    const b = await localStore.addPhoto(slug, 'IMG_0002.jpg', await jpeg(200, 300))
    expect(a).toMatchObject({ id: 'img-0001', width: 300, height: 200, hidden: true })
    expect(b).toMatchObject({ id: 'img-0002', width: 200, height: 300, hidden: true })
    expect((await localStore.getTrip(slug))!.photos.map((p) => p.id)).toEqual(['img-0001', 'img-0002'])
  })

  it('adds to a folder trip without writing to the folder', async () => {
    const before = await readdir(path.join(root, 'lisbon 2025'))
    await localStore.updateTrip('lisbon-2025', { order: ['a'] })
    await localStore.addPhoto('lisbon-2025', 'z.jpg', await jpeg(300, 200))
    await localStore.addPhoto('lisbon-2025', 'b.jpg', await jpeg(300, 200))
    expect((await localStore.getTrip('lisbon-2025'))!.photos.map((p) => p.id)).toEqual(['a', 'z', 'b'])
    expect(await readdir(path.join(root, 'lisbon 2025'))).toEqual(before)
  })

  it('never reuses an id', async () => {
    const p = await localStore.addPhoto('lisbon-2025', 'a.jpg', await jpeg(300, 200))
    const q = await localStore.addPhoto('lisbon-2025', 'a.jpeg', await jpeg(300, 200))
    expect([p!.id, q!.id]).toEqual(['a-2', 'a-3'])
    expect((await localStore.getTrip('lisbon-2025'))!.photos.map((x) => x.id)).toEqual(['a', 'a-2', 'a-3'])
  })

  it('refuses files that are not jpegs, and unknown trips', async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).png().toBuffer()
    expect(await localStore.addPhoto('lisbon-2025', 'x.jpg', png)).toBeNull()
    expect(await localStore.addPhoto('lisbon-2025', 'x.jpg', Buffer.from('not an image'))).toBeNull()
    expect(await localStore.addPhoto('nope', 'x.jpg', await jpeg(10, 10))).toBeNull()
    expect((await localStore.getTrip('lisbon-2025'))!.photos.length).toBe(1)
  })

  it('serves uploaded photos', async () => {
    const slug = await localStore.createTrip('new trip')
    await localStore.addPhoto(slug, 'a.jpg', await jpeg(300, 200))
    const t = (await localStore.getTrip(slug))!
    const img = await sharp(await localStore.image(t, t.photos[0], '640')).metadata()
    expect([img.format, img.width]).toEqual(['webp', 300])
  })
})

describe('deleting', () => {
  it('drops folder photos from the site but never from the folder', async () => {
    const l = (await localStore.createLink('alps-2026', 'mum'))!
    await localStore.setLinkPhotos('alps-2026', l.id, ['img1', 'img2'], true)
    await localStore.updateTrip('alps-2026', { order: ['img2', 'img1'] })
    await localStore.deletePhotos('alps-2026', ['img2', 'nope'])
    const fresh = await reload()
    const t = (await fresh.getTrip('alps-2026'))!
    expect(t.photos.map((p) => p.id)).toEqual(['img1', 'dup', 'dup-2', 'img10'])
    expect(t.links[0].photos).toEqual(['img1'])
    expect(await readdir(path.join(root, 'alps 2026'))).toContain('img2.JPG')
  })

  it('removes uploaded files', async () => {
    const p = (await localStore.addPhoto('lisbon-2025', 'x.jpg', await jpeg(30, 20)))!
    await localStore.deletePhotos('lisbon-2025', [p.id])
    expect((await localStore.getTrip('lisbon-2025'))!.photos.map((x) => x.id)).toEqual(['a'])
    expect(await readdir(path.join(dir, 'uploads', 'lisbon-2025'))).toEqual([])
  })

  it("a new upload never takes a deleted photo's id", async () => {
    await localStore.deletePhotos('lisbon-2025', ['a'])
    const p = (await localStore.addPhoto('lisbon-2025', 'a.jpg', await jpeg(30, 20)))!
    expect(p.id).toBe('a-2')
    expect((await localStore.getTrip('lisbon-2025'))!.photos.map((x) => x.id)).toEqual(['a-2'])
  })

  it('keeps a folder trip gone, folder and all left alone', async () => {
    await localStore.deleteTrip('berlin-2025')
    const fresh = await reload()
    expect(await fresh.getTrip('berlin-2025')).toBeNull()
    expect((await fresh.listTrips()).map((t) => t.slug)).toEqual(['alps-2026', 'lisbon-2025'])
    expect(await readdir(path.join(root, 'berlin 2025'))).toEqual(['a.jpg'])
    expect(await fresh.createTrip('berlin 2025')).toBe('berlin-2025-2')
  })

  it('deletes a site-made trip with its uploads', async () => {
    const slug = await localStore.createTrip('new trip')
    await localStore.addPhoto(slug, 'a.jpg', await jpeg(30, 20))
    await localStore.deleteTrip(slug)
    expect(await localStore.getTrip(slug)).toBeNull()
    expect(await readdir(path.join(dir, 'uploads'))).not.toContain(slug)
    expect(JSON.parse(await readFile(data, 'utf8')).trips[slug]).toBeUndefined()
    expect(await localStore.createTrip('new trip')).toBe('new-trip')
  })

  it('ignores unknown trips', async () => {
    await localStore.deleteTrip('nope')
    await localStore.deletePhotos('nope', ['a'])
    expect((await localStore.listTrips()).length).toBe(3)
  })
})

describe('songs', () => {
  const mp3 = (n: number) => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(97, n)])
  const files = () => readdir(path.join(dir, 'uploads', 'lisbon-2025'))

  it('keeps one song per trip and reads parts of it', async () => {
    expect((await localStore.getTrip('lisbon-2025'))!.song).toBeUndefined()
    const song = (await localStore.addSong('lisbon-2025', '01 fado.mp3', 200.5, mp3(1)))!
    expect(song).toEqual({ name: 'fado', type: 'audio/mpeg', version: expect.stringMatching(/^[a-z0-9]+$/), bytes: 100, seconds: 200.5, start: 0 })
    const fresh = await reload()
    const t = (await fresh.getTrip('lisbon-2025'))!
    expect(t.song).toEqual(song)
    expect(t.photos.map((p) => p.id)).toEqual(['a'])
    expect(await fresh.songPart(t, 0, 2)).toEqual(Buffer.from('ID3'))
    expect(await fresh.songPart(t, 98, 99)).toEqual(Buffer.from([1, 1]))
  })

  it('replaces the file, and keeps the old song when the new one is refused', async () => {
    const first = (await localStore.addSong('lisbon-2025', 'a.mp3', 200, mp3(1)))!
    expect(await localStore.addSong('lisbon-2025', 'b.mp3', 200, await jpeg(10, 10))).toBeNull()
    expect((await localStore.getTrip('lisbon-2025'))!.song).toEqual(first)
    const second = (await localStore.addSong('lisbon-2025', 'b.mp3', 200, mp3(2)))!
    expect(second.version).not.toBe(first.version)
    expect(await files()).toEqual([`song-${second.version}.mp3`])
    // the same file again
    expect(await localStore.addSong('lisbon-2025', 'b.mp3', 200, mp3(2))).toEqual(second)
    expect(await files()).toEqual([`song-${second.version}.mp3`])
  })

  it('saves where it starts, with 10 s left to play', async () => {
    await localStore.setSongStart('lisbon-2025', 5)
    await localStore.addSong('lisbon-2025', 'a.mp3', 60, mp3(1))
    await localStore.setSongStart('lisbon-2025', 42)
    expect((await localStore.getTrip('lisbon-2025'))!.song!.start).toBe(42)
    await localStore.setSongStart('lisbon-2025', 59)
    expect((await localStore.getTrip('lisbon-2025'))!.song!.start).toBe(50)
  })

  it('removes the song with its file', async () => {
    await localStore.removeSong('lisbon-2025')
    await localStore.addSong('lisbon-2025', 'a.mp3', 60, mp3(1))
    const t = (await localStore.getTrip('lisbon-2025'))!
    await localStore.removeSong('lisbon-2025')
    expect((await localStore.getTrip('lisbon-2025'))!.song).toBeUndefined()
    expect(await files()).toEqual([])
    await expect(localStore.songPart(t, 0, 1)).rejects.toThrow()
  })

  it('goes with its trip, which keeps its slug while it has one', async () => {
    expect(await localStore.addSong('nope', 'a.mp3', 60, mp3(1))).toBeNull()
    const slug = await localStore.createTrip('new trip')
    await localStore.addSong(slug, 'a.mp3', 60, mp3(1))
    expect(await localStore.moveTrip(slug, 'porto 2027')).toBe(slug)
    await localStore.deleteTrip(slug)
    expect(await readdir(path.join(dir, 'uploads'))).not.toContain(slug)
  })
})

describe('images', () => {
  it('renders sizes on demand and caches them by version', async () => {
    const t = (await localStore.getTrip('alps-2026'))!
    const p = t.photos.find((x) => x.id === 'img2')!
    const small = await sharp(await localStore.image(t, p, '640')).metadata()
    expect([small.format, small.width, small.height]).toEqual(['webp', 200, 300])
    expect((await sharp(await localStore.image(t, p, 'dl')).metadata()).format).toBe('jpeg')
    const cached = await readdir(path.join(dir, 'cache', 'alps-2026', 'img2', p.version))
    expect(cached.sort()).toEqual(['1280.webp', '2048.webp', '3000.webp', '640.webp', 'dl.jpg'])
  })

  it('refuses photos that are not on disk', async () => {
    const t = (await localStore.getTrip('alps-2026'))!
    await expect(localStore.image(t, { ...t.photos[0], id: 'gone' }, '640')).rejects.toThrow()
  })
})
