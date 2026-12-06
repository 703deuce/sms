import type { Metadata } from 'next'
import { PublicChrome } from '@/components/agent-lab/billing/public-chrome'
export const metadata: Metadata = { title: 'Client portal', robots: { index: false, follow: false } }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PublicChrome>{children}</PublicChrome>
}
