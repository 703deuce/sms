import { Suspense } from 'react'
import { SecurityAssetsPage } from '@/components/agent-lab/security/security-ops-pages'

export const metadata = { title: 'Security assets' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <SecurityAssetsPage id={id} />
    </Suspense>
  )
}
