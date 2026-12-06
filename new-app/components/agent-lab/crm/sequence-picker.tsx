'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Repeat, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import type { Sequence } from '@/lib/customers/types'
import { Drawer } from './ui'

/** Start a sequence for a contact (optionally tied to a deal), or ask the AI which
 * sequence fits this lead best. Used from the contact record and the deal drawer. */
export function SequencePicker({ contactId, dealId, contactName, onEnrolled }: { contactId: string; dealId?: string | null; contactName?: string | null; onEnrolled?: () => void }) {
  const [open, setOpen] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [suggestion, setSuggestion] = useState<{ sequence_id: string | null; sequence_name?: string; reason: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const seqs = useCrm<{ items: Sequence[] }>(open ? 'sequences' : null, ['sequence'])
  const items = seqs.data?.items.filter((s) => s.active) ?? []

  const suggest = async () => {
    setSuggesting(true)
    setSuggestion(null)
    try {
      const d = await crm<{ sequence_id: string | null; sequence_name?: string; reason: string }>('sequences/suggest', {
        method: 'POST',
        body: { contact_id: contactId, deal_id: dealId ?? undefined },
      })
      setSuggestion(d)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not suggest a sequence')
    } finally {
      setSuggesting(false)
    }
  }

  const enroll = async (sequenceId: string) => {
    setBusyId(sequenceId)
    try {
      await crm(`sequences/${sequenceId}/enroll`, { method: 'POST', body: { contact_id: contactId, deal_id: dealId ?? undefined } })
      toast.success('Enrolled in the sequence')
      setOpen(false)
      onEnrolled?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not enroll this contact')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Repeat className="size-4" />
        Start sequence
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Start a sequence" description={contactName ? `Follow-up steps for ${contactName}` : 'Follow-up steps for this contact'} width={520}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">Pick a sequence — or ask the AI which one fits this lead.</p>
          <Button variant="outline" size="sm" onClick={() => void suggest()} disabled={suggesting}>
            <Sparkles className="size-3.5" />
            {suggesting ? 'Thinking…' : 'Suggest one'}
          </Button>
        </div>
        {suggestion ? (
          <div className="mt-4 rounded-card border border-border bg-muted/40 p-3.5">
            {suggestion.sequence_id ? (
              <>
                <p className="text-[13.5px] font-medium">Suggested: {suggestion.sequence_name}</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{suggestion.reason}</p>
                <Button size="sm" className="mt-3" onClick={() => void enroll(suggestion.sequence_id as string)} disabled={busyId !== null}>
                  Enroll in {suggestion.sequence_name}
                </Button>
              </>
            ) : (
              <p className="text-[13px] leading-relaxed text-muted-foreground">{suggestion.reason}</p>
            )}
          </div>
        ) : null}
        <ul className="mt-4 divide-y divide-border">
          {items.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-medium">{s.name}</p>
                {s.description ? <p className="mt-0.5 text-[12.5px] text-muted-foreground">{s.description}</p> : null}
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {s.steps.length} step{s.steps.length === 1 ? '' : 's'} · {s.steps.map((st) => st.type).join(' → ')}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void enroll(s.id)} disabled={busyId !== null}>
                {busyId === s.id ? 'Enrolling…' : 'Enroll'}
              </Button>
            </li>
          ))}
        </ul>
        {!seqs.loading && !items.length ? (
          <p className="mt-4 text-[13px] text-muted-foreground">
            No active sequences yet. Create one on the Sequences page first.
          </p>
        ) : null}
      </Drawer>
    </>
  )
}
