import { describe, expect, it } from 'vitest'
import { moved } from './order'

describe('moved', () => {
  const ids = ['a', 'b', 'c', 'd']
  it.each([
    ['d', 'b', 'before', 'adbc'],
    ['a', 'c', 'before', 'bacd'],
    ['a', 'd', 'after', 'bcda'],
    ['b', 'a', 'before', 'bacd'],
    ['a', 'b', 'before', 'abcd'],
    ['b', 'b', 'after', 'abcd'],
    ['x', 'b', 'before', 'abcd'],
    ['b', 'x', 'before', 'abcd'],
  ] as const)('%s next to %s, %s', (id, beside, side, want) => {
    expect(moved(ids, id, beside, side).join('')).toBe(want)
    expect(ids.join('')).toBe('abcd')
  })
})
