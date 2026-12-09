'use client'

import { useState } from 'react'
import { stayHere } from './Curtain'

/** Downloads every visible photo of a trip as one zip, built client-side from the per-photo download routes. */
export default function DownloadAll({ files, name }: { files: { href: string; name: string }[]; name: string }) {
  const [state, setState] = useState<{ busy: boolean; done: number; failed: boolean }>({ busy: false, done: 0, failed: false })

  const run = async () => {
    if (state.busy) return
    setState({ busy: true, done: 0, failed: false })
    try {
      const { zipSync } = await import('fflate')
      const out: Record<string, Uint8Array> = {}
      let done = 0
      // 3 requests at a time
      const queue = [...files]
      const worker = async () => {
        for (let f = queue.shift(); f; f = queue.shift()) {
          const res = await fetch(f.href, { credentials: 'same-origin' })
          if (!res.ok) throw new Error(`${res.status}`)
          out[f.name] = new Uint8Array(await res.arrayBuffer())
          setState((s) => ({ ...s, done: ++done }))
        }
      }
      await Promise.all([worker(), worker(), worker()])
      // JPEGs are already compressed; store without deflate
      const ordered = Object.fromEntries(files.map((f) => [f.name, [out[f.name], { level: 0 }] as [Uint8Array, { level: 0 }]]))
      const zip = zipSync(ordered)
      const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `${name}.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setState({ busy: false, done: 0, failed: false })
    } catch {
      setState({ busy: false, done: 0, failed: true })
    }
  }

  return (
    <button type="button" className="text-btn" onClick={(e) => { stayHere(e); run() }} aria-busy={state.busy} aria-live="polite">
      {state.busy ? `preparing ${state.done} of ${files.length}` : state.failed ? 'couldn’t download, try again' : 'download all'}
    </button>
  )
}
