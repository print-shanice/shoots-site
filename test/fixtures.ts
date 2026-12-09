import type { Photo, Trip } from '@/lib/types'

export function photo(id: string, over: Partial<Photo> = {}): Photo {
  return { id, file: `${id}.jpg`, width: 3000, height: 2000, place: '', hidden: false, version: 'v1', blur: '', ...over }
}

export function trip(over: Partial<Trip> = {}): Trip {
  return {
    slug: 'alps-2026',
    name: 'alps 2026',
    places: '',
    visibility: 'public',
    token: 'tok123',
    downloads: false,
    photos: [photo('a'), photo('b', { hidden: true }), photo('c')],
    ...over,
  }
}
