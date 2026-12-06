import { Workflow } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { AutomationsPage } from '@/components/agent-lab/sms/automations-page'

export const metadata = { title: 'Automations' }

export default function Page_() {
  return (
    <Page fluid>
      <PageHeader
        icon={Workflow}
        title="Automations"
        description="Drips, keyword replies, missed-call text-back and auto-replies. Pauses for quiet hours and stops when people reply or opt out."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'Automations' }]}
      />
      <AutomationsPage />
    </Page>
  )
}
