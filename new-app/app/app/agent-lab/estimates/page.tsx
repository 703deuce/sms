import { ListPage } from '@/components/agent-lab/billing/list-page'

export const metadata = { title: 'Estimates' }

export default function Page() {
  return <ListPage kind="estimate" />
}
