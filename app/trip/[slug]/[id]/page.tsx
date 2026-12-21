import { notFound } from 'next/navigation'
import PhotoPage from '@/components/PhotoPage'
import { isOwner } from '@/lib/auth'
import { previewOf } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const trip = await store.getTrip(slug)
  const owner = await isOwner()
  if (!trip || !(owner || trip.visibility === 'public')) return { title: 'not found' }
  const p = trip.photos.find((x) => x.id === id && (owner || !x.hidden))
  const preview = previewOf(trip, p)
  const description = p?.place || trip.places || undefined
  return { title: trip.name, description, openGraph: { title: trip.name, description, images: preview ? [preview] : [] } }
}

export default async function Photo({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { slug, id } = await params
  const fromHome = (await searchParams).from === 'home'
  const owner = await isOwner()
  const trip = await store.getTrip(slug)
  if (!trip || !(owner || trip.visibility === 'public')) notFound()
  return <PhotoPage trip={trip} id={id} owner={owner} fromHome={fromHome} />
}
