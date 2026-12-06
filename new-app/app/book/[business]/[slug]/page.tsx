import { Suspense } from 'react'
import { PublicBookPage } from '@/components/agent-lab/calendar/public-book'

export const metadata = { title: 'Book a time' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ business: string; slug: string }> }) {
  const { business, slug } = await params
  return (
    <Suspense>
      <PublicBookPage business={business} slug={slug} />
    </Suspense>
  )
}
