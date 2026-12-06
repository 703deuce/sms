import { Contact } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Contacts' }

export default function Page() {
  return (
    <PlannedPage
      icon={Contact}
      title="Contacts"
      description="Your customer list (CRM): every person, their history, notes and conversations in one record."
    />
  )
}
