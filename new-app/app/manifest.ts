import type { MetadataRoute } from 'next'

/** "Add to home screen" (mobile pass, Dec 14 2026): opens the app full screen, straight into the workspace. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Transovo',
    short_name: 'Transovo',
    description: 'The business platform your AI agent runs.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  }
}
