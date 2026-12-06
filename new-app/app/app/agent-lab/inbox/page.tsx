import { Page, PageHeader } from '@/components/app/page-primitives'
import { SmsInbox } from '@/components/agent-lab/sms/sms-inbox'

export const metadata = { title: 'Inbox' }

/** Shared inbox (three panes: conversations / thread / contact). Texts today; calls and email join the same list later. */
export default function InboxPage() {
  return (
    <Page fluid>
      <PageHeader
        title="Inbox"
        description="Every customer conversation in one place. Replies, delivery receipts and opt-outs arrive live, and the agent can answer for you."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'Inbox' }]}
      />
      <SmsInbox />
    </Page>
  )
}
