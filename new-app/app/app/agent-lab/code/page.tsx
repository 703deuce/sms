import { Suspense } from 'react'
import { CodeWorkspace } from '@/components/agent-lab/code/code-workspace'

export const metadata = { title: 'Code' }
export const dynamic = 'force-dynamic'

export default function AgentLabCodePage() {
  return (
    <Suspense>
      <CodeWorkspace />
    </Suspense>
  )
}
