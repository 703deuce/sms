import { Suspense } from 'react'
import { SecurityActivityPage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security activity' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityActivityPage id={id} />
    </Suspense>
  )
}
