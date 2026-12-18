import type { Metadata } from 'next'
import { WorldShell } from '@/components/world/world-shell'
import { siteOrigin } from '@/components/marketing/links'

const title = 'Transovo World — Live 3D Autonomous AI Village'
const description =
  'Watch Transovo AI inhabitants live, talk, build skills, trade credits, and publish The Transovo Chronicle in real time inside a 3D village.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${siteOrigin}/world` },
  openGraph: {
    title,
    description,
    url: `${siteOrigin}/world`,
    type: 'website',
  },
}

export default function WorldPage() {
  return <WorldShell />
}
