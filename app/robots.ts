import type { MetadataRoute } from 'next'

// keep share links, auth and raw files out of search indexes
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/t/', '/login', '/media/', '/download/', '/song/', '/api/'] } }
}
