import type { Metadata } from 'next'
export const metadata: Metadata = { title: 'Estimate', robots: { index: false, follow: false } }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-background text-foreground">{children}</div>
}
