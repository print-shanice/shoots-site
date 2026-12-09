import { notFound } from 'next/navigation'
import PhotoPage from '@/components/PhotoPage'
import { isOwner } from '@/lib/auth'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const trip = await store.getTrip((await params).slug)
  const visible = trip && (trip.visibility === 'public' || (await isOwner()))
  return { title: visible ? trip.name : 'not found' }
}

export default async function Photo({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { slug, id } = await params
  const fromHome = (await searchParams).from === 'home'
  const owner = await isOwner()
  const trip = await store.getTrip(slug)
  if (!trip || !(owner || trip.visibility === 'public')) notFound()
  return <PhotoPage trip={trip} id={id} owner={owner} shared={false} fromHome={fromHome} />
}
