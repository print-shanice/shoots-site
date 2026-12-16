import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { link, song, trip } from '@/test/fixtures'

const auth = vi.hoisted(() => ({
  owner: true,
  allowed: true,
  isOwner: vi.fn(),
  signInAllowed: vi.fn(),
  passwordMatches: vi.fn((pw: string) => pw === 'right password'),
  noteFailure: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
  unlockLink: vi.fn(),
}))
const store = vi.hoisted(() => ({
  getTrip: vi.fn(),
  getTripByToken: vi.fn(),
  updateTrip: vi.fn(),
  updatePhoto: vi.fn(),
  updatePhotos: vi.fn(),
  createLink: vi.fn(),
  updateLink: vi.fn(),
  setLinkPhotos: vi.fn(),
  deleteLink: vi.fn(),
  createTrip: vi.fn(),
  moveTrip: vi.fn(),
  addPhoto: vi.fn(),
  deletePhotos: vi.fn(),
  deleteTrip: vi.fn(),
  listTrips: vi.fn(),
  orderTrips: vi.fn(),
  addSong: vi.fn(),
  setSongStart: vi.fn(),
  removeSong: vi.fn(),
  incoming: undefined as undefined | { target: ReturnType<typeof vi.fn>; take: ReturnType<typeof vi.fn>; drop: ReturnType<typeof vi.fn> },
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
  store.getTripByToken.mockImplementation(async (token: string) => (token === 'tok123' ? trip() : null))
  store.createLink.mockImplementation(async (_: string, name: string) => ({ id: 'new', token: 't', name, downloads: false, photos: [] }))
  store.createTrip.mockResolvedValue('new-trip')
  store.moveTrip.mockImplementation(async (slug: string) => slug)
  store.addPhoto.mockResolvedValue({ id: 'img-1' })
  store.listTrips.mockResolvedValue(['china-2026', 'europe-2026', 'korea-2025'].map((slug) => trip({ slug })))
  store.incoming = undefined
})

afterEach(() => {
  vi.useRealTimers()
})

const MB = 1024 * 1024

const form = (password: string) => {
  const f = new FormData()
  f.set('password', password)
  return f
}

describe('owner check', () => {
  const calls: [string, () => Promise<unknown>][] = [
    ['setVisibility', () => actions.setVisibility('alps-2026', 'public')],
    ['createLink', () => actions.createLink('alps-2026')],
    ['renameLink', () => actions.renameLink('alps-2026', 'l1', 'mum')],
    ['setLinkDownloads', () => actions.setLinkDownloads('alps-2026', 'l1', true)],
    ['setLinkPhotos', () => actions.setLinkPhotos('alps-2026', 'l1', ['a'], true)],
    ['newLinkPassword', () => actions.newLinkPassword('alps-2026', 'l1')],
    ['extendLink', () => actions.extendLink('alps-2026', 'l1')],
    ['deleteLink', () => actions.deleteLink('alps-2026', 'l1')],
    ['setDownloads', () => actions.setDownloads('alps-2026', true)],
    ['setPlaces', () => actions.setPlaces('alps-2026', 'x')],
    ['renameTrip', () => actions.renameTrip('alps-2026', 'x')],
    ['setOrder', () => actions.setOrder('alps-2026', ['a'])],
    ['movePhoto', () => actions.movePhoto('alps-2026', 'c', 'a', 'before')],
    ['setHidden', () => actions.setHidden('alps-2026', 'a', true)],
    ['setHiddenMany', () => actions.setHiddenMany('alps-2026', ['a'], true)],
    ['makeCover', () => actions.makeCover('alps-2026', 'c')],
    ['setPhotoPlace', () => actions.setPhotoPlace('alps-2026', 'a', 'x')],
    ['createTrip', () => actions.createTrip()],
    ['deletePhotos', () => actions.deletePhotos('alps-2026', ['a'])],
    ['deleteTrip', () => actions.deleteTrip('alps-2026')],
    ['orderTrips', () => actions.orderTrips(['korea-2025'])],
    ['setSongStart', () => actions.setSongStart('alps-2026', 42)],
    ['removeSong', () => actions.removeSong('alps-2026')],
  ]

  it.each(calls)('%s refuses visitors and changes nothing', async (_, call) => {
    auth.owner = false
    await expect(call()).rejects.toThrow('sign in first')
    expect(store.updateTrip).not.toHaveBeenCalled()
    expect(store.updatePhoto).not.toHaveBeenCalled()
    expect(store.updatePhotos).not.toHaveBeenCalled()
    for (const f of [store.createLink, store.updateLink, store.setLinkPhotos, store.deleteLink]) expect(f).not.toHaveBeenCalled()
    for (const f of [store.createTrip, store.moveTrip, store.addPhoto, store.deletePhotos, store.deleteTrip, store.orderTrips, store.setSongStart, store.removeSong]) expect(f).not.toHaveBeenCalled()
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
    await actions.setVisibility('alps-2026', 'link' as never)
    expect(store.updateTrip).not.toHaveBeenCalled()
    await actions.setVisibility('alps-2026', 'private')
    expect(store.updateTrip).toHaveBeenCalledWith('alps-2026', { visibility: 'private' })
  })

  it('treats anything but true as false for flags', async () => {
    await actions.setDownloads('alps-2026', 'yes' as never)
    expect(store.updateTrip).toHaveBeenLastCalledWith('alps-2026', { downloads: false })
    await actions.setHidden('alps-2026', 'a', 1 as never)
    expect(store.updatePhoto).toHaveBeenLastCalledWith('alps-2026', 'a', { hidden: false })
    await actions.setLinkDownloads('alps-2026', 'l1', 'yes' as never)
    expect(store.updateLink).toHaveBeenLastCalledWith('alps-2026', 'l1', { downloads: false })
  })

  it('renames trips, one clean line', async () => {
    await actions.renameTrip('alps-2026', '  seoul\n busan ')
    expect(store.updateTrip).toHaveBeenLastCalledWith('alps-2026', { name: 'seoul busan' })
  })

  it('ignores empty names', async () => {
    store.updateTrip.mockClear()
    await actions.renameTrip('alps-2026', '  \n ')
    expect(store.updateTrip).not.toHaveBeenCalled()
  })

  it('caps text lengths', async () => {
    await actions.renameTrip('alps-2026', 'n'.repeat(500))
    expect(store.updateTrip.mock.lastCall![1].name).toHaveLength(80)
    await actions.setPlaces('alps-2026', 'p'.repeat(500))
    expect(store.updateTrip.mock.lastCall![1].places).toHaveLength(200)
    await actions.setPhotoPlace('alps-2026', 'a', 'p'.repeat(500))
    expect(store.updatePhoto.mock.lastCall![2].place).toHaveLength(120)
    await actions.renameLink('alps-2026', 'l1', 'n'.repeat(500))
    expect(store.updateLink.mock.lastCall![2].name).toHaveLength(60)
  })

  it('keeps a link name when the new one is blank', async () => {
    await actions.renameLink('alps-2026', 'l1', '   ')
    expect(store.updateLink).not.toHaveBeenCalled()
  })

  it.each([
    ['not a list', 'a' as never],
    ['non-string ids', [1, 2] as never],
    ['too many ids', Array.from({ length: 5001 }, (_, i) => String(i))],
  ])('ignores id lists that are %s', async (_, ids) => {
    await actions.setOrder('alps-2026', ids)
    await actions.setHiddenMany('alps-2026', ids, true)
    await actions.setLinkPhotos('alps-2026', 'l1', ids, true)
    expect(store.updateTrip).not.toHaveBeenCalled()
    expect(store.updatePhotos).not.toHaveBeenCalled()
    expect(store.setLinkPhotos).not.toHaveBeenCalled()
  })
})

describe('moving a photo', () => {
  it('keeps hidden photos in the order', async () => {
    store.getTrip.mockResolvedValue(trip())
    await actions.movePhoto('alps-2026', 'c', 'a', 'before')
    expect(store.updateTrip).toHaveBeenLastCalledWith('alps-2026', { order: ['c', 'a', 'b'] })
    await actions.movePhoto('alps-2026', 'a', 'c', 'after')
    expect(store.updateTrip).toHaveBeenLastCalledWith('alps-2026', { order: ['b', 'c', 'a'] })
  })

  it('ignores photos and trips it does not know', async () => {
    store.getTrip.mockResolvedValue(trip())
    await actions.movePhoto('alps-2026', 'x', 'a', 'before')
    await actions.movePhoto('alps-2026', 'a', 'x', 'before')
    await actions.movePhoto('alps-2026', 'a', 'a', 'after')
    store.getTrip.mockResolvedValue(null)
    await actions.movePhoto('nope', 'a', 'c', 'before')
    expect(store.updateTrip).not.toHaveBeenCalled()
  })
})

describe('share links', () => {
  it('makes a new link with a name not yet used, and returns its id', async () => {
    store.getTrip.mockResolvedValue(trip({ links: [] }))
    expect(await actions.createLink('alps-2026')).toBe('new')
    expect(store.createLink).toHaveBeenLastCalledWith('alps-2026', 'new link')
    store.getTrip.mockResolvedValue(trip({ links: [link({ id: 'x', token: 'x', name: 'new link' })] }))
    await actions.createLink('alps-2026')
    expect(store.createLink).toHaveBeenLastCalledWith('alps-2026', 'new link 2')
  })

  it('stops at 50 links and ignores unknown trips', async () => {
    const links = Array.from({ length: 50 }, (_, i) => link({ id: `${i}`, token: `${i}`, name: `${i}` }))
    store.getTrip.mockResolvedValue(trip({ links }))
    expect(await actions.createLink('alps-2026')).toBeNull()
    store.getTrip.mockResolvedValue(null)
    expect(await actions.createLink('nope')).toBeNull()
    expect(store.createLink).not.toHaveBeenCalled()
  })

  it('only adds photos of this trip', async () => {
    await actions.setLinkPhotos('alps-2026', 'l1', ['c', 'elsewhere', 'a'], true)
    expect(store.setLinkPhotos).toHaveBeenCalledWith('alps-2026', 'l1', ['c', 'a'], true)
    await actions.setLinkPhotos('alps-2026', 'l1', ['b'], 'yes' as never)
    expect(store.setLinkPhotos).toHaveBeenLastCalledWith('alps-2026', 'l1', ['b'], false)
    store.getTrip.mockResolvedValue(null)
    await actions.setLinkPhotos('nope', 'l1', ['a'], true)
    expect(store.setLinkPhotos).toHaveBeenCalledTimes(2)
  })

  it('gives a link another week', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 12) })
    store.getTrip.mockResolvedValue(trip({ links: [link({ expires: '2026-12-12T12:00:00.000Z' })] }))
    await actions.extendLink('alps-2026', 'l1')
    expect(store.updateLink).toHaveBeenCalledWith('alps-2026', 'l1', { expires: '2026-12-19T12:00:00.000Z' })
    await actions.extendLink('alps-2026', 'nope')
    expect(store.updateLink).toHaveBeenCalledTimes(1)
  })

  it('makes a new password and deletes', async () => {
    await actions.newLinkPassword('alps-2026', 'l1')
    expect(store.updateLink).toHaveBeenCalledWith('alps-2026', 'l1', { password: expect.stringMatching(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/) })
    await actions.deleteLink('alps-2026', 'l1')
    expect(store.deleteLink).toHaveBeenCalledWith('alps-2026', 'l1')
  })
})

describe('making and deleting', () => {
  it('makes a trip called "new trip" and returns its slug', async () => {
    expect(await actions.createTrip()).toBe('new-trip')
    expect(store.createTrip).toHaveBeenCalledWith('new trip')
  })

  it('returns the slug a rename ends at', async () => {
    store.moveTrip.mockResolvedValue('japan-2027')
    expect(await actions.renameTrip('new-trip', 'japan 2027')).toBe('japan-2027')
    expect(store.updateTrip).toHaveBeenCalledWith('new-trip', { name: 'japan 2027' })
    expect(store.moveTrip).toHaveBeenCalledWith('new-trip', 'japan 2027')
    expect(await actions.renameTrip('new-trip', '  ')).toBe('new-trip')
  })

  it('deletes photos and trips', async () => {
    await actions.deletePhotos('alps-2026', ['a', 'c'])
    expect(store.deletePhotos).toHaveBeenCalledWith('alps-2026', ['a', 'c'])
    await actions.deletePhotos('alps-2026', 'a' as never)
    expect(store.deletePhotos).toHaveBeenCalledTimes(1)
    await actions.deleteTrip('alps-2026')
    expect(store.deleteTrip).toHaveBeenCalledWith('alps-2026')
    await actions.deleteTrip(1 as never)
    expect(store.deleteTrip).toHaveBeenCalledTimes(1)
  })
})

describe('orderTrips', () => {
  it('saves every trip once, unknown ones dropped and missing ones first', async () => {
    await actions.orderTrips(['korea-2025', 'nowhere', 'china-2026', 'korea-2025'])
    expect(store.orderTrips).toHaveBeenCalledWith(['europe-2026', 'korea-2025', 'china-2026'])
  })

  it('ignores anything but a list of slugs', async () => {
    await actions.orderTrips('korea-2025' as never)
    await actions.orderTrips([1] as never)
    expect(store.orderTrips).not.toHaveBeenCalled()
  })
})

describe('uploads', () => {
  const online = () => {
    store.incoming = {
      target: vi.fn(async () => ({ url: 'https://sb/upload?token=x', key: '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.jpg' })),
      take: vi.fn(async () => Buffer.from('jpeg')),
      drop: vi.fn(),
    }
    return store.incoming
  }

  it('locally, sends the file to the upload route', async () => {
    expect(await actions.startUpload('alps-2026', 'IMG 1.jpg', 3 * MB)).toEqual({ url: '/api/upload/alps-2026?name=IMG%201.jpg', key: '' })
  })

  it('online, hands out a signed upload', async () => {
    const inc = online()
    expect(await actions.startUpload('alps-2026', 'a.JPEG', 3 * MB)).toEqual({ url: 'https://sb/upload?token=x', key: '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.jpg' })
    expect(inc.target).toHaveBeenCalledOnce()
  })

  it.each([
    ['a png', 'a.png', MB],
    ['a name without an extension', 'jpg', MB],
    ['an empty file', 'a.jpg', 0],
    ['over 50 MB', 'a.jpg', 50 * MB + 1],
    ['a size that is not a number', 'a.jpg', '5' as never],
    ['a long name', `${'a'.repeat(300)}.jpg`, MB],
  ])('refuses %s', async (_, name, size) => {
    const inc = online()
    expect(await actions.startUpload('alps-2026', name, size)).toBeNull()
    expect(inc.target).not.toHaveBeenCalled()
  })

  it('refuses unknown trips and visitors', async () => {
    store.getTrip.mockResolvedValue(null)
    expect(await actions.startUpload('nope', 'a.jpg', MB)).toBeNull()
    auth.owner = false
    await expect(actions.startUpload('alps-2026', 'a.jpg', MB)).rejects.toThrow('sign in first')
    await expect(actions.finishUpload('alps-2026', '_incoming/x.jpg', 'a.jpg')).rejects.toThrow('sign in first')
  })

  it('finishes an online upload, then clears it', async () => {
    const inc = online()
    const key = '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.jpg'
    expect(await actions.finishUpload('alps-2026', key, 'a.jpg')).toBe('img-1')
    expect(inc.take).toHaveBeenCalledWith(key)
    expect(store.addPhoto).toHaveBeenCalledWith('alps-2026', 'a.jpg', Buffer.from('jpeg'))
    expect(inc.drop).toHaveBeenCalledWith(key)
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('clears a refused upload too', async () => {
    const inc = online()
    store.addPhoto.mockResolvedValue(null)
    expect(await actions.finishUpload('alps-2026', '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.jpg', 'a.jpg')).toBeNull()
    expect(inc.drop).toHaveBeenCalled()
  })

  it.each(['alps-2026/a/v/640.webp', '_incoming/../alps-2026/x.jpg', '_incoming/abc.jpg', ''])('only takes files from the incoming folder, not %j', async (key) => {
    const inc = online()
    expect(await actions.finishUpload('alps-2026', key, 'a.jpg')).toBeNull()
    expect(inc.take).not.toHaveBeenCalled()
    expect(store.addPhoto).not.toHaveBeenCalled()
  })

  it('has nothing to finish locally', async () => {
    expect(await actions.finishUpload('alps-2026', '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.jpg', 'a.jpg')).toBeNull()
  })
})

describe('songs', () => {
  const key = '_incoming/0b7c4ff0-1111-4c2a-9d0e-123456789abc.m4a'
  const online = () => {
    const inc = { target: vi.fn(async () => ({ url: 'https://sb/upload?token=x', key })), take: vi.fn(async () => Buffer.from('song')), drop: vi.fn() }
    store.incoming = inc
    store.addSong.mockResolvedValue(song())
    return inc
  }

  it('goes to the local route, or a signed upload online', async () => {
    expect(await actions.startSong('alps-2026', '01 a.mp3', 5 * MB)).toEqual({ url: '/song/alps-2026?name=01%20a.mp3', key: '' })
    const inc = online()
    expect(await actions.startSong('alps-2026', 'a.M4A', 5 * MB)).toEqual({ url: 'https://sb/upload?token=x', key })
    expect(inc.target).toHaveBeenCalledWith('m4a')
  })

  it.each([
    ['a wav', 'a.wav', MB],
    ['a protected file', 'a.m4p', MB],
    ['an empty file', 'a.mp3', 0],
    ['over 20 MB', 'a.mp3', 20 * MB + 1],
    ['a long name', `${'a'.repeat(300)}.mp3`, MB],
  ])('refuses %s', async (_, name, size) => {
    const inc = online()
    expect(await actions.startSong('alps-2026', name, size)).toBeNull()
    expect(inc.target).not.toHaveBeenCalled()
  })

  it('finishes an online upload, then clears it', async () => {
    const inc = online()
    expect(await actions.finishSong('alps-2026', key, 'a.m4a', 231.2)).toBe(true)
    expect(store.addSong).toHaveBeenCalledWith('alps-2026', 'a.m4a', 231.2, Buffer.from('song'))
    expect(inc.drop).toHaveBeenCalledWith(key)
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
    store.addSong.mockResolvedValue(null)
    expect(await actions.finishSong('alps-2026', key, 'a.m4a', 231.2)).toBe(false)
    expect(inc.drop).toHaveBeenCalledTimes(2)
  })

  it('refuses other keys, lengths and visitors', async () => {
    const inc = online()
    expect(await actions.finishSong('alps-2026', 'alps-2026/_song/x.mp3', 'a.mp3', 200)).toBe(false)
    expect(await actions.finishSong('alps-2026', key, 'a.m4a', NaN)).toBe(false)
    expect(inc.take).not.toHaveBeenCalled()
    auth.owner = false
    await expect(actions.startSong('alps-2026', 'a.mp3', MB)).rejects.toThrow('sign in first')
    await expect(actions.finishSong('alps-2026', key, 'a.m4a', 200)).rejects.toThrow('sign in first')
  })

  it('only starts at a number', async () => {
    await actions.setSongStart('alps-2026', '4' as never)
    expect(store.setSongStart).not.toHaveBeenCalled()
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

describe('openLink', () => {
  const tryIt = async (token: string, pw: string) => {
    vi.useFakeTimers()
    const result = actions.openLink(token, null, form(pw))
    await vi.runAllTimersAsync()
    return result
  }

  it('unlocks the link with its password, forgiving case and spacing', async () => {
    for (const pw of ['plum-otter-river-41', '  Plum-Otter-River-41 ', 'plum otter river 41', 'plum - otter-river-41']) {
      expect(await tryIt('tok123', pw)).toBeNull()
    }
    expect(auth.unlockLink).toHaveBeenCalledTimes(4)
    expect(auth.unlockLink).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }))
    expect(auth.noteFailure).not.toHaveBeenCalled()
  })

  it('counts a wrong password or an unknown link the same way', async () => {
    expect(await tryIt('tok123', 'plum-otter-river-42')).toBe('wrong password')
    expect(await tryIt('nope', 'plum-otter-river-41')).toBe('wrong password')
    expect(auth.noteFailure).toHaveBeenCalledTimes(2)
    expect(auth.signInAllowed).toHaveBeenCalledWith('link:')
    expect(auth.unlockLink).not.toHaveBeenCalled()
  })

  it('never opens a link without a password', async () => {
    store.getTripByToken.mockResolvedValue(trip({ links: [link({ password: '' })] }))
    expect(await tryIt('tok123', '')).toBe('wrong password')
    expect(auth.unlockLink).not.toHaveBeenCalled()
  })

  it('does not check while locked out', async () => {
    auth.allowed = false
    expect(await actions.openLink('tok123', null, form('plum-otter-river-41'))).toBe('too many tries. wait 15 minutes')
    expect(store.getTripByToken).not.toHaveBeenCalled()
    expect(auth.unlockLink).not.toHaveBeenCalled()
  })
})

describe('signOut', () => {
  it('ends the session and goes home', async () => {
    await expect(actions.signOut()).rejects.toThrow('redirect /')
    expect(auth.endSession).toHaveBeenCalled()
  })
})
