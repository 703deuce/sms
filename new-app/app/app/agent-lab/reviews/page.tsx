import { Star } from 'lucide-react'
import { PlannedPage } from '@/components/agent-lab/ops/planned-page'

export const metadata = { title: 'Reviews' }

export default function Page() {
  return (
    <PlannedPage
      icon={Star}
      title="Reviews"
      description="Ask customers for reviews after a job and keep track of the replies and ratings that come in."
    />
  )
}
