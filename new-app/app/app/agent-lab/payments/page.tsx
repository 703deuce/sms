import { Suspense } from 'react'
import { PaymentsPage } from '@/components/agent-lab/payments/payments-page'

export const metadata = { title: 'Payments' }

export default function Page() {
  return <Suspense fallback={null}><PaymentsPage /></Suspense>
}
