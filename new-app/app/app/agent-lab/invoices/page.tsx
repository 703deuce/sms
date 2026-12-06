import { Receipt } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Invoices' }

export default function Page() {
  return (
    <PlannedPage
      icon={Receipt}
      title="Invoices"
      description="Bill your customers and keep track of what has been paid and what is still due."
    />
  )
}
