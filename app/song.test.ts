import { beforeEach, describe, expect, it, vi } from 'vitest'
import { song } from '@/test/fixtures'

const state = vi.hoisted(() => ({ supabase: false, owner: true }))
const store = vi.hoisted(() => ({ addSong: vi.fn(), getTrip: vi.fn() }))
vi.mock('@/lib/store', () => ({
  store,
  get usingSupabase() {
    return state.supabase
  },
}))
vi.mock('@/lib/auth', () => ({ isOwner: vi.fn(async () => state.owner), linkUnlocked: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { GET, POST } = await import('./song/[slug]/route')
const { revalidatePath } = await import('next/cache')

const ctx = { params: Promise.resolve({ slug: 'alps-2026' }) }
const send = (query: string, body: BodyInit = 'song bytes', headers: Record<string, string> = {}) =>
  POST(new Request(`http://x/song/alps-2026?${query}`, { method: 'POST', body, headers }), ctx)

beforeEach(() => {
  state.supabase = false
  state.owner = true
  store.addSong.mockResolvedValue(song())
})

describe('/song', () => {
  it('404s without a song', async () => {
    store.getTrip.mockResolvedValue(null)
    expect((await GET(new Request('http://x/song/alps-2026'), ctx)).status).toBe(404)
  })

  it('takes a local upload from the owner', async () => {
    expect((await send('name=a.mp3&seconds=200.5')).status).toBe(201)
    expect(store.addSong).toHaveBeenCalledWith('alps-2026', 'a.mp3', 200.5, Buffer.from('song bytes'))
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('takes no uploads from visitors, or online', async () => {
    state.owner = false
    expect((await send('name=a.mp3&seconds=200')).status).toBe(404)
    state.owner = true
    state.supabase = true
    expect((await send('name=a.mp3&seconds=200')).status).toBe(404)
    expect(store.addSong).not.toHaveBeenCalled()
  })

  it('refuses other files, sizes and lengths', async () => {
    expect((await send('name=a.wav&seconds=200')).status).toBe(415)
    expect((await send('name=a.mp3')).status).toBe(415)
    expect((await send('name=a.mp3&seconds=200', 'x', { 'content-length': String(20 * 1024 * 1024 + 1) })).status).toBe(413)
    expect((await send('name=a.mp3&seconds=200', new Uint8Array(0))).status).toBe(413)
    expect(store.addSong).not.toHaveBeenCalled()
    store.addSong.mockResolvedValue(null)
    expect((await send('name=a.mp3&seconds=200')).status).toBe(415)
  })
})
