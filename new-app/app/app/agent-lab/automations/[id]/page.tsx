import { AutomationDetail } from '@/components/agent-lab/automations/detail'

export const metadata = { title: 'Automation' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <AutomationDetail id={id} />
}
