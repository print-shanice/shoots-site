import { cache } from 'react'
import { linkFor } from './access'
import { linkUnlocked } from './auth'
import { store } from './store'

/** The trip and link behind /t/<token>, and whether this browser has entered the link's password. */
export const findShare = cache(async (token: string) => {
  const trip = await store.getTripByToken(token)
  const link = trip ? linkFor(trip, token) : undefined
  if (!trip || !link) return null
  return { trip, link, unlocked: await linkUnlocked(link) }
})
