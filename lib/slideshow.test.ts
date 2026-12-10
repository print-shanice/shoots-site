import { describe, expect, it } from 'vitest'
import { around, wrap } from './slideshow'

describe('wrap', () => {
  it('loops past either end', () => {
    expect(wrap(-1, 5)).toBe(4)
    expect(wrap(5, 5)).toBe(0)
    expect(wrap(2, 5)).toBe(2)
    expect(wrap(-6, 5)).toBe(4)
  })
})

describe('around', () => {
  it('keeps the photos on either side ready', () => {
    expect(around(0, 5)).toEqual([4, 0, 1])
    expect(around(4, 5)).toEqual([3, 4, 0])
  })

  it('keeps the photo still fading out', () => {
    expect(around(2, 5, 0)).toEqual([1, 2, 3, 0])
    expect(around(2, 5, 3)).toEqual([1, 2, 3])
  })

  it('handles one photo and none', () => {
    expect(around(0, 1)).toEqual([0])
    expect(around(0, 2)).toEqual([1, 0])
    expect(around(0, 0)).toEqual([])
  })
})
