import { Hash } from 'lucide-react'
import { Page, PageHeader } from '@/components/app/page-primitives'
import { NumbersPage } from '@/components/agent-lab/sms/numbers-page'

export const metadata = { title: 'Phone numbers' }

export default function Page_() {
  return (
    <Page fluid>
      <PageHeader
        icon={Hash}
        title="Phone numbers"
        description="Every number on your account, what it is used for, and whether it can send texts (and why not)."
        breadcrumbs={[{ label: 'Agent Lab', href: '/app/agent-lab' }, { label: 'Phone numbers' }]}
      />
      <NumbersPage />
    </Page>
  )
}
