import type { MetadataRoute } from 'next'
import { siteOrigin } from '@/components/marketing/links'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/app/admin/'],
      },
    ],
    sitemap: `${siteOrigin}/sitemap.xml`,
  }
}
