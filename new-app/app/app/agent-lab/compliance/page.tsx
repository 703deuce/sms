import { ShieldCheck } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { CompliancePage } from '@/components/agent-lab/sms/compliance-page'

export const metadata = { title: 'Compliance' }

export default function Page_() {
  return (
    <Page fluid>
      <PageHeader
        icon={ShieldCheck}
        title="Compliance"
        description="Carrier registrations that let you text: A2P 10DLC brand and campaigns, toll-free verification, and opt-outs."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'Compliance' }]}
      />
      <CompliancePage />
    </Page>
  )
}
