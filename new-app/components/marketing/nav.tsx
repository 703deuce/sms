'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ChevronRight, Menu, X } from 'lucide-react'
import { hrefs } from './links'
import { MarketingLogo } from './logo'
import { PrimaryCta } from './cta'
import { cn } from '../../lib/utils'
import { SHOW_PHASE2_NAV_SURFACES } from '../../lib/sidebar-nav'

const links = [
  { href: hrefs.chat, label: 'Free Chat' },
  { href: hrefs.images, label: 'Images' },
  ...(SHOW_PHASE2_NAV_SURFACES ? [{ href: hrefs.agent, label: 'Agent' }] : []),
  { href: hrefs.builder, label: 'Builder' },
  { href: hrefs.security, label: 'Security' },
] as const

export function MarketingNav({ current: _current }: { current?: 'home' | 'ai-clipper' | 'video-editor' }) {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-8">
        <MarketingLogo />
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 outline-none transition-colors duration-300 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link
            href={hrefs.app}
            data-testid="nav-login-link"
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Log in
          </Link>
          <PrimaryCta href={hrefs.app} className="hidden h-9 px-4 sm:inline-flex">
            Get started
            <ChevronRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
          </PrimaryCta>
          <div className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              className="flex size-10 items-center justify-center rounded-lg border border-border bg-card text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {mobileOpen ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
            </button>
            {mobileOpen ? (
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-border bg-popover p-2 shadow-lg">
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted"
                  >
                    {link.label}
                  </Link>
                ))}
                <Link
                  href={hrefs.app}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Log in
                </Link>
                <Link
                  href={hrefs.app}
                  onClick={() => setMobileOpen(false)}
                  className="mt-1 block rounded-lg bg-primary px-3 py-2 text-center text-sm font-medium text-primary-foreground"
                >
                  Get started
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  )
}
