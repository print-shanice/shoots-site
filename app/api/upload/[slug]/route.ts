// Local uploads only: online, the browser sends the file straight to storage (startUpload).
import { revalidatePath } from 'next/cache'
import { isOwner } from '@/lib/auth'
import { store, usingSupabase } from '@/lib/store'
import { JPEG_NAME, MAX_UPLOAD } from '@/lib/types'

const status = (code: number) => new Response(null, { status: code })

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (usingSupabase || !(await isOwner())) return status(404)
  const { slug } = await params
  const name = new URL(req.url).searchParams.get('name') ?? ''
  if (name.length > 200 || !JPEG_NAME.test(name)) return status(415)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD) return status(413)
  const data = Buffer.from(await req.arrayBuffer())
  if (!data.length || data.length > MAX_UPLOAD) return status(413)
  const photo = await store.addPhoto(slug, name, data)
  if (!photo) return status(415)
  revalidatePath('/', 'layout')
  return Response.json({ id: photo.id }, { status: 201 })
}
