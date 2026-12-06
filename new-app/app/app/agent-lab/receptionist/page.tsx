import { Page } from '@/components/app/page-primitives'
import { ReceptionistPage } from '@/components/agent-lab/receptionist/receptionist-page'

export const metadata = { title: 'AI Receptionist' }

export default function Page_() {
  return (
    <Page fluid>
      <ReceptionistPage />
    </Page>
  )
}
