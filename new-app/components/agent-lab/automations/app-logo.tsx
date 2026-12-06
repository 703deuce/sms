'use client'

import { memo, useState } from 'react'
import { cn } from '@/lib/utils'

const SIZE = { xs: 'size-6 rounded-md text-[11px]', sm: 'size-8 rounded-md text-xs', md: 'size-10 rounded-lg text-sm', lg: 'size-14 rounded-xl text-lg' } as const

/** An app's real logo (cached through our own route), or its first letter if it has none. */
export const AppLogo = memo(function AppLogo({ slug, name, size = 'md', className }: { slug: string; name?: string; size?: keyof typeof SIZE; className?: string }) {
  const [failed, setFailed] = useState(false)
  const letter = (name || slug || '?').trim().charAt(0).toUpperCase()
  if (failed || !slug) {
    return <span aria-hidden className={cn('grid shrink-0 place-items-center bg-muted font-semibold text-muted-foreground', SIZE[size], className)}>{letter}</span>
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/agent-lab/automations/logo/${encodeURIComponent(slug.toLowerCase())}`}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 border border-border/60 bg-white object-contain p-1', SIZE[size], className)}
    />
  )
})

export function prettySlug(s: string) {
  return s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase())
}
