// When share links stop working. No node imports, so the owner's controls use it too.
const DAY = 24 * 60 * 60 * 1000
const LINK_DAYS = 7
const MOST_DAYS = 28

/** When a link made at `from` stops working. */
export function linkEnd(from = Date.now()): string {
  return new Date(from + LINK_DAYS * DAY).toISOString()
}

/** "7 more days": a week past the current end, or past now once it has ended; at most four weeks ahead. */
export function extendedEnd(expires: string, now = Date.now()): string {
  const from = Math.max(now, Date.parse(expires) || 0)
  return new Date(Math.min(from + LINK_DAYS * DAY, now + MOST_DAYS * DAY)).toISOString()
}

/** A link without a readable end counts as ended. */
export function linkEnded(expires: string, now = Date.now()): boolean {
  return !(Date.parse(expires) > now)
}
