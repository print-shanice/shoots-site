import { describe, expect, it } from 'vitest'
import { byteRange, clampStart, readable, songName, songType, validSeconds } from './song'

const bytes = (...b: (number | string)[]) => Buffer.concat([...b.map((x) => (typeof x === 'string' ? Buffer.from(x) : Buffer.from([x]))), Buffer.alloc(16)])

describe('songName', () => {
  it.each([
    ["03 You're Not the Only One I Know.m4a", "You're Not the Only One I Know"],
    ['1-04 Heya.mp3', 'Heya'],
    ['7. Someday.MP3', 'Someday'],
    ['till_the_end_of_time.mp3', 'till the end of time'],
    ['99 Luftballons.mp3', '99 Luftballons'],
    ['1979.mp3', '1979'],
    ['.mp3', 'song'],
    ['%e7%8e%8b%e8%8f%b2%20faye%20wong.mp3', '王菲 faye wong'],
    ['100% pure.mp3', '100% pure'],
  ])('%s', (file, name) => expect(songName(file)).toBe(name))

  it('reads stored names cut partway through a letter', () => {
    expect(readable('%e7%8e%8b%e8%8f')).toBe('王')
    expect(readable('%e7%8e%8b%20faye%2')).toBe('王 faye')
    expect(readable('50%ff off')).toBe('50%ff off')
  })

  it('joins letters macOS stores in parts', () => {
    const name = '기다린 만큼'
    expect(songName(`${name.normalize('NFD')}.mp3`)).toBe(name)
  })

  it('stays short', () => expect(songName(`${'a'.repeat(190)}.mp3`)).toHaveLength(80))
})

describe('songType', () => {
  it('knows mp3 and m4a by their first bytes', () => {
    expect(songType(bytes('ID3'))).toBe('audio/mpeg')
    expect(songType(bytes(0xff, 0xfb, 0x90))).toBe('audio/mpeg')
    expect(songType(bytes(0, 0, 0, 0x20, 'ftypM4A '))).toBe('audio/mp4')
  })
  it('refuses everything else', () => {
    expect(songType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBeNull() // jpeg
    expect(songType(bytes(0xff, 0xf1, 0x50))).toBeNull() // raw aac
    expect(songType(bytes(0, 0, 0, 0x20, 'ftypM4P '))).toBeNull() // protected
    expect(songType(bytes('<html>'))).toBeNull()
    expect(songType(Buffer.alloc(0))).toBeNull()
  })
})

describe('start point', () => {
  it('always leaves 10 s to play', () => {
    expect(clampStart(42.4, 231.2)).toBe(42)
    expect(clampStart(500, 231.2)).toBe(221)
    expect(clampStart(-3, 231)).toBe(0)
    expect(clampStart(5, 8)).toBe(0)
    expect(clampStart(NaN, 231)).toBe(0)
  })
  it('takes lengths up to an hour', () => {
    expect(validSeconds(231.2)).toBe(true)
    for (const bad of [0, -1, NaN, Infinity, 3601, '231', null]) expect(validSeconds(bad)).toBe(false)
  })
})

describe('byteRange', () => {
  it.each([
    [null, 'all'],
    ['bytes=0-1', { from: 0, to: 1 }],
    ['bytes=0-', { from: 0, to: 99 }],
    ['bytes=100-', { from: 100, to: 199 }],
    ['bytes=950-2000', { from: 950, to: 999 }],
    ['bytes=-10', { from: 990, to: 999 }],
    ['bytes=-5000', { from: 0, to: 99 }],
    ['bytes=1000-', null],
    ['bytes=9-3', null],
    ['bytes=-0', null],
    ['bytes=-', null],
    ['bytes=0-1,5-6', null],
    ['nonsense', null],
  ])('%s of 1000 bytes, 100 at most', (header, range) => expect(byteRange(header, 1000, 100)).toEqual(range))
})
