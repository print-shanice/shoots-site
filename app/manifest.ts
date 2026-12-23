import type { MetadataRoute } from 'next'

// standalone so CSS can detect the home-screen app; no start_url, so a saved share link opens itself
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'shoots',
    short_name: 'shoots',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
      { src: '/apple-icon1.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
