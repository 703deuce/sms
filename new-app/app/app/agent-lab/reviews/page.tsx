import { Suspense } from 'react'
import { ReviewsApp } from '@/components/agent-lab/reviews/reviews-app'

export const metadata = { title: 'Reviews' }

export default function Page() {
  return (
    <Suspense>
      <ReviewsApp />
    </Suspense>
  )
}
