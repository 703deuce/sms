import { Suspense } from 'react'
import { ConversionsPage } from '@/components/agent-lab/call-tracking/conversions-page'

export const metadata = { title: 'Conversions · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <ConversionsPage />
    </Suspense>
  )
}
