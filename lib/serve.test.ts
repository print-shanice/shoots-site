import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Trip } from './types'
import { link, photo, trip } from '@/test/fixtures'

const state = vi.hoisted(() => ({ trip: null as Trip | null, owner: false, unlocked: true }))

vi.mock('./store', () => ({
  store: {
    getTrip: vi.fn(async (slug: string) => (state.trip?.slug === slug ? state.trip : null)),
    image: vi.fn(async () => Buffer.from('img')),
  },
}))
vi.mock('./auth', () => ({ isOwner: vi.fn(async () => state.owner), linkUnlocked: vi.fn(async () => state.unlocked) }))

const { servePhoto } = await import('./serve')
const { store } = await import('./store')

const get = (path: string, size: Parameters<typeof servePhoto>[3] = '640') => {
  const url = new URL(path, 'http://x')
  const [, , slug, id] = url.pathname.split('/')
  return servePhoto(new Request(url), slug, id, size)
}

beforeEach(() => {
  state.trip = trip({ photos: [photo('a'), photo('b', { hidden: true })] })
  state.owner = false
  state.unlocked = true
})

describe('servePhoto access', () => {
  it('serves public photos to anyone', async () => {
    const res = await get('/media/alps-2026/a/640?v=v1')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('img')
    expect(res.headers.get('content-type')).toBe('image/webp')
  })

  it.each([
    ['an unknown trip', '/media/nope/a/640'],
    ['an unknown photo', '/media/alps-2026/zz/640'],
    ['a hidden photo', '/media/alps-2026/b/640'],
  ])('404s for %s', async (_, path) => {
    const res = await get(path)
    expect(res.status).toBe(404)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('serves a link its photos, hidden or on a private trip', async () => {
    state.trip!.visibility = 'private'
    expect((await get('/media/alps-2026/a/640')).status).toBe(404)
    expect((await get('/media/alps-2026/a/640?k=wrong')).status).toBe(404)
    expect((await get('/media/alps-2026/a/640?k=tok123')).status).toBe(200)
    expect((await get('/media/alps-2026/b/640?k=tok123')).status).toBe(200)
  })

  it('404s photos that are not in the link', async () => {
    state.trip = trip({ visibility: 'private', photos: [photo('a'), photo('b', { hidden: true }), photo('c')], links: [link({ photos: ['a'] })] })
    expect((await get('/media/alps-2026/b/640?k=tok123')).status).toBe(404)
    expect((await get('/media/alps-2026/c/640?k=tok123')).status).toBe(404)
  })

  it('needs the link password entered first', async () => {
    state.trip!.visibility = 'private'
    state.trip!.links = [link({ downloads: true })]
    state.unlocked = false
    expect((await get('/media/alps-2026/a/640?k=tok123')).status).toBe(404)
    expect((await get('/download/alps-2026/a?k=tok123', 'dl')).status).toBe(404)
  })

  it('does not take a token from another trip', async () => {
    state.trip = trip({ visibility: 'private', links: [link({ token: 'mine' })] })
    expect((await get('/media/alps-2026/a/640?k=tok123')).status).toBe(404)
  })

  it('never serves private trips to visitors without a link', async () => {
    state.trip!.visibility = 'private'
    state.trip!.links = []
    expect((await get('/media/alps-2026/a/640?k=tok123')).status).toBe(404)
  })

  it('lets the owner see private trips and hidden photos', async () => {
    state.trip!.visibility = 'private'
    state.owner = true
    expect((await get('/media/alps-2026/a/640')).status).toBe(200)
    expect((await get('/media/alps-2026/b/640')).status).toBe(200)
  })

  it('404s when the image is missing from storage', async () => {
    vi.mocked(store.image).mockRejectedValueOnce(new Error('missing'))
    expect((await get('/media/alps-2026/a/640?v=v1')).status).toBe(404)
  })
})

describe('servePhoto downloads', () => {
  it('needs downloads turned on', async () => {
    expect((await get('/download/alps-2026/a', 'dl')).status).toBe(404)
    state.trip!.downloads = true
    const res = await get('/download/alps-2026/a?v=v1', 'dl')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="alps-2026-a.jpg"')
  })

  it('follows the link for link holders', async () => {
    state.trip!.downloads = true
    expect((await get('/download/alps-2026/b?k=tok123', 'dl')).status).toBe(404)
    state.trip!.downloads = false
    state.trip!.links = [link({ downloads: true })]
    expect((await get('/download/alps-2026/b?k=tok123', 'dl')).status).toBe(200)
    // a public photo still downloads through the link when the link allows it
    expect((await get('/download/alps-2026/a?k=tok123', 'dl')).status).toBe(200)
  })

  it('lets a public photo download publicly even when the link does not allow it', async () => {
    state.trip!.downloads = true
    expect((await get('/download/alps-2026/a?k=tok123', 'dl')).status).toBe(200)
  })

  it('lets the owner download with downloads off', async () => {
    state.owner = true
    state.trip!.visibility = 'private'
    expect((await get('/download/alps-2026/a', 'dl')).status).toBe(200)
  })

  it('keeps file names that already start with the trip', async () => {
    state.trip = trip({ downloads: true, photos: [photo('alps-2026-1-of-3')] })
    const res = await get('/download/alps-2026/alps-2026-1-of-3', 'dl')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="alps-2026-1-of-3.jpg"')
  })
})

describe('servePhoto caching', () => {
  it('caches current public photos forever, publicly', async () => {
    const res = await get('/media/alps-2026/a/640?v=v1')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(res.headers.get('vercel-cdn-cache-control')).toBe('max-age=86400')
  })

  it('keeps restricted photos out of shared caches', async () => {
    state.trip!.visibility = 'private'
    const res = await get('/media/alps-2026/a/640?v=v1&k=tok123')
    expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable')
    expect(res.headers.get('vercel-cdn-cache-control')).toBeNull()
  })

  it('does not cache stale or unversioned urls', async () => {
    expect((await get('/media/alps-2026/a/640?v=old')).headers.get('cache-control')).toBe('no-cache')
    expect((await get('/media/alps-2026/a/640')).headers.get('cache-control')).toBe('no-cache')
  })

  it('skips the session check for public photos', async () => {
    const { isOwner } = await import('./auth')
    await get('/media/alps-2026/a/640?v=v1')
    expect(isOwner).not.toHaveBeenCalled()
  })
})
