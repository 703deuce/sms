import { Editor } from '@/components/agent-lab/billing/editor'
export const metadata = { title: 'Invoice' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <Editor kind="invoice" id={id} />
}
