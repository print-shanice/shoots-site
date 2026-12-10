import { notFound } from 'next/navigation'
import LinkGate from '@/components/LinkGate'
import PhotoPage from '@/components/PhotoPage'
import { findShare } from '@/lib/share'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const share = await findShare((await params).token)
  const robots = { index: false, follow: false }
  if (!share) return { title: 'not found', robots }
  return { title: share.unlocked ? share.trip.name : { absolute: 'shoots' }, robots }
}

export default async function SharedPhoto({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params
  const share = await findShare(token)
  if (!share) notFound()
  if (!share.unlocked) return <LinkGate token={token} />
  return <PhotoPage trip={share.trip} id={id} owner={false} token={token} />
}
