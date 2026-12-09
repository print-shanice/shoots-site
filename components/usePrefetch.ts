'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useRef } from 'react'

/** Full prefetch on hover/touch/focus so the photo page is ready for the view transition. */
export function usePrefetch() {
  const router = useRouter()
  const done = useRef(new Set<string>())
  return useCallback(
    (href: string) => {
      if (done.current.has(href)) return
      done.current.add(href)
      router.prefetch(href, { kind: 'full' })
    },
    [router],
  )
}
