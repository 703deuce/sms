'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { Button } from '@/components/ui/button'

export function HarborEyebrow({
  children,
  pulse = false,
  className,
}: {
  children: ReactNode
  pulse?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full border border-[#c7dcff] bg-[#eef4ff] px-3.5 py-1.5 text-xs font-medium tracking-wide text-[#0f3fc4] shadow-[0_1px_2px_rgba(22,82,240,0.06)]',
        className,
      )}
    >
      {pulse ? (
        <span className="relative flex size-2" aria-hidden>
          <span className="absolute inline-flex size-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
        </span>
      ) : null}
      {children}
    </span>
  )
}

export function HarborPointList({ items, className }: { items: readonly string[]; className?: string }) {
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((text) => (
        <li key={text} className="flex items-start gap-3 text-sm leading-relaxed text-foreground/85 sm:text-[0.95rem]">
          <span
            aria-hidden
            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
          >
            <Check className="size-3.5 stroke-[2.5]" />
          </span>
          <span>{text}</span>
        </li>
      ))}
    </ul>
  )
}

export function HarborBrowserFrame({
  url,
  badge,
  actions,
  children,
  className,
  badgeClassName,
}: {
  url: string
  badge?: string
  /** Extra classes for the badge pill (e.g. hide it when the frame's container is narrow). */
  badgeClassName?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border border-[#d9e4f2] bg-white shadow-[0_20px_50px_-20px_rgba(11,31,51,0.16)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5edf7] bg-[#f8fbff] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex items-center gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-[#e2e8f0]" />
            <span className="size-2.5 rounded-full bg-[#e2e8f0]" />
            <span className="size-2.5 rounded-full bg-[#e2e8f0]" />
          </div>
          <div className="flex min-w-0 items-center gap-1.5 rounded-full border border-[#dce6f4] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155]">
            <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />
            <span className="truncate">{url}</span>
          </div>
          {badge ? (
            <span
              className={cn(
                'hidden rounded-full bg-[#eef4ff] px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-[#0f3fc4] sm:inline-flex',
                badgeClassName,
              )}
            >
              {badge}
            </span>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </div>
      {children}
    </div>
  )
}

export const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#f8fafc',
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
}

export function StickyMobileCta({
  heroSentinelId,
  label,
  href,
  onClick,
}: {
  heroSentinelId: string
  label: string
  href?: string
  onClick?: () => void
}) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
    const heroEl = document.getElementById(heroSentinelId)
    const footerEl = document.getElementById('site-footer')
    if (!heroEl) return

    let heroInView = true
    let footerInView = false
    const sync = () => setVisible(!heroInView && !footerInView)

    const heroObs = new IntersectionObserver(
      (entries) => {
        heroInView = Boolean(entries[0]?.isIntersecting)
        sync()
      },
      { threshold: 0.05 },
    )
    heroObs.observe(heroEl)

    let footerObs: IntersectionObserver | null = null
    if (footerEl) {
      footerObs = new IntersectionObserver(
        (entries) => {
          footerInView = Boolean(entries[0]?.isIntersecting)
          sync()
        },
        { threshold: 0.05 },
      )
      footerObs.observe(footerEl)
    }

    return () => {
      heroObs.disconnect()
      footerObs?.disconnect()
    }
  }, [heroSentinelId])

  if (!visible) return null

  const pillClass =
    'flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-[0_12px_30px_-8px_rgba(22,82,240,0.55)] transition-transform active:scale-[0.99]'

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-background/90 px-4 py-2.5 backdrop-blur-xl sm:hidden"
      style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
    >
      {href ? (
        <Link href={href} className={pillClass}>
          <span>{label}</span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <Button variant="ghost" type="button" onClick={onClick} className={pillClass}>
          <span>{label}</span>
          <ArrowRight className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  )
}
