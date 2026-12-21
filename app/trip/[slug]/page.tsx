import { notFound } from 'next/navigation'
import TripView from '@/components/TripView'
import { isOwner } from '@/lib/auth'
import { canSee, previewOf } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'
// uploads are resized in finishUpload
export const maxDuration = 60

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const trip = await store.getTrip((await params).slug)
  const visible = trip && (trip.visibility === 'public' || (await isOwner()))
  if (!visible) return { title: 'not found' }
  const preview = previewOf(trip, trip.photos.find((p) => !p.hidden))
  return { title: trip.name, description: trip.places || undefined, openGraph: { title: trip.name, images: preview ? [preview] : [] } }
}

export default async function TripPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const owner = await isOwner()
  const trip = await store.getTrip(slug)
  // share links are only reachable via /t/<token>
  if (!trip || !canSee(trip, { owner })) notFound()
  return <TripView trip={trip} owner={owner} />
}
