import { describe, expect, it } from 'vitest'
import { byName, linkEnd, newPassword, newToken, safeEqual, slugify } from './util'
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

describe('linkEnd', () => {
  it('is a week after the given time', () => {
    expect(linkEnd(Date.UTC(2026, 11, 10, 12))).toBe('2026-12-17T12:00:00.000Z')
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

describe('byName', () => {
  it('sorts numerically and ignores case', () => {
    expect(['img10', 'IMG2', 'img1'].sort(byName)).toEqual(['img1', 'IMG2', 'img10'])
  })
})
