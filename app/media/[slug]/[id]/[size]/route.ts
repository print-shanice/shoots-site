import { servePhoto } from '@/lib/serve'
import { SIZES, type Size } from '@/lib/types'

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string; size: string }> }) {
  const { slug, id, size } = await params
  if (!(SIZES as readonly string[]).includes(size) || size === 'dl') return new Response('not found', { status: 404 })
  return servePhoto(req, slug, id, size as Size)
}
