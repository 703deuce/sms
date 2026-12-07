import { Page, PageHeader } from '@/components/app/page-primitives'
import { SmsSettingsHome } from '@/components/agent-lab/sms/settings-home'

export const metadata = { title: 'Texting settings' }

/** SMS Settings home: Numbers · Inbox · Compliance messaging · Alerts, grouped in one place (W11). The grouped pages stay canonical — this surface links to them. */
export default function SmsSettingsPage() {
  return (
    <Page fluid>
      <PageHeader
        title="Texting settings"
        description="Everything that controls how texting works, in one place: your numbers, the Inbox, compliance messaging, and alerts."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'SMS', href: '/app/agent-lab/sms' }, { label: 'Settings' }]}
      />
      <SmsSettingsHome />
    </Page>
  )
}
