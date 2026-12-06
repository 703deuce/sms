import { Suspense } from 'react'
import { OverviewPage } from '@/components/agent-lab/call-tracking/overview-page'

export const metadata = { title: 'Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <OverviewPage />
    </Suspense>
  )
}
