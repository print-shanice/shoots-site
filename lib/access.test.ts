import { describe, expect, it } from 'vitest'
import { PREVIEW_EDGE, canDownload, canSee, coverFor, downloadHref, homePreview, linkFor, mediaSrc, photoProps, previewOf, shownPhotos, songFor, srcSet, tripBase } from './access'
import { VARIANTS } from './images'
import { link, photo, song, trip } from '@/test/fixtures'

describe('canSee', () => {
  const cases = [
    // visibility, viewer, expected
    ['public', { owner: false }, true],
    ['public', { owner: false, token: 'wrong' }, true],
    ['private', { owner: false }, false],
    ['private', { owner: false, token: 'wrong' }, false],
    ['private', { owner: false, token: 'tok123' }, true],
    ['private', { owner: true }, true],
  ] as const

  it.each(cases)('%s trip, viewer %j -> %s', (visibility, viewer, expected) => {
    expect(canSee(trip({ visibility }), viewer)).toBe(expected)
  })

  it('needs a link of this trip', () => {
    expect(canSee(trip({ visibility: 'private', links: [] }), { owner: false, token: 'tok123' })).toBe(false)
  })
})

describe('linkFor', () => {
  it('finds the link with that token', () => {
    const t = trip({ links: [link(), link({ id: 'l2', token: 'other' })] })
    expect(linkFor(t, 'other')?.id).toBe('l2')
    expect(linkFor(t, 'nope')).toBeUndefined()
    expect(linkFor(t, undefined)).toBeUndefined()
    expect(linkFor(t, '')).toBeUndefined()
  })

  it('stops opening a link once it has ended', () => {
    const t = trip({ links: [link({ expires: new Date(Date.now() - 1000).toISOString() })] })
    expect(linkFor(t, 'tok123')).toBeUndefined()
    expect(canSee({ ...t, visibility: 'private' }, { owner: false, token: 'tok123' })).toBe(false)
  })
})

describe('shownPhotos', () => {
  it('shows visitors the public photos and the owner all of them', () => {
    const t = trip()
    expect(shownPhotos(t, { owner: false }).map((p) => p.id)).toEqual(['a', 'c'])
    expect(shownPhotos(t, { owner: true }).map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })

  it('shows a link its own photos in trip order, hidden or not', () => {
    const t = trip({ links: [link({ photos: ['c', 'b'] })] })
    expect(shownPhotos(t, { owner: false, token: 'tok123' }).map((p) => p.id)).toEqual(['b', 'c'])
  })

  it('shows a wrong token the public photos', () => {
    expect(shownPhotos(trip(), { owner: false, token: 'wrong' }).map((p) => p.id)).toEqual(['a', 'c'])
  })
})

describe('canDownload', () => {
  it('follows the trip for visitors and the link for link holders', () => {
    expect(canDownload(trip({ downloads: true }), { owner: false })).toBe(true)
    expect(canDownload(trip({ downloads: true }), { owner: false, token: 'tok123' })).toBe(false)
    expect(canDownload(trip({ links: [link({ downloads: true })] }), { owner: false, token: 'tok123' })).toBe(true)
    expect(canDownload(trip(), { owner: false })).toBe(false)
  })
})

describe('urls', () => {
  const t = trip()
  const p = photo('a', { version: 'abc' })

  it('uses the share token only for shared views', () => {
    expect(tripBase(t)).toBe('/trip/alps-2026')
    expect(tripBase(t, 'tok123')).toBe('/t/tok123')
    expect(mediaSrc(t, p, '640')).toBe('/media/alps-2026/a/640?v=abc')
    expect(mediaSrc(t, p, '640', 'tok123')).toBe('/media/alps-2026/a/640?v=abc&k=tok123')
    expect(downloadHref(t, p)).toBe('/download/alps-2026/a?v=abc')
    expect(downloadHref(t, p, 'tok123')).toBe('/download/alps-2026/a?v=abc&k=tok123')
  })

  it('lists sizes up to the photo and their real widths', () => {
    // portrait 2000x3000: every size is available, widths scaled from the long edge
    const tall = photo('a', { width: 2000, height: 3000, version: 'abc' })
    expect(srcSet(t, tall)).toBe(
      ['640 427w', '1280 853w', '2048 1365w', '3000 2000w'].map((s) => `/media/alps-2026/a/${s.split(' ')[0]}?v=abc ${s.split(' ')[1]}`).join(', '),
    )
    // a 1000 px photo is never upscaled: 640 and 1280 (capped at 1000)
    const small = photo('s', { width: 1000, height: 800, version: 'v' })
    expect(srcSet(t, small)).toBe('/media/alps-2026/s/640?v=v 640w, /media/alps-2026/s/1280?v=v 1000w')
    // a tiny photo still gets one size
    expect(srcSet(t, photo('t', { width: 300, height: 200, version: 'v' }))).toBe('/media/alps-2026/t/640?v=v 300w')
  })

  it('builds the props a photo needs', () => {
    expect(photoProps(t, photo('a', { version: 'abc', place: 'gornergrat' }), '/trip/alps-2026')).toMatchObject({
      id: 'a',
      href: '/trip/alps-2026/a',
      src: '/media/alps-2026/a/1280?v=abc',
      width: 3000,
      height: 2000,
      hidden: false,
      vt: 'p-alps-2026-a',
      place: 'gornergrat',
    })
    expect(photoProps(t, p, '/t/tok123', 'tok123').src).toBe('/media/alps-2026/a/1280?v=abc&k=tok123')
  })
})

describe('songFor', () => {
  const t = trip({ song: song() })
  it('is for the owner and share links, never a public visitor', () => {
    expect(songFor(t, { owner: true })).toEqual({ src: '/song/alps-2026?v=s1', seconds: 200, start: 30 })
    expect(songFor(t, { owner: false, token: 'tok123' })).toEqual({ src: '/song/alps-2026?v=s1&k=tok123', seconds: 200, start: 30 })
    expect(songFor(t, { owner: false })).toBeUndefined()
    expect(songFor(t, { owner: false, token: 'wrong' })).toBeUndefined()
    expect(songFor(trip(), { owner: true })).toBeUndefined()
  })
})

describe('coverFor', () => {
  it('gives a public photo of a public trip, with its place and the trip name', () => {
    const t = trip({ photos: [photo('a', { place: 'zermatt' }), photo('c')] })
    expect(coverFor([t], 'alps-2026/a')).toEqual({
      src: '/media/alps-2026/a/2048?v=v1', srcSet: srcSet(t, t.photos[0]), width: 3000, height: 2000, href: '/trip/alps-2026', text: 'zermatt · alps 2026',
    })
    expect(coverFor([t], 'alps-2026/c')?.text).toBe('alps 2026')
  })
  it('never gives a hidden photo, a private trip or a missing one', () => {
    expect(coverFor([trip()], 'alps-2026/b')).toBeUndefined()
    expect(coverFor([trip({ visibility: 'private' })], 'alps-2026/a')).toBeUndefined()
    expect(coverFor([trip()], 'alps-2026/zz')).toBeUndefined()
    expect(coverFor([trip()], 'lisbon-2025/a')).toBeUndefined()
    expect(coverFor([trip()], '')).toBeUndefined()
  })
})

describe('previewOf', () => {
  it('gives the og size of a public photo, at the size it is made', () => {
    const t = trip({ photos: [photo('a'), photo('t', { width: 2000, height: 3000 }), photo('s', { width: 900, height: 600 })] })
    expect(previewOf(t, t.photos[0])).toEqual({ url: '/media/alps-2026/a/og?v=v1', width: 1200, height: 800 })
    expect(previewOf(t, t.photos[1])).toMatchObject({ width: 800, height: 1200 })
    // never enlarged
    expect(previewOf(t, t.photos[2])).toMatchObject({ width: 900, height: 600 })
    expect(PREVIEW_EDGE).toBe(VARIANTS.og.edge)
  })
  it('gives nothing for a hidden photo, a private trip or a missing one', () => {
    const t = trip()
    expect(previewOf(t, t.photos[1])).toBeUndefined()
    expect(previewOf(trip({ visibility: 'private' }), t.photos[0])).toBeUndefined()
    expect(previewOf(t, undefined)).toBeUndefined()
    expect(previewOf(undefined, t.photos[0])).toBeUndefined()
  })
})

describe('homePreview', () => {
  const lisbon = trip({ slug: 'lisbon-2025', name: 'lisbon 2025', photos: [photo('l1', { hidden: true }), photo('l2')] })
  it('gives the cover photo', () => {
    expect(homePreview([trip(), lisbon], 'lisbon-2025/l2')?.url).toBe('/media/lisbon-2025/l2/og?v=v1')
  })
  it('falls back to the first public photo of the first public trip', () => {
    expect(homePreview([trip({ visibility: 'private' }), lisbon], '')?.url).toBe('/media/lisbon-2025/l2/og?v=v1')
    expect(homePreview([trip(), lisbon], 'lisbon-2025/l1')?.url).toBe('/media/alps-2026/a/og?v=v1')
  })
  it('gives nothing without a public photo', () => {
    expect(homePreview([trip({ visibility: 'private' })], 'alps-2026/a')).toBeUndefined()
    expect(homePreview([], '')).toBeUndefined()
  })
})
