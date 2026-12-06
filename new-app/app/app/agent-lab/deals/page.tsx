import { Suspense } from 'react'
import { DealsPage } from '@/components/agent-lab/crm/deals-page'

export const metadata = { title: 'Deals' }

export default function Page() {
  return (
    <Suspense>
      <DealsPage />
    </Suspense>
  )
}
