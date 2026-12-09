import { notFound } from 'next/navigation'
import TripView from '@/components/TripView'
import { isOwner } from '@/lib/auth'
import { canSee, mediaSrc } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const trip = await store.getTrip((await params).slug)
  const visible = trip && (trip.visibility === 'public' || (await isOwner()))
  if (!visible) return { title: 'not found' }
  const cover = trip.photos.find((p) => !p.hidden)
  const images = trip.visibility === 'public' && cover ? [{ url: mediaSrc(trip, cover, 'og', false), width: 1200 }] : []
  return { title: trip.name, description: trip.places || undefined, openGraph: { title: trip.name, images } }
}

export default async function TripPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const owner = await isOwner()
  const trip = await store.getTrip(slug)
  // link-only trips are only reachable via /t/<token>
  if (!trip || !(owner || trip.visibility === 'public') || !canSee(trip, { owner })) notFound()
  return <TripView trip={trip} owner={owner} shared={false} />
}
