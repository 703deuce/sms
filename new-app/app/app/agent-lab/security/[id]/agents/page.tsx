import { Suspense } from 'react'
import { SecurityAgentsPage } from '@/components/agent-lab/security/security-ops-pages'

export const metadata = { title: 'Security agents' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityAgentsPage id={id} />
    </Suspense>
  )
}
