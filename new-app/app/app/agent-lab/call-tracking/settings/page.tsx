import { Suspense } from 'react'
import { SettingsPage } from '@/components/agent-lab/call-tracking/settings-page'

export const metadata = { title: 'Settings · Call tracking' }
export const dynamic = 'force-dynamic'

export default function Page() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  )
}
