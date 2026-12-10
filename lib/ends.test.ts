import { describe, expect, it } from 'vitest'
import { extendedEnd, linkEnd, linkEnded } from './ends'

const now = Date.UTC(2026, 11, 10, 12)

describe('linkEnd', () => {
  it('is a week after the given time', () => {
    expect(linkEnd(now)).toBe('2026-12-17T12:00:00.000Z')
  })
})

describe('extendedEnd', () => {
  it('adds a week to a link that is still open', () => {
    expect(extendedEnd('2026-12-12T12:00:00.000Z', now)).toBe('2026-12-19T12:00:00.000Z')
  })

  it('gives an ended link a week from now', () => {
    expect(extendedEnd('2026-12-01T00:00:00.000Z', now)).toBe('2026-12-17T12:00:00.000Z')
    expect(extendedEnd('', now)).toBe('2026-12-17T12:00:00.000Z')
  })

  it('never reaches more than four weeks ahead', () => {
    expect(extendedEnd('2027-01-04T12:00:00.000Z', now)).toBe('2027-01-07T12:00:00.000Z')
  })
})

describe('linkEnded', () => {
  it('is ended from its end time on, or without one', () => {
    expect(linkEnded('2026-12-10T12:00:00.001Z', now)).toBe(false)
    expect(linkEnded('2026-12-10T12:00:00.000Z', now)).toBe(true)
    expect(linkEnded('', now)).toBe(true)
  })
})
