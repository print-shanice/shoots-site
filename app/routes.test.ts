import { existsSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/serve', () => ({ servePhoto: vi.fn(async () => new Response('ok')) }))
vi.mock('@/lib/store', () => ({ usingSupabase: true }))
vi.mock('@/lib/store/supabase', () => ({ ping: vi.fn() }))

const { servePhoto } = await import('@/lib/serve')
const { ping } = await import('@/lib/store/supabase')
const media = await import('./media/[slug]/[id]/[size]/route')
const download = await import('./download/[slug]/[id]/route')
const pingRoute = await import('./api/ping/route')
const robots = (await import('./robots')).default
const manifest = (await import('./manifest')).default

const params = <T>(p: T) => ({ params: Promise.resolve(p) })

describe('/media', () => {
  it.each(['640', '1280', '2048', '3000', 'og'])('serves size %s', async (size) => {
    const res = await media.GET(new Request('http://x/'), params({ slug: 's', id: 'i', size }))
    expect(res.status).toBe(200)
    expect(servePhoto).toHaveBeenCalledWith(expect.any(Request), 's', 'i', size)
  })

  it.each(['dl', '999', '..', 'og.jpg'])('404s for %j, so downloads only go through /download', async (size) => {
    const res = await media.GET(new Request('http://x/'), params({ slug: 's', id: 'i', size }))
    expect(res.status).toBe(404)
    expect(servePhoto).not.toHaveBeenCalled()
  })
})

describe('/download', () => {
  it('serves the download size', async () => {
    await download.GET(new Request('http://x/'), params({ slug: 's', id: 'i' }))
    expect(servePhoto).toHaveBeenCalledWith(expect.any(Request), 's', 'i', 'dl')
  })
})

describe('/api/ping', () => {
  const call = (auth?: string) => pingRoute.GET(new Request('http://x/api/ping', { headers: auth ? { authorization: auth } : {} }))

  it('needs the cron secret when one is set', async () => {
    vi.stubEnv('CRON_SECRET', 'cron-secret')
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    expect(ping).not.toHaveBeenCalled()
    expect((await call('Bearer cron-secret')).status).toBe(200)
    expect(ping).toHaveBeenCalledOnce()
  })
})

describe('robots', () => {
  it('keeps share links, sign-in, images and downloads out of search engines', () => {
    const rules = robots().rules
    const disallow = [rules].flat()[0].disallow
    expect(disallow).toEqual(expect.arrayContaining(['/t/', '/login', '/media/', '/download/']))
  })
})

describe('manifest', () => {
  it('opens as a standalone app, at the page that was saved', () => {
    const m = manifest()
    expect(m.display).toBe('standalone')
    expect(m.name).toBe('shoots')
    // a saved share link must open itself, not the front page
    expect(m.start_url).toBeUndefined()
    expect(m.icons?.length).toBeGreaterThan(0)
  })
  it('only lists png icons that exist, since safari rejects svg ones', () => {
    for (const { src, type } of manifest().icons ?? []) {
      expect(type).toBe('image/png')
      expect(existsSync(`app${src}`)).toBe(true)
    }
    expect(existsSync('app/favicon.ico')).toBe(true)
    expect(existsSync('app/icon.svg')).toBe(false)
  })
  it('shows the rabbit, not the tab icon, when installed', () => {
    expect(manifest().icons).toEqual([
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
      { src: '/apple-icon1.png', sizes: '512x512', type: 'image/png' },
    ])
  })
})
