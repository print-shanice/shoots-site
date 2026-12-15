import { describe, expect, it } from 'vitest'
import { arrange, byName, newPassword, newToken, safeEqual, slugify, uniqueSlug } from './util'
import { WORDS } from './words'

describe('slugify', () => {
  it.each([
    ['Europe 2026', 'europe-2026'],
    ['  São Paulo — día 1 ', 'sao-paulo-dia-1'],
    ['DSC_0042', 'dsc-0042'],
    ['---', 'x'],
    ['', 'x'],
  ])('%j -> %j', (input, out) => {
    expect(slugify(input)).toBe(out)
  })
})

describe('newToken', () => {
  it('is url-safe and unique', () => {
    const a = newToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{12}$/)
    expect(newToken()).not.toBe(a)
  })
})

describe('newPassword', () => {
  it('is three listed words and a two-digit number', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const pw = newPassword()
      const [a, b, c, n] = pw.split('-')
      expect([a, b, c].every((w) => WORDS.includes(w))).toBe(true)
      expect(n).toMatch(/^\d\d$/)
      seen.add(pw)
    }
    expect(seen.size).toBe(50)
  })

  it('draws from 256 distinct lowercase words', () => {
    expect(new Set(WORDS).size).toBe(256)
    expect(WORDS.every((w) => /^[a-z]+$/.test(w))).toBe(true)
  })
})

describe('safeEqual', () => {
  it('compares strings of any length', () => {
    expect(safeEqual('secret', 'secret')).toBe(true)
    expect(safeEqual('secret', 'secreT')).toBe(false)
    expect(safeEqual('short', 'a much longer string')).toBe(false)
    expect(safeEqual('', '')).toBe(true)
  })
})

describe('arrange', () => {
  const trips = ['a', 'b', 'c', 'd'].map((slug) => ({ slug }))

  it('follows the saved order, with unplaced trips first in their own order', () => {
    const place = new Map([['a', 2], ['c', 0], ['d', 1]])
    expect(arrange(trips, (s) => place.get(s)).map((t) => t.slug)).toEqual(['b', 'c', 'd', 'a'])
    expect(arrange(trips, () => null).map((t) => t.slug)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('leaves the list it was given alone', () => {
    arrange(trips, (s) => (s === 'a' ? 9 : 0))
    expect(trips.map((t) => t.slug)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('byName', () => {
  it('sorts numerically and ignores case', () => {
    expect(['img10', 'IMG2', 'img1'].sort(byName)).toEqual(['img1', 'IMG2', 'img10'])
  })
})

describe('uniqueSlug', () => {
  it('adds -2, -3 when taken', () => {
    expect(uniqueSlug('new-trip', new Set())).toBe('new-trip')
    expect(uniqueSlug('new-trip', new Set(['new-trip']))).toBe('new-trip-2')
    expect(uniqueSlug('new-trip', new Set(['new-trip', 'new-trip-2']))).toBe('new-trip-3')
  })
})
