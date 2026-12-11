'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { finishUpload, setOrder, startUpload } from '@/app/actions'
import { JPEG_NAME, MAX_UPLOAD } from '@/lib/types'

export interface Pending { key: number; progress: number; id?: string }

const AT_ONCE = 2

/** Sends one file; resolves with the response status (0 on network failure). */
function send(method: 'PUT' | 'POST', url: string, file: File, onProgress: (p: number) => void): Promise<{ status: number; body: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open(method, url)
    xhr.setRequestHeader('Content-Type', 'image/jpeg')
    if (method === 'PUT') xhr.setRequestHeader('x-upsert', 'false')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total) }
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText })
    xhr.onerror = () => resolve({ status: 0, body: '' })
    xhr.send(file)
  })
}

/** Uploads photos to a trip, two at a time. A pending photo stays until the page shows it. */
export function useUploads(slug: string, shown: readonly string[]) {
  const router = useRouter()
  const [pending, setPending] = useState<Pending[]>([])
  const [batch, setBatch] = useState({ total: 0, done: 0 })
  const [failed, setFailed] = useState(0)
  const queue = useRef<{ key: number; file: File }[]>([])
  const running = useRef(0)
  const next = useRef(0)
  const arrived = useRef<{ key: number; id: string }[]>([])
  const latest = useRef(shown)
  latest.current = shown

  const update = (key: number, change: Partial<Pending>) => setPending((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p)))
  const fail = (key: number) => {
    setPending((all) => all.filter((p) => p.key !== key))
    setFailed((n) => n + 1)
  }

  const upload = useCallback(async (key: number, file: File) => {
    const target = await startUpload(slug, file.name, file.size).catch(() => null)
    if (!target) return fail(key)
    const res = await send(target.key ? 'PUT' : 'POST', target.url, file, (progress) => update(key, { progress }))
    let id: string | null = null
    if (target.key) id = res.status < 300 && res.status >= 200 ? await finishUpload(slug, target.key, file.name).catch(() => null) : null
    else if (res.status === 201) id = (JSON.parse(res.body) as { id: string }).id
    if (!id) return fail(key)
    arrived.current.push({ key, id })
    update(key, { progress: 1, id })
    router.refresh()
  }, [slug, router])

  // two at a time can finish out of order: put the batch in the order it was picked
  const settle = useCallback(() => {
    const ids = arrived.current.sort((a, b) => a.key - b.key).map((a) => a.id)
    arrived.current = []
    if (ids.length < 2) return
    const rest = latest.current.filter((id) => !ids.includes(id))
    setOrder(slug, [...rest, ...ids]).then(() => router.refresh(), () => {})
  }, [slug, router])

  const pump = useCallback(() => {
    while (running.current < AT_ONCE && queue.current.length) {
      const { key, file } = queue.current.shift()!
      running.current++
      upload(key, file).finally(() => {
        running.current--
        setBatch((b) => ({ ...b, done: b.done + 1 }))
        pump()
        if (!running.current && !queue.current.length) settle()
      })
    }
  }, [upload, settle])

  const add = useCallback((files: Iterable<File>) => {
    const list = [...files]
    const ok = list.filter((f) => JPEG_NAME.test(f.name) && f.size > 0 && f.size <= MAX_UPLOAD)
    setFailed(list.length - ok.length)
    if (!ok.length) return
    const items = ok.map((file) => ({ key: next.current++, file }))
    setBatch((b) => (running.current || queue.current.length ? { ...b, total: b.total + items.length } : { total: items.length, done: 0 }))
    setPending((all) => [...all, ...items.map(({ key }) => ({ key, progress: 0 }))])
    queue.current.push(...items)
    pump()
  }, [pump])

  // a finished photo hands over to the real one once the page has it
  useEffect(() => {
    const have = new Set(shown)
    setPending((all) => (all.some((p) => p.id && have.has(p.id)) ? all.filter((p) => !(p.id && have.has(p.id))) : all))
  }, [shown])

  const busy = pending.some((p) => !p.id)
  useEffect(() => {
    if (!busy) return
    const stay = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [busy])

  const adding = batch.done < batch.total ? `adding ${batch.done + 1} of ${batch.total}` : ''
  return { pending, add, adding, failed: failed ? `couldn't add ${failed}` : '' }
}

/** Frames for photos on their way: the rabbits, and a line that fills as the file goes up. */
export function PendingTiles({ pending }: { pending: Pending[] }) {
  if (!pending.length) return null
  return (
    <div className="pending" aria-label="adding photos">
      {pending.map((p) => (
        <div key={p.key} className="tile">
          <span className="frame" />
          <span className="upload-line" aria-hidden="true"><i style={{ width: `${Math.round(p.progress * 100)}%` }} /></span>
        </div>
      ))}
    </div>
  )
}

/** Files dragged in from the desktop, not photos being reordered. */
export const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')
