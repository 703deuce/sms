import { Hash } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Phone numbers' }

export default function Page() {
  return (
    <PlannedPage
      icon={Hash}
      title="Phone numbers"
      description="Get and manage the numbers your business texts and calls from, including registration and compliance."
    />
  )
}
