// Builds the photo folders and site settings the e2e server runs against.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

export const DIR = path.resolve('.e2e')
export const SHARE_TOKEN = 'e2e-share-token'

const shapes = [[900, 600], [600, 900], [900, 600], [800, 800], [960, 540], [900, 600], [600, 900], [900, 600]]
const colours = ['#1f5060', '#7a2b2b', '#b98216', '#6f6570', '#201a1f', '#ebe8ee']

const trips = {
  'alps 2026': { count: 8, visibility: 'public', downloads: true, places: 'zermatt · grindelwald', hidden: ['a08'] },
  'lisbon 2025': { count: 6, visibility: 'public', downloads: false, places: 'lisbon' },
  'korea 2025': { count: 5, visibility: 'link', downloads: false, places: 'seoul', token: SHARE_TOKEN },
  'notes 2024': { count: 4, visibility: 'private', downloads: false, places: '' },
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

await rm(DIR, { recursive: true, force: true })
const state = { trips: {} }
for (const [name, t] of Object.entries(trips)) {
  const folder = path.join(DIR, 'shoots', name)
  await mkdir(folder, { recursive: true })
  for (let i = 0; i < t.count; i++) {
    const [width, height] = shapes[i % shapes.length]
    const file = `${name[0]}${String(i + 1).padStart(2, '0')}.jpg`
    const img = sharp({ create: { width, height, channels: 3, background: colours[i % colours.length] } })
    await writeFile(path.join(folder, file), await img.jpeg().toBuffer())
  }
  state.trips[slug(name)] = {
    folder: name,
    places: t.places,
    visibility: t.visibility,
    token: t.token ?? `${slug(name)}-token`,
    downloads: t.downloads,
    order: [],
    photos: Object.fromEntries((t.hidden ?? []).map((id) => [id, { hidden: true }])),
  }
}
// folders the site must ignore
await mkdir(path.join(DIR, 'shoots', '_pipeline'), { recursive: true })
await writeFile(path.join(DIR, 'shoots', '_pipeline', 'x.jpg'), await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).jpeg().toBuffer())
await writeFile(path.join(DIR, 'site.json'), JSON.stringify(state, null, 2))
