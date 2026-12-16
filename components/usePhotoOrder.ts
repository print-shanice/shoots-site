'use client'

import { useCallback, useEffect, useState, useTransition } from 'react'
import { movePhoto } from '@/app/actions'
import { moved, type Side } from '@/lib/order'
import type { PhotoProps } from '@/lib/access'

/** Photos that can be moved. Moves show at once; the page's own order waits until they are saved and
 *  nothing is `held`. */
export function usePhotoOrder(slug: string, given: PhotoProps[], held: boolean) {
  const [photos, setPhotos] = useState(given)
  const [pending, start] = useTransition()

  useEffect(() => {
    if (!pending && !held) setPhotos(given)
  }, [given, pending, held])

  const move = useCallback((id: string, beside: string, side: Side) => {
    setPhotos((list) => {
      const by = new Map(list.map((p) => [p.id, p]))
      return moved(list.map((p) => p.id), id, beside, side).map((x) => by.get(x)!)
    })
    start(() => movePhoto(slug, id, beside, side))
  }, [slug])

  return { photos, move }
}
