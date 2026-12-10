// Single owner. The session cookie is an HMAC of the password, so changing OWNER_PASSWORD
// invalidates every session. Share links work the same way: one cookie per link, an HMAC of its
// token and password, so a new password asks everyone again.
import { cookies, headers } from 'next/headers'
import { createHmac } from 'crypto'
import { safeEqual } from './util'
import type { ShareLink } from './types'

const COOKIE = 'shoots_owner'
const dev = process.env.NODE_ENV !== 'production'

function password(): string | null {
  const pw = process.env.OWNER_PASSWORD
  if (pw) return dev || pw.length >= 12 ? pw : null // in production, under 12 chars disables sign-in
  return dev ? 'shoots' : null
}

function secret(): string | null {
  const s = process.env.SESSION_SECRET || (dev ? 'local-dev-only' : null)
  return s && s.length >= (dev ? 1 : 32) ? s : null
}

function signature(): string | null {
  const s = secret()
  const pw = password()
  if (!s || !pw) return null
  return createHmac('sha256', s).update('owner:' + pw).digest('base64url')
}

export async function isOwner(): Promise<boolean> {
  const sig = signature()
  const got = (await cookies()).get(COOKIE)?.value
  return !!sig && !!got && safeEqual(got, sig)
}

// rate limit: 5 failed attempts per IP per 15 minutes, counted apart for each scope
const tries = new Map<string, { n: number; until: number }>()
const WINDOW = 15 * 60 * 1000

export async function signInAllowed(scope = ''): Promise<{ ok: boolean; key: string }> {
  const h = await headers()
  const key = scope + ((h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'local')
  const t = tries.get(key)
  if (t && t.until < Date.now()) tries.delete(key)
  return { ok: (tries.get(key)?.n ?? 0) < 5, key }
}

export function noteFailure(key: string) {
  const t = tries.get(key)
  tries.set(key, { n: (t?.n ?? 0) + 1, until: t?.until ?? Date.now() + WINDOW })
}

export function passwordMatches(input: string): boolean {
  const pw = password()
  return !!pw && safeEqual(input, pw)
}

export async function startSession() {
  const sig = signature()
  if (!sig) return
  ;(await cookies()).set(COOKIE, sig, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !dev,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

export async function endSession() {
  ;(await cookies()).delete(COOKIE)
}

const linkCookie = (link: ShareLink) => `shoots_link_${link.id}`

function linkProof(link: ShareLink): string | null {
  const s = secret()
  if (!s || !link.password) return null
  return createHmac('sha256', s).update(`link:${link.id}:${link.token}:${link.password}`).digest('base64url')
}

/** Whether this browser has entered the link's current password. */
export async function linkUnlocked(link: ShareLink): Promise<boolean> {
  const proof = linkProof(link)
  const got = (await cookies()).get(linkCookie(link))?.value
  return !!proof && !!got && safeEqual(got, proof)
}

export async function unlockLink(link: ShareLink) {
  const proof = linkProof(link)
  if (!proof) return
  ;(await cookies()).set(linkCookie(link), proof, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !dev,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}
