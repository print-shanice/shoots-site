import { describe, expect, it, vi } from 'vitest'

// the config reads NODE_ENV when it loads
async function headers(env: string) {
  vi.stubEnv('NODE_ENV', env)
  vi.resetModules()
  const config = (await import('./next.config')).default
  const all = await config.headers!()
  return Object.fromEntries(all.find((h) => h.source === '/:path*')!.headers.map((h) => [h.key, h.value]))
}

describe('security headers', () => {
  it('sets a strict policy in production', async () => {
    const h = await headers('production')
    const csp = h['Content-Security-Policy']
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).not.toMatch(/https?:/)
    expect(h['Referrer-Policy']).toBe('same-origin')
    expect(h['X-Frame-Options']).toBe('DENY')
    expect(h['X-Content-Type-Options']).toBe('nosniff')
    expect(h['Strict-Transport-Security']).toMatch(/max-age=\d+/)
  })

  it('skips HSTS in development', async () => {
    expect((await headers('development'))['Strict-Transport-Security']).toBeUndefined()
  })

  it('keeps share links out of search engines', async () => {
    vi.resetModules()
    const all = await (await import('./next.config')).default.headers!()
    expect(all.find((h) => h.source === '/t/:path*')!.headers).toContainEqual({ key: 'X-Robots-Tag', value: 'noindex, nofollow' })
  })
})
