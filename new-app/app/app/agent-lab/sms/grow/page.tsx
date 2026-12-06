import { Page } from '@/components/app/page-primitives'
import { GrowPage } from '@/components/agent-lab/sms/grow-page'

export const metadata = { title: 'Grow your list' }

export default function GrowRoute() {
  return (
    <Page fluid>
      <GrowPage />
    </Page>
  )
}
