import { notFound } from 'next/navigation'
import TripView from '@/components/TripView'
import { canSee, mediaSrc } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const trip = await store.getTripByToken((await params).token)
  const robots = { index: false, follow: false }
  if (!trip || trip.visibility === 'private') return { title: 'not found', robots }
  // Open Graph preview for shared links
  const cover = trip.photos.find((p) => !p.hidden)
  const images = cover ? [{ url: mediaSrc(trip, cover, 'og', true), width: 1200 }] : []
  return { title: trip.name, robots, openGraph: { title: trip.name, images } }
}

export default async function SharedTrip({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const trip = await store.getTripByToken(token)
  if (!trip || trip.visibility === 'private' || !canSee(trip, { owner: false, token })) notFound()
  return <TripView trip={trip} owner={false} shared />
}
