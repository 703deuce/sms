import { FileText } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Estimates' }

export default function Page() {
  return (
    <PlannedPage
      icon={FileText}
      title="Estimates"
      description="Send a customer a quote they can approve, then turn the approved estimate into an invoice."
    />
  )
}
