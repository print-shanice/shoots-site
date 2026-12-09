import { notFound } from 'next/navigation'
import PhotoPage from '@/components/PhotoPage'
import { canSee } from '@/lib/access'
import { store } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const trip = await store.getTripByToken((await params).token)
  return { title: trip?.name ?? 'not found', robots: { index: false, follow: false } }
}

export default async function SharedPhoto({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params
  const trip = await store.getTripByToken(token)
  if (!trip || trip.visibility === 'private' || !canSee(trip, { owner: false, token })) notFound()
  return <PhotoPage trip={trip} id={id} owner={false} shared />
}
