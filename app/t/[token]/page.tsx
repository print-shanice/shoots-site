import { notFound } from 'next/navigation'
import LinkGate from '@/components/LinkGate'
import TripView from '@/components/TripView'
import { findShare } from '@/lib/share'

export const dynamic = 'force-dynamic'

// no preview image or trip name: link previews are fetched without the password
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const share = await findShare((await params).token)
  const robots = { index: false, follow: false }
  if (!share) return { title: 'not found', robots }
  return { title: share.unlocked ? share.trip.name : { absolute: 'shoots' }, robots }
}

export default async function SharedTrip({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const share = await findShare(token)
  if (!share) notFound()
  if (!share.unlocked) return <LinkGate token={token} />
  return <TripView trip={share.trip} owner={false} token={token} />
}
