import Link from 'next/link'
import { hrefs } from './links'
import { MarketingLogo } from './logo'

const cols = [
  {
    title: 'Products',
    links: [
      { href: hrefs.freeChat, label: 'Free Chat' },
      { href: hrefs.aiImages, label: 'Images' },
      { href: hrefs.builder, label: 'Builder' },
      { href: hrefs.pricing, label: 'Pricing' },
    ],
  },
  {
    title: 'Launch apps',
    links: [
      { href: hrefs.chat, label: 'Open Free Chat' },
      { href: hrefs.images, label: 'Open Images Studio' },
      { href: hrefs.builderApp, label: 'Open Builder' },
      { href: hrefs.app, label: 'Log in' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: hrefs.terms, label: 'Terms of Service' },
      { href: hrefs.privacy, label: 'Privacy Policy' },
    ],
  },
] as const

export function MarketingFooter() {
  return (
    <footer id="site-footer" className="border-t border-border bg-muted/80">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.3fr_1fr_1fr_0.9fr]">
        <div>
          <MarketingLogo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Free search-backed AI chat with verified citations, free studio image creation with transparent PNGs, and design-first website &amp; SaaS app building.
          </p>
        </div>
        {cols.map((col) => (
          <div key={col.title}>
            <p className="text-sm font-semibold text-foreground">{col.title}</p>
            <ul className="mt-3 space-y-1">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-md text-sm text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-[34px]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© 2026 Transovo</p>
          <p>Free Chat · Images · Builder</p>
        </div>
      </div>
    </footer>
  )
}
