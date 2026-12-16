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

/** base, base-2, base-3, … whichever is free. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  return slug
}

export function newToken(): string {
  return randomBytes(9).toString('base64url')
}

/** Three words and a number, easy to type on a phone: plum-otter-river-41. */
export function newPassword(): string {
  const word = () => WORDS[randomInt(WORDS.length)]
  return `${word()}-${word()}-${word()}-${randomInt(10, 100)}`
}

export function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest()
  const y = createHash('sha256').update(b).digest()
  return timingSafeEqual(x, y)
}

/** Changes when the contents do; short enough for urls. */
export function contentVersion(data: Buffer): string {
  return BigInt('0x' + createHash('sha256').update(data).digest('hex').slice(0, 12)).toString(36)
}

export const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })

/** Trips with a place in the saved order follow it; trips without one (new) come first, keeping their order. */
export function arrange<T extends { slug: string }>(trips: T[], place: (slug: string) => number | null | undefined): T[] {
  const at = (t: T) => place(t.slug) ?? -1
  return [...trips].sort((a, b) => at(a) - at(b))
}
