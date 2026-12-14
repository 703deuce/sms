import { Suspense } from 'react'
import { SecurityFindingPage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security finding' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string; fid: string }> }) {
  const { id, fid } = await params
  return (
    <Suspense>
      <SecurityFindingPage id={id} fid={fid} />
    </Suspense>
  )
}
