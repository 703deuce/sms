import { Page, PageHeader } from '@/components/app/page-primitives'
import { HelpCenter } from '@/components/help/help-center'

export const metadata = { title: 'Help' }

export default function HelpPage() {
  return (
    <Page>
      <PageHeader
        title="Help"
        description="How to work with your agent and every page in the menu."
      />
      <HelpCenter />
    </Page>
  )
}
