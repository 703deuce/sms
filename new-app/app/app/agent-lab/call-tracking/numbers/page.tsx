import { Suspense } from 'react'
import { NumbersPage } from '@/components/agent-lab/call-tracking/numbers-page'

export const metadata = { title: 'Numbers · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <NumbersPage />
    </Suspense>
  )
}
