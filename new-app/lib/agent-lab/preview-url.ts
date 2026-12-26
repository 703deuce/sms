export type PreviewTarget =
  | { kind: 'embed'; url: string }
  | { kind: 'external'; url: string; host: string }
  | { kind: 'invalid'; url: string }

/** Matches the /app Content-Security-Policy frame-src: 'self' and https://*.sites.transovo.ai. */
export function classifyPreviewUrl(raw: string, origin: string): PreviewTarget {
  const value = raw.trim()
  if (!value) return { kind: 'invalid', url: '' }
  try {
    const u = new URL(value, origin)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { kind: 'invalid', url: '' }
    if (u.username || u.password) return { kind: 'invalid', url: '' }
    if (u.origin === new URL(origin).origin) return { kind: 'embed', url: value }
    if (u.protocol === 'https:' && !u.port && u.hostname.endsWith('.sites.transovo.ai')) return { kind: 'embed', url: u.toString() }
    return { kind: 'external', url: u.toString(), host: u.hostname }
  } catch {
    return { kind: 'invalid', url: '' }
  }
}
