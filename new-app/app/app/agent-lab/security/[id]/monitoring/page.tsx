import { Suspense } from 'react'
import { SecurityMonitoringPage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security monitoring' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityMonitoringPage id={id} />
    </Suspense>
  )
}
