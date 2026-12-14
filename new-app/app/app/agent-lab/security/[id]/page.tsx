import { Suspense } from 'react'
import { SecurityOverviewPage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityOverviewPage id={id} />
    </Suspense>
  )
}
