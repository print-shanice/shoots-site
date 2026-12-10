import { describe, expect, it } from 'vitest'
import { around } from './slideshow'

describe('around', () => {
  it('keeps the photos on either side ready', () => {
    expect(around(2, 5)).toEqual([1, 2, 3])
  })

  it('stops at the ends', () => {
    expect(around(0, 5)).toEqual([0, 1])
    expect(around(4, 5)).toEqual([3, 4])
  })

  it('keeps the photo still fading out', () => {
    expect(around(3, 5, 1)).toEqual([2, 3, 4, 1])
    expect(around(2, 5, 3)).toEqual([1, 2, 3])
  })

  it('handles one photo and none', () => {
    expect(around(0, 1)).toEqual([0])
    expect(around(0, 0)).toEqual([])
  })
})
