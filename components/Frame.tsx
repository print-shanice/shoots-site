'use client'

import { ViewTransition } from 'react'
import type { PhotoProps } from '@/lib/access'

/** Photo with a loader background. The fade-in is driven by the inline script in app/layout.tsx;
 *  the ViewTransition morphs it into and out of the photo page. Only for `photo` navigations: between
 *  the front page and a trip every photo would pair up and fly. */
export default function Frame({
  p, sizes, eager = false, priority = false, className = '', style,
}: {
  p: PhotoProps; sizes: string; eager?: boolean; priority?: boolean; className?: string; style?: React.CSSProperties
}) {
  return (
    <ViewTransition name={p.vt} share={{ photo: 'morph', default: 'none' }} default="none">
      <span className={`frame ${className}`} style={style} data-vt={p.vt}>
        <img
          src={p.src}
          srcSet={p.srcSet}
          sizes={sizes}
          width={p.width}
          height={p.height}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
          draggable={false}
          suppressHydrationWarning
        />
      </span>
    </ViewTransition>
  )
}
