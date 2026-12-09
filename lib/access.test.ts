import { describe, expect, it } from 'vitest'
import { canSee, downloadHref, mediaSrc, photoProps, shownPhotos, srcSet, tripBase } from './access'
import { photo, trip } from '@/test/fixtures'

describe('canSee', () => {
  const cases = [
    // visibility, viewer, expected
    ['public', { owner: false }, true],
    ['link', { owner: false }, false],
    ['link', { owner: false, token: 'wrong' }, false],
    ['link', { owner: false, token: 'tok123' }, true],
    ['private', { owner: false }, false],
    ['private', { owner: false, token: 'tok123' }, false],
    ['private', { owner: true }, true],
    ['link', { owner: true }, true],
  ] as const

  it.each(cases)('%s trip, viewer %j -> %s', (visibility, viewer, expected) => {
    expect(canSee(trip({ visibility }), viewer)).toBe(expected)
  })
})

describe('shownPhotos', () => {
  it('hides hidden photos from visitors only', () => {
    const t = trip()
    expect(shownPhotos(t, { owner: false }).map((p) => p.id)).toEqual(['a', 'c'])
    expect(shownPhotos(t, { owner: true }).map((p) => p.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('urls', () => {
  const t = trip()
  const p = photo('a', { version: 'abc' })

  it('uses the share token only for shared views', () => {
    expect(tripBase(t, false)).toBe('/trip/alps-2026')
    expect(tripBase(t, true)).toBe('/t/tok123')
    expect(mediaSrc(t, p, '640', false)).toBe('/media/alps-2026/a/640?v=abc')
    expect(mediaSrc(t, p, '640', true)).toBe('/media/alps-2026/a/640?v=abc&k=tok123')
    expect(downloadHref(t, p, false)).toBe('/download/alps-2026/a?v=abc')
    expect(downloadHref(t, p, true)).toBe('/download/alps-2026/a?v=abc&k=tok123')
  })

  it('lists sizes up to the photo and their real widths', () => {
    // portrait 2000x3000: every size is available, widths scaled from the long edge
    const tall = photo('a', { width: 2000, height: 3000, version: 'abc' })
    expect(srcSet(t, tall, false)).toBe(
      ['640 427w', '1280 853w', '2048 1365w', '3000 2000w'].map((s) => `/media/alps-2026/a/${s.split(' ')[0]}?v=abc ${s.split(' ')[1]}`).join(', '),
    )
    // a 1000 px photo is never upscaled: 640 and 1280 (capped at 1000)
    const small = photo('s', { width: 1000, height: 800, version: 'v' })
    expect(srcSet(t, small, false)).toBe('/media/alps-2026/s/640?v=v 640w, /media/alps-2026/s/1280?v=v 1000w')
    // a tiny photo still gets one size
    expect(srcSet(t, photo('t', { width: 300, height: 200, version: 'v' }), false)).toBe('/media/alps-2026/t/640?v=v 300w')
  })

  it('builds the props a photo needs', () => {
    expect(photoProps(t, p, '/trip/alps-2026', false)).toMatchObject({
      id: 'a',
      href: '/trip/alps-2026/a',
      src: '/media/alps-2026/a/1280?v=abc',
      width: 3000,
      height: 2000,
      hidden: false,
      vt: 'p-alps-2026-a',
    })
  })
})
