'use client'

import { cn } from '@/lib/utils'
import Link from 'next/link'
import { useState } from 'react'
import { ClipboardList, Search } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/app/page-primitives'
import { ct, useCt } from '@/lib/calltrack/client'
import type { FormLead } from '@/lib/calltrack/types'
import { phoneFmt, relTime, whenFull } from '@/lib/calltrack/format'
import { CtFrame } from './ct-frame'
import { ChannelChip, Chip, ErrorLine, Loading, inputCls } from './ct-ui'

export function FormsPage() {
  const [q, setQ] = useState('')
  const { data, error, loading, reload } = useCt<{ items: FormLead[] }>(`forms?limit=200${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`, ['form'])
  const items = data?.items ?? []
  async function mark(f: FormLead, qualified: boolean | null) {
    try {
      await ct(`forms/${f.id}`, { method: 'PATCH', body: { qualified } })
      toast.success(qualified === true ? 'Marked as a lead' : qualified === false ? 'Marked as not a lead' : 'Cleared')
      void reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <CtFrame title="Forms" subtitle="Form submissions on your website, with the same source and campaign as a call.">
      <div className="flex flex-col gap-4">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or message" aria-label="Search forms" className={cn(inputCls, 'pl-9')} />
        </div>
        <ErrorLine error={error} />
        {loading && !data ? (
          <Loading rows={5} />
        ) : items.length === 0 ? (
          <div className="rounded-card border border-border bg-card">
            <EmptyState
              icon={ClipboardList}
              title="No form leads yet"
              description="Once the website snippet is installed, every contact form submission is saved here with where the visitor came from."
              action={<Link href="/app/agent-lab/call-tracking/install" className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-primary px-4 text-sm font-medium text-primary-foreground">Install the snippet</Link>}
            />
          </div>
        ) : (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-card border border-border bg-card">
            {items.map((f) => (
              <li key={f.id} className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-start md:gap-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{f.name || f.email || phoneFmt(f.phone)}</p>
                    {f.first_time && <Chip tone="primary">First contact</Chip>}
                    {f.qualified === true && <Chip tone="success">Lead</Chip>}
                    {f.qualified === false && <Chip>Not a lead</Chip>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{[f.email, f.phone ? phoneFmt(f.phone) : null].filter(Boolean).join(' · ')}</p>
                  {f.message && <p className="mt-2 max-w-2xl text-sm leading-relaxed">{f.message}</p>}
                </div>
                <div className="flex shrink-0 flex-col gap-1 md:w-60">
                  <ChannelChip channel={f.channel} label={f.source_label} />
                  <p className="truncate text-xs text-muted-foreground">{[f.campaign, f.keyword].filter(Boolean).join(' · ') || f.page}</p>
                  <p className="text-xs text-muted-foreground" title={whenFull(f.created_at)}>{f.form_name ? `${f.form_name} · ` : ''}{relTime(f.created_at)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 md:w-44 md:justify-end">
                  <button type="button" onClick={() => void mark(f, f.qualified === true ? null : true)} className="h-9 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted max-md:min-h-11">{f.qualified === true ? 'Undo lead' : 'Lead'}</button>
                  <button type="button" onClick={() => void mark(f, f.qualified === false ? null : false)} className="h-9 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted max-md:min-h-11">{f.qualified === false ? 'Undo' : 'Not a lead'}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </CtFrame>
  )
}
