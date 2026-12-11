import sharp from 'sharp'
import type { Size } from './types'

sharp.cache(false)

// limit concurrent decodes; a 24 MP JPEG needs ~70 MB while resizing
let running = 0
const waiting: (() => void)[] = []
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r))
  running++
  try {
    return await fn()
  } finally {
    running--
    waiting.shift()?.()
  }
}

/** Output sizes (long edge, px). WebP for screens, JPEG for link previews and downloads. */
export const VARIANTS: Record<Size, { edge: number; type: 'webp' | 'jpeg'; quality: number }> = {
  '640': { edge: 640, type: 'webp', quality: 78 },
  '1280': { edge: 1280, type: 'webp', quality: 80 },
  '2048': { edge: 2048, type: 'webp', quality: 82 },
  '3000': { edge: 3000, type: 'webp', quality: 84 },
  og: { edge: 1200, type: 'jpeg', quality: 82 },
  dl: { edge: 3000, type: 'jpeg', quality: 90 },
}

export const contentType = (size: Size) => (VARIANTS[size].type === 'webp' ? 'image/webp' : 'image/jpeg')
export const extension = (size: Size) => (VARIANTS[size].type === 'webp' ? 'webp' : 'jpg')

/** Render all sizes from one decode. Applies EXIF orientation; sharp strips metadata (GPS, camera) by default. */
export function renderAll(input: string | Buffer, want: readonly Size[]): Promise<{ sizes: Partial<Record<Size, Buffer>>; width: number; height: number }> {
  return slot(async () => {
    const base = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize({ width: 3000, height: 3000, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
      .raw()
      .toBuffer({ resolveWithObject: true })
    const raw = { raw: { width: base.info.width, height: base.info.height, channels: base.info.channels } }
    const out: Partial<Record<Size, Buffer>> = {}
    for (const size of want) {
      const v = VARIANTS[size]
      let img = sharp(base.data, raw)
      if (v.edge < 3000) img = img.resize({ width: v.edge, height: v.edge, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
      img = img.sharpen({ sigma: v.edge <= 1280 ? 0.5 : 0.35 })
      out[size] = await (v.type === 'webp'
        ? img.webp({ quality: v.quality, effort: 4, smartSubsample: true })
        : img.jpeg({ quality: v.quality, mozjpeg: true, chromaSubsampling: v.quality >= 90 ? '4:4:4' : '4:2:0' })
      ).toBuffer()
    }
    return { sizes: out, width: base.info.width, height: base.info.height }
  })
}

/** Display dimensions (after EXIF orientation) and a 24 px blur placeholder as a data URL. */
export async function probe(file: string | Buffer): Promise<{ width: number; height: number; blur: string }> {
  const m = await sharp(file, { failOn: 'none' }).metadata()
  const w = m.width ?? 3, h = m.height ?? 2
  const dims = (m.orientation ?? 1) >= 5 ? { width: h, height: w } : { width: w, height: h }
  // JPEG shrink-on-load decodes at 1/8 scale
  const tiny = await sharp(file, { failOn: 'none' }).rotate().resize(24, 24, { fit: 'inside' }).webp({ quality: 50 }).toBuffer()
  return { ...dims, blur: `data:image/webp;base64,${tiny.toString('base64')}` }
}

/** True for data sharp reads as a JPEG. */
export async function isJpeg(data: Buffer): Promise<boolean> {
  try {
    return (await sharp(data).metadata()).format === 'jpeg'
  } catch {
    return false
  }
}
