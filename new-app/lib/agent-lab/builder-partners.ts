/**
 * Builder partner links (affiliate slots). Read from the server environment at request time, so a link is added by setting
 * the variable (e.g. BUILDER_AFF_HOSTINGER=https://…) and restarting the app: no code change and no rebuild. Unset = the
 * partner's plain home page. Only http(s) URLs are accepted.
 */
const DEFAULTS = {
  hostinger: { name: 'Hostinger', url: 'https://www.hostinger.com/' },
  bluehost: { name: 'Bluehost', url: 'https://www.bluehost.com/' },
  vercel: { name: 'Vercel', url: 'https://vercel.com/' },
  netlify: { name: 'Netlify', url: 'https://www.netlify.com/' },
} as const

function envUrl(name: string): string | null {
  const v = process.env[name]?.trim()
  if (!v) return null
  try {
    const u = new URL(v)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

export function builderPartners(): { hosting: { id: string; name: string; url: string }[]; shopify: string } {
  return {
    hosting: Object.entries(DEFAULTS).map(([id, d]) => ({ id, name: d.name, url: envUrl(`BUILDER_AFF_${id.toUpperCase()}`) ?? envUrl(`NEXT_PUBLIC_BUILDER_AFF_${id.toUpperCase()}`) ?? d.url })),
    shopify: envUrl('BUILDER_AFF_SHOPIFY') ?? envUrl('NEXT_PUBLIC_BUILDER_AFF_SHOPIFY') ?? 'https://www.shopify.com/',
  }
}
