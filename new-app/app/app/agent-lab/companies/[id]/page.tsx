import { CompanyRecord } from '@/components/agent-lab/crm/companies-page'

export const metadata = { title: 'Company' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <CompanyRecord id={decodeURIComponent(id)} />
}
