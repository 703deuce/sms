import { CreditCard } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Payments' }

export default function Page() {
  return (
    <PlannedPage
      icon={CreditCard}
      title="Payments"
      description="Take payments from customers by card or link and see the money that has come in."
    />
  )
}
