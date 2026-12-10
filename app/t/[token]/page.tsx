import { notFound } from 'next/navigation'
import TripView from '@/components/TripView'
import { linkFor, mediaSrc, shownPhotos } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const trip = await store.getTripByToken(token)
  const robots = { index: false, follow: false }
  if (!trip || !linkFor(trip, token)) return { title: 'not found', robots }
  // Open Graph preview for shared links
  const cover = shownPhotos(trip, { owner: false, token })[0]
  const images = cover ? [{ url: mediaSrc(trip, cover, 'og', token), width: 1200 }] : []
  return { title: trip.name, robots, openGraph: { title: trip.name, images } }
}

export default async function SharedTrip({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const trip = await store.getTripByToken(token)
  if (!trip || !linkFor(trip, token)) notFound()
  return <TripView trip={trip} owner={false} token={token} />
}
