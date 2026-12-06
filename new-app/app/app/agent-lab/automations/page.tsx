import { Page } from '@/components/app/page-primitives'
import { AutomationsPage } from '@/components/agent-lab/sms/automations-page'

export const metadata = { title: 'Automations' }

export default function Page_() {
  return (
    <Page fluid>
      <AutomationsPage />
    </Page>
  )
}
