import { Suspense } from 'react'
import { Page } from '@/components/app/page-primitives'
import { SmsCampaigns } from '@/components/agent-lab/sms/sms-campaigns'

export const metadata = { title: 'SMS' }

/** SMS = the texting product: campaigns to lists and segments, plus their lists, templates and keywords. Conversations live in Inbox. */
export default function SmsPage() {
  return (
    <Page fluid>
      <Suspense>
        <SmsCampaigns />
      </Suspense>
    </Page>
  )
}
