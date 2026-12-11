'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { createTrip } from '@/app/actions'

/** Read by TripName, which selects the name of a trip just made so typing replaces it. */
export const NAME_NEW = 'shoots:name-new'

export default function NewTrip() {
  const router = useRouter()
  const [busy, start] = useTransition()
  const make = () =>
    start(async () => {
      const slug = await createTrip()
      try { sessionStorage.setItem(NAME_NEW, slug) } catch {}
      router.push(`/trip/${slug}`)
    })
  return <button type="button" className="text-btn" onClick={make} disabled={busy}>+ new trip</button>
}
