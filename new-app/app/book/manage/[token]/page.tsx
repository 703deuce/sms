import { ManageBookingPage } from '@/components/agent-lab/calendar/public-book'

export const metadata = { title: 'Manage booking' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <ManageBookingPage token={token} />
}
