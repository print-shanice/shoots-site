import type { Photo, ShareLink, Song, Trip } from '@/lib/types'

export function photo(id: string, over: Partial<Photo> = {}): Photo {
  return { id, file: `${id}.jpg`, width: 3000, height: 2000, place: '', hidden: false, version: 'v1', blur: '', ...over }
}

export function trip(over: Partial<Trip> = {}): Trip {
  return {
    slug: 'alps-2026',
    name: 'alps 2026',
    places: '',
    visibility: 'public',
    downloads: false,
    photos: [photo('a'), photo('b', { hidden: true }), photo('c')],
    links: [link()],
    ...over,
  }
}

export function song(over: Partial<Song> = {}): Song {
  return { name: 'fado', type: 'audio/mpeg', version: 's1', bytes: 10, seconds: 200, start: 30, ...over }
}

/** shares a and the publicly hidden b */
export function link(over: Partial<ShareLink> = {}): ShareLink {
  return { id: 'l1', token: 'tok123', name: 'friends', downloads: false, photos: ['a', 'b'], password: 'plum-otter-river-41', expires: '2999-01-01T00:00:00.000Z', ...over }
}
