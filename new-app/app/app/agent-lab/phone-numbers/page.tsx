import { Page } from '@/components/app/page-primitives'
import { NumbersPage } from '@/components/agent-lab/sms/numbers-page'

export const metadata = { title: 'Phone numbers' }

export default function Page_() {
  return (
    <Page fluid>
      <NumbersPage />
    </Page>
  )
}
