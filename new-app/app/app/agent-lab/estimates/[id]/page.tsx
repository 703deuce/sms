import { Editor } from '@/components/agent-lab/billing/editor'
export const metadata = { title: 'Estimate' }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <Editor kind="estimate" id={id} />
}
