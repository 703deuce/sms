import { Page } from '@/components/app/page-primitives'
import { CompliancePage } from '@/components/agent-lab/sms/compliance-page'

export const metadata = { title: 'Compliance' }

export default function Page_() {
  return (
    <Page fluid>
      <CompliancePage />
    </Page>
  )
}
