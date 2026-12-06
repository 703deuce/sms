import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Reviews' }

/** Public review pages (customer-facing): the review landing page and a business's public reviews page. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-surface-raised text-foreground">{children}</div>
}
