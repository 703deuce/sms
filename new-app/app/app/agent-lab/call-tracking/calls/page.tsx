import { Suspense } from 'react'
import { CallsPage } from '@/components/agent-lab/call-tracking/calls-page'

export const metadata = { title: 'Calls · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <CallsPage />
    </Suspense>
  )
}
