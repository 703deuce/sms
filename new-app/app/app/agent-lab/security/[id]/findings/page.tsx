import { Suspense } from 'react'
import { SecurityFindingsPage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security findings' }
export const dynamic = 'force-dynamic'

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string }> }) {
  const { id } = await params
  const { status } = await searchParams
  return (
    <Suspense>
      <SecurityFindingsPage id={id} initialStatus={status} />
    </Suspense>
  )
}
