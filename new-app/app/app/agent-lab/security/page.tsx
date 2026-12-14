import { Page } from '@/components/app/page-primitives'
import { SecurityPage } from '@/components/agent-lab/security/security-page'

export const metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default function Page_() {
  return (
    <Page fluid>
      <SecurityPage />
    </Page>
  )
}
