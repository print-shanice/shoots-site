import { servePhoto } from '@/lib/serve'

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  return servePhoto(req, slug, id, 'dl')
}
