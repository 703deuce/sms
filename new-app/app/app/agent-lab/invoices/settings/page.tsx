import { Suspense } from 'react'
import { SettingsPage } from '@/components/agent-lab/billing/settings-page'
export const metadata = { title: 'Invoice settings' }
export default function Page() {
  return (
    <Suspense fallback={null}>
      <SettingsPage />
    </Suspense>
  )
}
