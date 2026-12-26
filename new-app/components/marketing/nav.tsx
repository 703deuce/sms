'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ChevronRight, Menu, X } from 'lucide-react'
import { hrefs } from './links'
import { MarketingLogo } from './logo'
import { PrimaryCta } from './cta'
import { cn } from '../../lib/utils'
import { Button } from '@/components/ui/button'

export type MarketingPageKey = 'home' | 'free-chat' | 'ai-images' | 'builder' | 'pricing' | 'terms' | 'privacy' | 'ai-clipper' | 'video-editor'

const productLinks: { key: MarketingPageKey; href: string; label: string }[] = [
  { key: 'free-chat', href: hrefs.freeChat, label: 'Free Chat' },
  { key: 'ai-images', href: hrefs.aiImages, label: 'Images' },
  { key: 'builder', href: hrefs.builder, label: 'Builder' },
]

function primaryCtaFor(current?: MarketingPageKey): { href: string; label: string; shortLabel: string } {
  if (current === 'ai-images') {
    return { href: hrefs.images, label: 'Open Images Studio', shortLabel: 'Open Studio' }
  }
  if (current === 'builder') {
    return { href: hrefs.builderApp, label: 'Open Builder', shortLabel: 'Build now' }
  }
  return { href: hrefs.chat, label: 'Try Free Chat', shortLabel: 'Try Chat' }
}

export function MarketingNav({ current }: { current?: MarketingPageKey }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const cta = primaryCtaFor(current)
  const pricingHref = hrefs.pricing
  const showPricing = true

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  return (
    <header data-harbor-public={current === 'home' || current === 'builder' || current === 'pricing' ? current : undefined} className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <MarketingLogo />
        </div>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {productLinks.map((link) => {
            const active = current === link.key
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-[40px] items-center rounded-full px-3.5 py-1.5 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-3 focus-visible:ring-ring/50',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-foreground/75 hover:bg-muted/80 hover:text-foreground',
                )}
              >
                {link.label}
              </Link>
            )
          })}
          {showPricing ? (
            <Link
              href={pricingHref}
              className="inline-flex min-h-[40px] items-center rounded-full px-3.5 py-1.5 text-sm font-medium text-foreground/75 outline-none transition-colors duration-200 hover:bg-muted/80 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Pricing
            </Link>
          ) : null}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href={hrefs.app}
            data-testid="nav-login-link"
            className="hidden min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 sm:inline-flex"
          >
            Log in
          </Link>
          <PrimaryCta
            href={cta.href}
            className="h-11 min-h-[44px] rounded-full px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm"
          >
            <span className="sm:hidden">{cta.shortLabel}</span>
            <span className="hidden sm:inline">{cta.label}</span>
            <ChevronRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
          </PrimaryCta>

          <div className="relative md:hidden">
            <Button variant="outline"
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              data-testid="nav-mobile-toggle"
              className="flex size-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-border bg-card text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {mobileOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
            </Button>
            {mobileOpen ? (
              <div
                role="dialog"
                aria-label="Mobile navigation"
                className="absolute right-0 mt-2 w-64 rounded-2xl border border-border bg-popover p-2.5 shadow-xl"
              >
                <div className="space-y-1">
                  {productLinks.map((link) => {
                    const active = current === link.key
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={() => setMobileOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-medium transition-colors',
                          active
                            ? 'bg-primary/10 text-primary'
                            : 'text-foreground hover:bg-muted',
                        )}
                      >
                        {link.label}
                      </Link>
                    )
                  })}
                  {showPricing ? (
                    <Link
                      href={pricingHref}
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-medium text-foreground hover:bg-muted"
                    >
                      Pricing
                    </Link>
                  ) : null}
                  <div className="my-1.5 border-t border-border" />
                  <Link
                    href={hrefs.app}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[44px] items-center rounded-xl px-3.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Log in
                  </Link>
                  <Link
                    href={cta.href}
                    onClick={() => setMobileOpen(false)}
                    className="mt-1 flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-center text-sm font-medium text-primary-foreground shadow-sm hover:bg-[#0f3fc4]"
                  >
                    {cta.label}
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  )
}
