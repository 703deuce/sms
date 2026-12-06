import { MessageSquareText } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { SmsInbox } from '@/components/agent-lab/sms/sms-inbox'

export const metadata = { title: 'SMS' }

export default function Page_() {
  return (
    <Page fluid>
      <PageHeader
        icon={MessageSquareText}
        title="SMS"
        description="Text with customers. Replies, delivery receipts and opt-outs arrive live, and the agent can answer for you."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'SMS' }]}
      />
      <SmsInbox />
    </Page>
  )
}
