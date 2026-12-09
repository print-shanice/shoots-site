// Called daily by the Vercel cron (vercel.json) so the free Supabase project doesn't pause.
import { usingSupabase } from '@/lib/store'
import { ping } from '@/lib/store/supabase'

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorised', { status: 401 })
  }
  if (usingSupabase) await ping()
  return Response.json({ ok: true })
}
