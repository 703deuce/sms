import { Suspense } from 'react'
import { YourAgentPage } from '@/components/agent-lab/team/your-agent-page'

export const metadata = { title: 'Your agent' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <YourAgentPage />
    </Suspense>
  )
}
