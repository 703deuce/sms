import { Suspense } from 'react'
import { InstallPage } from '@/components/agent-lab/call-tracking/install-page'

export const metadata = { title: 'Install · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <InstallPage />
    </Suspense>
  )
}
