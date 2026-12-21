import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/components/marketing/links'

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    { path: '/', priority: 1.0 },
    { path: '/free-chat', priority: 0.9 },
    { path: '/ai-images', priority: 0.9 },
    { path: '/builder', priority: 0.9 },
    { path: '/pricing', priority: 0.8 },
    { path: '/terms', priority: 0.4 },
    { path: '/privacy', priority: 0.4 },
  ]
  const lastModified = new Date()
  return routes.map((r) => ({
    url: `${siteOrigin}${r.path}`,
    lastModified,
    changeFrequency: r.priority >= 0.8 ? 'weekly' : 'monthly',
    priority: r.priority,
  }))
}
