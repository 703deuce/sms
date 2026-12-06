import { Workflow } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Automations' }

export default function Page() {
  return (
    <PlannedPage
      icon={Workflow}
      title="Automations"
      description="The agent adds, changes or removes scheduled jobs for you, and the backend scheduler runs them on time."
      links={[
        { label: 'Responsibilities', href: '/app/agent-lab/responsibilities', hint: 'Recurring jobs the agent runs for you today.' },
        { label: 'Assignments', href: '/app/agent-lab/assignments', hint: 'One-off work handed to the agent.' },
        { label: 'Goals', href: '/app/agent-lab/goals', hint: 'What you want the agent to work toward.' },
      ]}
    />
  )
}
