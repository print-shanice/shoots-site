// Builds the photo folders and site settings the e2e server runs against.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

export const DIR = path.resolve('.e2e')
export const SHARE_TOKEN = 'e2e-share-token'
export const SHARE_PASSWORD = 'plum-otter-river-41'

const shapes = [[900, 600], [600, 900], [900, 600], [800, 800], [960, 540], [900, 600], [600, 900], [900, 600]]
const colours = ['#1f5060', '#7a2b2b', '#b98216', '#6f6570', '#201a1f', '#ebe8ee']

const trips = {
  'alps 2026': { count: 8, visibility: 'public', downloads: true, places: 'zermatt · grindelwald', hidden: ['a08'], placeOf: { a01: 'gornergrat' } },
  'lisbon 2025': { count: 6, visibility: 'public', downloads: false, places: 'lisbon' },
  // shared by link only: k01-k04, with downloads
  'korea 2025': { count: 5, visibility: 'private', downloads: false, places: 'seoul', links: [{ id: 'e2e-link', token: SHARE_TOKEN, name: 'friends', downloads: true, photos: ['k01', 'k02', 'k03', 'k04'], password: SHARE_PASSWORD, expires: '2999-01-01T00:00:00.000Z' }] },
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
    downloads: t.downloads,
    order: [],
    photos: {
      ...Object.fromEntries(Object.entries(t.placeOf ?? {}).map(([id, place]) => [id, { place }])),
      ...Object.fromEntries((t.hidden ?? []).map((id) => [id, { hidden: true }])),
    },
    links: t.links ?? [],
  }
}
// folders the site must ignore
await mkdir(path.join(DIR, 'shoots', '_pipeline'), { recursive: true })
await writeFile(path.join(DIR, 'shoots', '_pipeline', 'x.jpg'), await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).jpeg().toBuffer())
await writeFile(path.join(DIR, 'site.json'), JSON.stringify(state, null, 2))
