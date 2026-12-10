import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { link } from '@/test/fixtures'

const jar = vi.hoisted(() => ({
  cookies: new Map<string, { value: string; opts?: Record<string, unknown> }>(),
  headers: new Headers(),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)!.value } : undefined),
    set: (name: string, value: string, opts?: Record<string, unknown>) => jar.cookies.set(name, { value, opts }),
    delete: (name: string) => jar.cookies.delete(name),
  }),
  headers: async () => jar.headers,
}))

const PROD_PW = 'correct horse battery'
const PROD_SECRET = 'x'.repeat(32)

// auth reads NODE_ENV when it loads, so each environment gets a fresh copy of the module
async function load(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
  vi.resetModules()
  return import('./auth')
}

beforeEach(() => {
  jar.cookies.clear()
  jar.headers = new Headers()
})

describe('password', () => {
  it('falls back to "shoots" in development only', async () => {
    const dev = await load({ NODE_ENV: 'development', OWNER_PASSWORD: undefined })
    expect(dev.passwordMatches('shoots')).toBe(true)
    const prod = await load({ NODE_ENV: 'production', OWNER_PASSWORD: undefined })
    expect(prod.passwordMatches('shoots')).toBe(false)
    expect(prod.passwordMatches('')).toBe(false)
  })

  it('needs 12+ characters in production', async () => {
    const short = await load({ NODE_ENV: 'production', OWNER_PASSWORD: 'elevenchars' })
    expect(short.passwordMatches('elevenchars')).toBe(false)
    const ok = await load({ NODE_ENV: 'production', OWNER_PASSWORD: PROD_PW })
    expect(ok.passwordMatches(PROD_PW)).toBe(true)
    expect(ok.passwordMatches(PROD_PW + ' ')).toBe(false)
  })
})

describe('session', () => {
  const prod = { NODE_ENV: 'production', OWNER_PASSWORD: PROD_PW, SESSION_SECRET: PROD_SECRET }

  it('signs in with a secure http-only cookie', async () => {
    const auth = await load(prod)
    expect(await auth.isOwner()).toBe(false)
    await auth.startSession()
    const c = jar.cookies.get('shoots_owner')!
    expect(c.opts).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' })
    expect(c.value).not.toContain(PROD_PW)
    expect(await auth.isOwner()).toBe(true)
  })

  it('rejects a forged cookie', async () => {
    const auth = await load(prod)
    jar.cookies.set('shoots_owner', { value: 'forged' })
    expect(await auth.isOwner()).toBe(false)
  })

  it('signs everyone out when the password changes', async () => {
    await (await load(prod)).startSession()
    const changed = await load({ ...prod, OWNER_PASSWORD: 'a different password' })
    expect(await changed.isOwner()).toBe(false)
  })

  it('stays off in production without a 32+ character secret', async () => {
    for (const SESSION_SECRET of [undefined, 'too short']) {
      jar.cookies.clear()
      const auth = await load({ ...prod, SESSION_SECRET })
      await auth.startSession()
      expect(jar.cookies.size).toBe(0)
      expect(await auth.isOwner()).toBe(false)
    }
  })

  it('signs out', async () => {
    const auth = await load(prod)
    await auth.startSession()
    await auth.endSession()
    expect(await auth.isOwner()).toBe(false)
  })
})

describe('share link cookie', () => {
  const prod = { NODE_ENV: 'production', OWNER_PASSWORD: PROD_PW, SESSION_SECRET: PROD_SECRET }

  it('unlocks one link with a secure http-only cookie', async () => {
    const auth = await load(prod)
    const l = link()
    expect(await auth.linkUnlocked(l)).toBe(false)
    await auth.unlockLink(l)
    expect(jar.cookies.get('shoots_link_l1')!.opts).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' })
    expect(await auth.linkUnlocked(l)).toBe(true)
    expect(await auth.linkUnlocked(link({ id: 'l2' }))).toBe(false)
    expect(await auth.isOwner()).toBe(false)
  })

  it('asks again after a new password or address', async () => {
    const auth = await load(prod)
    await auth.unlockLink(link())
    expect(await auth.linkUnlocked(link({ password: 'other-pass-word-10' }))).toBe(false)
    expect(await auth.linkUnlocked(link({ token: 'tok456' }))).toBe(false)
  })

  it('rejects a forged cookie, and never unlocks a link without a password', async () => {
    const auth = await load(prod)
    jar.cookies.set('shoots_link_l1', { value: 'forged' })
    expect(await auth.linkUnlocked(link())).toBe(false)
    jar.cookies.clear()
    await auth.unlockLink(link({ password: '' }))
    expect(jar.cookies.size).toBe(0)
    expect(await auth.linkUnlocked(link({ password: '' }))).toBe(false)
  })

  it('stays locked in production without a 32+ character secret', async () => {
    const auth = await load({ ...prod, SESSION_SECRET: 'too short' })
    await auth.unlockLink(link())
    expect(jar.cookies.size).toBe(0)
    expect(await auth.linkUnlocked(link())).toBe(false)
  })
})

describe('sign-in rate limit', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('locks an address for 15 minutes after 5 failures', async () => {
    vi.useFakeTimers()
    const auth = await load({ NODE_ENV: 'production' })
    jar.headers = new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })

    for (let i = 0; i < 5; i++) {
      const { ok, key } = await auth.signInAllowed()
      expect(ok).toBe(true)
      expect(key).toBe('1.2.3.4')
      auth.noteFailure(key)
    }
    expect((await auth.signInAllowed()).ok).toBe(false)

    // another address is unaffected
    jar.headers = new Headers({ 'x-real-ip': '5.6.7.8' })
    expect(await auth.signInAllowed()).toEqual({ ok: true, key: '5.6.7.8' })

    // the lock lifts after the window
    jar.headers = new Headers({ 'x-forwarded-for': '1.2.3.4' })
    vi.advanceTimersByTime(15 * 60 * 1000 + 1)
    expect((await auth.signInAllowed()).ok).toBe(true)
  })

  it('counts each scope apart', async () => {
    const auth = await load({ NODE_ENV: 'production' })
    jar.headers = new Headers({ 'x-forwarded-for': '1.2.3.4' })
    for (let i = 0; i < 5; i++) auth.noteFailure((await auth.signInAllowed('link:')).key)
    expect(await auth.signInAllowed('link:')).toEqual({ ok: false, key: 'link:1.2.3.4' })
    expect((await auth.signInAllowed()).ok).toBe(true)
  })
})
