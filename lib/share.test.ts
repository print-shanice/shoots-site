import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Trip } from './types'
import { trip } from '@/test/fixtures'

const state = vi.hoisted(() => ({ trip: null as Trip | null, unlocked: false }))

vi.mock('./store', () => ({
  store: { getTripByToken: vi.fn(async (token: string) => (state.trip?.links.some((l) => l.token === token) ? state.trip : null)) },
}))
vi.mock('./auth', () => ({ linkUnlocked: vi.fn(async () => state.unlocked) }))

const { findShare } = await import('./share')

beforeEach(() => {
  state.trip = trip()
  state.unlocked = false
})

describe('findShare', () => {
  it('finds the trip and link, and whether its password was entered', async () => {
    expect(await findShare('tok123')).toMatchObject({ trip: { slug: 'alps-2026' }, link: { id: 'l1' }, unlocked: false })
    state.unlocked = true
    expect((await findShare('tok123'))!.unlocked).toBe(true)
  })

  it('finds nothing for an unknown token', async () => {
    expect(await findShare('nope')).toBeNull()
  })
})
