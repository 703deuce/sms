import { Suspense } from 'react'
import { FormsPage } from '@/components/agent-lab/call-tracking/forms-page'

export const metadata = { title: 'Forms · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <FormsPage />
    </Suspense>
  )
}
