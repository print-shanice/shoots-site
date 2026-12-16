import { revalidatePath } from 'next/cache'
import { isOwner } from '@/lib/auth'
import { serveSong } from '@/lib/serve'
import { MAX_SONG, SONG_FILE, validSeconds } from '@/lib/song'
import { store, usingSupabase } from '@/lib/store'

type Context = { params: Promise<{ slug: string }> }
const status = (code: number) => new Response(null, { status: code })

export async function GET(req: Request, { params }: Context) {
  return serveSong(req, (await params).slug)
}

/** Local uploads only: online, the browser sends the file straight to storage (startSong). */
export async function POST(req: Request, { params }: Context) {
  if (usingSupabase || !(await isOwner())) return status(404)
  const query = new URL(req.url).searchParams
  const name = query.get('name') ?? ''
  const seconds = Number(query.get('seconds'))
  if (name.length > 200 || !SONG_FILE.test(name) || !validSeconds(seconds)) return status(415)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_SONG) return status(413)
  const data = Buffer.from(await req.arrayBuffer())
  if (!data.length || data.length > MAX_SONG) return status(413)
  if (!(await store.addSong((await params).slug, name, seconds, data))) return status(415)
  revalidatePath('/', 'layout')
  return status(201)
}
