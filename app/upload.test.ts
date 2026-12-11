import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ supabase: false, owner: true }))
const store = vi.hoisted(() => ({ addPhoto: vi.fn() }))
vi.mock('@/lib/store', () => ({
  store,
  get usingSupabase() {
    return state.supabase
  },
}))
vi.mock('@/lib/auth', () => ({ isOwner: vi.fn(async () => state.owner) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const { POST } = await import('./api/upload/[slug]/route')
const { revalidatePath } = await import('next/cache')

const send = (name: string, body: BodyInit = 'jpeg bytes', headers: Record<string, string> = {}) =>
  POST(new Request(`http://x/api/upload/alps-2026?name=${encodeURIComponent(name)}`, { method: 'POST', body, headers }), {
    params: Promise.resolve({ slug: 'alps-2026' }),
  })

beforeEach(() => {
  state.supabase = false
  state.owner = true
  store.addPhoto.mockResolvedValue({ id: 'img-1' })
})

describe('/api/upload', () => {
  it('adds the photo for the owner', async () => {
    const res = await send('IMG 1.jpg')
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: 'img-1' })
    expect(store.addPhoto).toHaveBeenCalledWith('alps-2026', 'IMG 1.jpg', Buffer.from('jpeg bytes'))
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('is not there for visitors, or online', async () => {
    state.owner = false
    expect((await send('a.jpg')).status).toBe(404)
    state.owner = true
    state.supabase = true
    expect((await send('a.jpg')).status).toBe(404)
    expect(store.addPhoto).not.toHaveBeenCalled()
  })

  it('refuses names that are not jpegs, and files the store refuses', async () => {
    expect((await send('a.png')).status).toBe(415)
    expect(store.addPhoto).not.toHaveBeenCalled()
    store.addPhoto.mockResolvedValue(null)
    expect((await send('a.jpg')).status).toBe(415)
  })

  it('refuses files over 50 MB and empty ones', async () => {
    expect((await send('a.jpg', 'x', { 'content-length': String(50 * 1024 * 1024 + 1) })).status).toBe(413)
    expect((await send('a.jpg', new Uint8Array(0))).status).toBe(413)
    expect(store.addPhoto).not.toHaveBeenCalled()
  })
})
