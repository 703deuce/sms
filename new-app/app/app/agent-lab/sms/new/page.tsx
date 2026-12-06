import { Suspense } from 'react'
import { CampaignCompose } from '@/components/agent-lab/sms/campaign-compose'

export const metadata = { title: 'New campaign' }

export default function NewCampaignPage() {
  return (
    <Suspense>
      <CampaignCompose />
    </Suspense>
  )
}
