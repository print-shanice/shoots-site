import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { trip } from '@/test/fixtures'

const auth = vi.hoisted(() => ({
  owner: true,
  allowed: true,
  isOwner: vi.fn(),
  signInAllowed: vi.fn(),
  passwordMatches: vi.fn((pw: string) => pw === 'right password'),
  noteFailure: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
}))
const store = vi.hoisted(() => ({
  getTrip: vi.fn(),
  updateTrip: vi.fn(),
  updatePhoto: vi.fn(),
  updatePhotos: vi.fn(),
}))

vi.mock('@/lib/auth', () => auth)
vi.mock('@/lib/store', () => ({ store }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`)
  }),
}))

const actions = await import('./actions')
const { revalidatePath } = await import('next/cache')

beforeEach(() => {
  auth.owner = true
  auth.allowed = true
  auth.isOwner.mockImplementation(async () => auth.owner)
  auth.signInAllowed.mockImplementation(async () => ({ ok: auth.allowed, key: '1.2.3.4' }))
  store.getTrip.mockResolvedValue(trip())
})

afterEach(() => {
  vi.useRealTimers()
})

const form = (password: string) => {
  const f = new FormData()
  f.set('password', password)
  return f
}

describe('owner check', () => {
  const calls: [string, () => Promise<unknown>][] = [
    ['setVisibility', () => actions.setVisibility('alps-2026', 'public')],
    ['newLink', () => actions.newLink('alps-2026')],
    ['setDownloads', () => actions.setDownloads('alps-2026', true)],
    ['setPlaces', () => actions.setPlaces('alps-2026', 'x')],
    ['setOrder', () => actions.setOrder('alps-2026', ['a'])],
    ['setHidden', () => actions.setHidden('alps-2026', 'a', true)],
    ['setHiddenMany', () => actions.setHiddenMany('alps-2026', ['a'], true)],
    ['makeCover', () => actions.makeCover('alps-2026', 'c')],
    ['setPhotoPlace', () => actions.setPhotoPlace('alps-2026', 'a', 'x')],
  ]

  it.each(calls)('%s refuses visitors and changes nothing', async (_, call) => {
    auth.owner = false
    await expect(call()).rejects.toThrow('sign in first')
    expect(store.updateTrip).not.toHaveBeenCalled()
    expect(store.updatePhoto).not.toHaveBeenCalled()
    expect(store.updatePhotos).not.toHaveBeenCalled()
  })

  it.each(calls)('%s saves and refreshes for the owner', async (_, call) => {
    await call()
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })
})

describe('input validation', () => {
  it('only accepts known visibilities', async () => {
    await actions.setVisibility('alps-2026', 'everyone' as never)
    expect(store.updateTrip).not.toHaveBeenCalled()
    await actions.setVisibility('alps-2026', 'link')
    expect(store.updateTrip).toHaveBeenCalledWith('alps-2026', { visibility: 'link' })
  })

  it('treats anything but true as false for flags', async () => {
    await actions.setDownloads('alps-2026', 'yes' as never)
    expect(store.updateTrip).toHaveBeenLastCalledWith('alps-2026', { downloads: false })
    await actions.setHidden('alps-2026', 'a', 1 as never)
    expect(store.updatePhoto).toHaveBeenLastCalledWith('alps-2026', 'a', { hidden: false })
  })

  it('caps text lengths', async () => {
    await actions.setPlaces('alps-2026', 'p'.repeat(500))
    expect(store.updateTrip.mock.lastCall![1].places).toHaveLength(200)
    await actions.setPhotoPlace('alps-2026', 'a', 'p'.repeat(500))
    expect(store.updatePhoto.mock.lastCall![2].place).toHaveLength(120)
  })

  it.each([
    ['not a list', 'a' as never],
    ['non-string ids', [1, 2] as never],
    ['too many ids', Array.from({ length: 5001 }, (_, i) => String(i))],
  ])('ignores id lists that are %s', async (_, ids) => {
    await actions.setOrder('alps-2026', ids)
    await actions.setHiddenMany('alps-2026', ids, true)
    expect(store.updateTrip).not.toHaveBeenCalled()
    expect(store.updatePhotos).not.toHaveBeenCalled()
  })
})

describe('makeCover', () => {
  it('moves the photo to the front, keeping the rest in order', async () => {
    await actions.makeCover('alps-2026', 'c')
    expect(store.updateTrip).toHaveBeenCalledWith('alps-2026', { order: ['c', 'a', 'b'] })
  })

  it('ignores unknown trips and photos', async () => {
    await actions.makeCover('alps-2026', 'nope')
    store.getTrip.mockResolvedValue(null)
    await actions.makeCover('nope', 'a')
    expect(store.updateTrip).not.toHaveBeenCalled()
  })
})

describe('signIn', () => {
  it('signs in and goes home with the right password', async () => {
    await expect(actions.signIn(null, form('right password'))).rejects.toThrow('redirect /')
    expect(auth.startSession).toHaveBeenCalled()
  })

  it('counts a wrong password and says so', async () => {
    vi.useFakeTimers()
    const result = actions.signIn(null, form('wrong'))
    await vi.runAllTimersAsync()
    expect(await result).toBe('wrong password, try again')
    expect(auth.noteFailure).toHaveBeenCalledWith('1.2.3.4')
    expect(auth.startSession).not.toHaveBeenCalled()
  })

  it('does not check the password while locked out', async () => {
    auth.allowed = false
    expect(await actions.signIn(null, form('right password'))).toBe('too many tries. wait 15 minutes')
    expect(auth.passwordMatches).not.toHaveBeenCalled()
    expect(auth.startSession).not.toHaveBeenCalled()
  })

  it('only compares the first 200 characters', async () => {
    vi.useFakeTimers()
    const result = actions.signIn(null, form('x'.repeat(10_000)))
    await vi.runAllTimersAsync()
    await result
    expect(auth.passwordMatches).toHaveBeenCalledWith('x'.repeat(200))
  })
})

describe('signOut', () => {
  it('ends the session and goes home', async () => {
    await expect(actions.signOut()).rejects.toThrow('redirect /')
    expect(auth.endSession).toHaveBeenCalled()
  })
})
