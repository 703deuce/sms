import { Suspense } from 'react'
import { Page } from '@/components/app/page-primitives'
import { SecurityHomePage } from '@/components/agent-lab/security/security-pages'

export const metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default function SecurityRoutePage() {
  return (
    <Page fluid>
      <Suspense>
        <SecurityHomePage />
      </Suspense>
    </Page>
  )
}