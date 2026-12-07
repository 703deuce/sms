import { DealRecord } from '@/components/agent-lab/crm/deal-record'

export const metadata = { title: 'Deal' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <DealRecord id={decodeURIComponent(id)} />
}
