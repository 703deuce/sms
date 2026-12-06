import { notFound } from 'next/navigation'
import { MessageSquareText } from 'lucide-react'
import { smsFetch } from '@/lib/server/sms'
import { JoinForm } from '@/components/agent-lab/sms/join-form'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Join our text list' }

/** Public hosted opt-in page: transovo.ai/join/<slug> — linked from QR codes, websites and receipts. */
export default async function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const r = await smsFetch(`/v1/public/optins/${encodeURIComponent(slug)}`)
  if (!r.ok) notFound()
  const form = await r.json().catch(() => null)
  if (!form) notFound()
  return (
    <main className="flex min-h-dvh items-start justify-center bg-gradient-to-b from-accent/60 to-background px-4 py-10 sm:py-16">
      <div className="w-full max-w-md overflow-hidden rounded-card border border-border bg-card shadow-sm">
        <div className="flex flex-col items-center gap-2 border-b border-border px-6 py-6 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-accent text-primary"><MessageSquareText className="size-5" /></span>
          <p className="text-[12px] font-semibold uppercase tracking-widest text-muted-foreground">{form.business_name}</p>
          <h1 className="text-xl font-semibold leading-snug">{form.headline || `Join ${form.business_name}'s text list`}</h1>
          {form.description && <p className="text-sm text-muted-foreground">{form.description}</p>}
        </div>
        <div className="px-6 py-5"><JoinForm form={form} /></div>
      </div>
    </main>
  )
}
