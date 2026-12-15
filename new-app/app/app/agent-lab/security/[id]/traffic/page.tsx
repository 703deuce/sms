import { Suspense } from 'react'
import { SecurityTrafficPage } from '@/components/agent-lab/security/security-ops-pages'

export const metadata = { title: 'Security traffic' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityTrafficPage id={id} />
    </Suspense>
  )
}
