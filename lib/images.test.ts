import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { contentType, extension, probe, renderAll, VARIANTS } from './images'
import { SIZES } from './types'

// a 4000x3000 photo stored sideways (EXIF orientation 6) with camera and GPS metadata
const camera = () =>
  sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#7a2b2b' } })
    .withExif({ IFD0: { Make: 'TestCam', Model: 'X1' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 17/1 0/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()

describe('renderAll', () => {
  it('renders every size upright, at the right long edge, with no metadata', async () => {
    const input = await camera()
    const before = await sharp(input).metadata()
    expect(before.orientation).toBe(6)
    expect(before.exif?.includes('TestCam')).toBe(true)

    const { sizes, width, height } = await renderAll(input, SIZES)
    // rotated upright and capped at 3000 px
    expect([width, height]).toEqual([2250, 3000])
    for (const size of SIZES) {
      const m = await sharp(sizes[size]!).metadata()
      expect(m.format).toBe(VARIANTS[size].type)
      expect(Math.max(m.width!, m.height!)).toBe(VARIANTS[size].edge)
      expect(m.height!).toBeGreaterThan(m.width!)
      expect(m.exif).toBeUndefined()
      expect(m.orientation).toBeUndefined()
    }
  })

  it('never upscales small photos', async () => {
    const small = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#fff' } }).jpeg().toBuffer()
    const { sizes } = await renderAll(small, ['1280'])
    const m = await sharp(sizes['1280']!).metadata()
    expect([m.width, m.height]).toEqual([800, 600])
  })
})

describe('probe', () => {
  it('reports upright dimensions and a tiny blur image', async () => {
    const p = await probe(await camera())
    expect([p.width, p.height]).toEqual([3000, 4000])
    expect(p.blur).toMatch(/^data:image\/webp;base64,/)
    const tiny = await sharp(Buffer.from(p.blur.split(',')[1], 'base64')).metadata()
    expect(Math.max(tiny.width!, tiny.height!)).toBeLessThanOrEqual(24)
  })
})

describe('formats', () => {
  it('maps sizes to file types', () => {
    expect([contentType('640'), extension('640')]).toEqual(['image/webp', 'webp'])
    expect([contentType('og'), extension('og')]).toEqual(['image/jpeg', 'jpg'])
    expect([contentType('dl'), extension('dl')]).toEqual(['image/jpeg', 'jpg'])
  })

  it('matches the sizes the sync script uploads', () => {
    // the site requests these paths from storage, so the two lists must agree
    const src = readFileSync(new URL('../scripts/sync.mjs', import.meta.url), 'utf8')
    const literal = src.match(/const VARIANTS = (\{[\s\S]*?\n\})/)![1]
    expect(new Function(`return ${literal}`)()).toEqual(VARIANTS)
  })
})
