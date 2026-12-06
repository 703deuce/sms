import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { rvPublic } from '@/lib/server/reviews'
import { LandingView, type LandingData } from '@/components/reviews-public/landing-view'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'How did we do?', robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) notFound()
  const data = await rvPublic<LandingData>(`page/${code}`)
  if (!data) notFound()
  return <LandingView data={data} />
}
