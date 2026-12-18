import Link from 'next/link'
import { hrefs } from './links'
import { MarketingLogo } from './logo'

const cols = [
  {
    title: 'Products',
    links: [
      { href: hrefs.chat, label: 'Free Chat' },
      { href: hrefs.agent, label: 'The Agent' },
      { href: hrefs.builder, label: 'The Builder' },
      { href: hrefs.security, label: 'Security' },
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
            Autonomous AI that researches, builds and executes inside its own isolated computer.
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
          <p>Agent · Builder · Security</p>
        </div>
      </div>
    </footer>
  )
}
