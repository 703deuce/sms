import Link from 'next/link'
import { hrefs } from './links'
import { MarketingLogo } from './logo'

const cols = [
  {
    title: 'Platform',
    links: [
      { href: hrefs.platform, label: 'Everything included' },
      { href: hrefs.communication, label: 'Phone, SMS and receptionist' },
      { href: hrefs.agent, label: 'Your agent' },
      { href: hrefs.payments, label: 'Estimates, invoices, payments' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { href: hrefs.app, label: 'Get started' },
      { href: hrefs.app, label: 'Log in' },
      { href: hrefs.clipsHome, label: 'Transovo Clips' },
      { href: hrefs.help, label: 'Help' },
    ],
  },
] as const

export function MarketingFooter() {
  return (
    <footer className="border-t border-border bg-muted">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <MarketingLogo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Phone, texting, an AI receptionist, CRM, calendar, invoices and payments in one place, run by your own AI agent.
          </p>
        </div>
        {cols.map((col) => (
          <div key={col.title}>
            <p className="text-sm font-semibold text-foreground">
              {col.title}
            </p>
            <ul className="mt-4 space-y-2">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-sm text-foreground/80 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 rounded-sm"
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
          <p>Built for service businesses</p>
        </div>
      </div>
    </footer>
  )
}
