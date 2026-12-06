import { MessageSquareText } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'SMS' }

export default function Page() {
  return (
    <PlannedPage
      icon={MessageSquareText}
      title="SMS"
      description="Send texts and campaigns to your customers, with opt-outs and compliance handled for you."
    />
  )
}
