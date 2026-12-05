import { Suspense } from 'react'
import { BuilderPage } from '@/components/agent-lab/builder/builder-page'

export const metadata = { title: 'Builder' }
export const dynamic = 'force-dynamic'

export default function AgentLabBuilderPage() {
  return (
    <Suspense>
      <BuilderPage />
    </Suspense>
  )
}
