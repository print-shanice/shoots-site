// Warm the local image cache in the background on server start (local store only).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { usingSupabase } = await import('./lib/store')
  if (usingSupabase) return
  const { warmLocal } = await import('./lib/store/local')
  setTimeout(() => warmLocal().catch((e) => console.error('shoots: could not prepare photos', e)), 500)
}
