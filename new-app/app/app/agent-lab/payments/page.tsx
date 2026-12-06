import { CreditCard } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Payments' }

export default function Page() {
  return (
    <PlannedPage
      icon={CreditCard}
      title="Payments"
      description="Send invoices and take payments from customers, and see what has been paid and what is due."
    />
  )
}
