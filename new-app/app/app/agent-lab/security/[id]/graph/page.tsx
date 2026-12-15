import { Suspense } from 'react'
import { SecurityGraphPage } from '@/components/agent-lab/security/security-ops-pages'

export const metadata = { title: 'Security graph' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityGraphPage id={id} />
    </Suspense>
  )
}
