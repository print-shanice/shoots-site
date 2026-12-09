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
  vi.stubEnv('SHOOTS_DIR', root)
  vi.stubEnv('SITE_DATA', data)
  vi.stubEnv('MEDIA_CACHE', path.join(dir, 'cache'))
  vi.resetModules()
  ;({ localStore } = await import('./local'))
})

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

  it('starts new trips private, without downloads, with a share token', async () => {
    const t = (await localStore.getTrip('lisbon-2025'))!
    expect(t).toMatchObject({ visibility: 'private', downloads: false, places: '' })
    expect(t.token).toMatch(/^[\w-]{12}$/)
    expect(await localStore.getTripByToken(t.token)).toMatchObject({ slug: 'lisbon-2025' })
    expect(await localStore.getTripByToken('nope')).toBeNull()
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

describe('saving settings', () => {
  it('updates a trip', async () => {
    const before = (await localStore.getTrip('alps-2026'))!
    await localStore.updateTrip('alps-2026', { visibility: 'public', places: '  zermatt  ', downloads: true, newToken: true })
    const after = (await localStore.getTrip('alps-2026'))!
    expect(after).toMatchObject({ visibility: 'public', places: 'zermatt', downloads: true })
    expect(after.token).not.toBe(before.token)
    expect(await localStore.getTripByToken(before.token)).toBeNull()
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
    await localStore.updateTrip('berlin-2025', { visibility: 'link' })
    vi.resetModules()
    const { localStore: fresh } = await import('./local')
    expect((await fresh.getTrip('berlin-2025'))!.visibility).toBe('link')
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
