// One song per trip, played with its slideshow. Shared by the browser and the server.
import type { Song } from './types'

export const MAX_SONG = 20 * 1024 * 1024
export const SONG_FILE = /\.(mp3|m4a)$/i
const LEAST = 10 // seconds that always play

/** Decodes names saved from a url (%e7%8e%8b -> 王), even cut short. Anything else stays as it is. */
export function readable(name: string): string {
  let decoded = false
  const text = name.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    const bytes = Uint8Array.from(run.slice(1).split('%'), (h) => parseInt(h, 16))
    const s = new TextDecoder().decode(bytes).replace(/\ufffd+$/, '')
    if (!s || s.includes('\ufffd')) return run
    decoded = true
    return s
  })
  return decoded ? text.replace(/%[0-9a-f]?$/i, '').trim() : name
}

/** A song's name from its file: no extension, no track number. */
export function songName(file: string): string {
  const name = readable(file)
    .normalize('NFC')
    .replace(SONG_FILE, '')
    .replace(/_/g, ' ')
    .replace(/^(0\d|\d{1,2}-\d{2}|\d{1,2}\.)[\s.-]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return name.slice(0, 80).trim() || 'song'
}

/** The format by its first bytes; null for anything browsers won't play everywhere. */
export function songType(data: Uint8Array): Song['type'] | null {
  const text = (from: number, to: number) => String.fromCharCode(...data.subarray(from, to))
  if (text(0, 3) === 'ID3') return 'audio/mpeg'
  // an mpeg frame header; layer bits of 00 are raw aac
  if (data[0] === 0xff && (data[1] & 0xe0) === 0xe0 && (data[1] & 0x06) !== 0) return 'audio/mpeg'
  if (text(4, 8) === 'ftyp' && text(8, 12) !== 'M4P ') return 'audio/mp4'
  return null
}

export const songExtension = (type: Song['type']) => (type === 'audio/mp4' ? 'm4a' : 'mp3')

export const validSeconds = (n: unknown): n is number => typeof n === 'number' && n > 0 && n <= 3600

export const lastStart = (seconds: number) => Math.max(0, Math.floor(seconds) - LEAST)

/** A whole second, early enough to leave some of the song. */
export function clampStart(start: number, seconds: number): number {
  return Number.isFinite(start) ? Math.min(Math.max(0, Math.round(start)), lastStart(seconds)) : 0
}

/** The bytes a Range header asks for, at most `max` of them. Null if they don't exist. */
export function byteRange(header: string | null, size: number, max: number): { from: number; to: number } | 'all' | null {
  if (!header) return 'all'
  const m = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!m || (!m[1] && !m[2])) return null
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const to = m[1] && m[2] ? Number(m[2]) : size - 1
  if (from >= size || to < from) return null
  return { from, to: Math.min(to, size - 1, from + max - 1) }
}
