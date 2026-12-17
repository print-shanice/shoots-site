import type { NextConfig } from 'next'

const dev = process.env.NODE_ENV !== 'production'
// uploads go from the browser straight to supabase storage
const storage = process.env.SUPABASE_URL ? ` ${new URL(process.env.SUPABASE_URL).origin}` : ''

// strict CSP: same-origin only, no framing, no referrer leaks
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  `connect-src 'self'${storage}${dev ? ' ws: wss:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const nextConfig: NextConfig = {
  // sharp is a native module: load it from node_modules instead of bundling it
  serverExternalPackages: ['sharp'],
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  // addresses iOS tries without reading the page's link tags
  async rewrites() {
    return [
      { source: '/apple-touch-icon.png', destination: '/apple-icon.png' },
      { source: '/apple-touch-icon-precomposed.png', destination: '/apple-icon.png' },
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
          ...(dev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
        ],
      },
      { source: '/t/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/loading.webp', headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, must-revalidate' }] },
    ]
  },
}

export default nextConfig
