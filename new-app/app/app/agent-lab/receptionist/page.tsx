import { Headset } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'AI Receptionist' }

export default function Page() {
  return (
    <PlannedPage
      icon={Headset}
      title="AI Receptionist"
      description="Answers your calls and texts, books appointments, takes messages and hands off to you when needed."
      links={[
        { label: 'Calls', href: '/app/agent-lab/call-tracking/calls', hint: 'Incoming receptionist calls with who called, a summary and the transcript.' },
        { label: 'Team', href: '/app/agent-lab/team', hint: 'Add or manage the receptionist agent (AI receptionist template).' },
      ]}
    />
  )
}
