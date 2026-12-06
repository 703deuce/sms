import { TemplateDetail } from '@/components/agent-lab/automations/template-detail'

export const metadata = { title: 'Automation template' }
export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <TemplateDetail slug={slug} />
}
