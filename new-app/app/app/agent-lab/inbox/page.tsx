import { MessagesSquare } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Inbox' }

export default function Page() {
  return (
    <PlannedPage
      icon={MessagesSquare}
      title="Inbox"
      description="Every text, call and email from your customers in one place, so the agent and your team can read and reply in one thread."
    />
  )
}
