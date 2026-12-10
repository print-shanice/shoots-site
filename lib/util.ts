import { randomBytes, randomInt, timingSafeEqual, createHash } from 'crypto'
import { WORDS } from './words'

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'x'
}

export function newToken(): string {
  return randomBytes(9).toString('base64url')
}

/** Three words and a number, easy to type on a phone: plum-otter-river-41. */
export function newPassword(): string {
  const word = () => WORDS[randomInt(WORDS.length)]
  return `${word()}-${word()}-${word()}-${randomInt(10, 100)}`
}

export const LINK_DAYS = 7
const DAY = 24 * 60 * 60 * 1000

/** When a link made or extended at `from` stops working. */
export function linkEnd(from = Date.now()): string {
  return new Date(from + LINK_DAYS * DAY).toISOString()
}

export function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest()
  const y = createHash('sha256').update(b).digest()
  return timingSafeEqual(x, y)
}

export const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
