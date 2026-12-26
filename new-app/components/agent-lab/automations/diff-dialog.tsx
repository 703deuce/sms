'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Loader2, Rocket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { auto } from './api'
import { Input } from '@/components/ui/input'

type Diff = {
  added: { id: string; label: string }[]
  removed: { id: string; label: string }[]
  changed: { id: string; label: string; before: string; fields: string[] }[]
  trigger_changed: boolean
  trigger_before: string
  trigger_after: string
  exit_changed: boolean
  settings: string[]
  empty: boolean
}

const SETTING: Record<string, string> = { reentry: 'Re-entry rule', reentry_days: 'Re-entry days', freq_hours: 'Frequency cap', from_number: 'Sending number', quiet: 'Quiet hours' }

export function PublishDialog({ open, onOpenChange, id, version, onPublish }: { open: boolean; onOpenChange: (o: boolean) => void; id: string; version: number; onPublish: (note: string) => Promise<void> }) {
  const [d, setD] = useState<{ diff: Diff; never_published?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!open) return
    setD(null)
    setErr(null)
    auto<{ diff: Diff; never_published?: boolean }>(`automations/${id}/diff`).then(setD).catch((e) => setErr(e.message))
  }, [open, id])
  const publish = async () => {
    setBusy(true)
    setErr(null)
    try {
      await onPublish(note)
      onOpenChange(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not publish')
    } finally {
      setBusy(false)
    }
  }
  const diff = d?.diff
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-lg">
        <div className="border-b border-border px-5 py-4">
          <DialogTitle>{d?.never_published ? 'Publish this automation' : `Review changes since version ${version}`}</DialogTitle>
          <DialogDescription className="mt-1">Publishing makes these changes live. People already in it finish on the version they started with.</DialogDescription>
        </div>
        <div className="flex max-h-[50vh] flex-col gap-4 overflow-y-auto px-5 py-4 text-sm">
          {!diff && !err && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Comparing…</div>}
          {diff?.empty && <p className="text-muted-foreground">Nothing has changed since the published version.</p>}
          {diff?.trigger_changed && <Group title="Starts when"><p className="flex flex-wrap items-center gap-2 text-muted-foreground">{diff.trigger_before}<ArrowRight className="size-3.5" /><span className="font-medium text-foreground">{diff.trigger_after}</span></p></Group>}
          {!!diff?.added.length && <Group title="Added" tone="success">{diff.added.map((x) => <p key={x.id}>{x.label}</p>)}</Group>}
          {!!diff?.changed.length && <Group title="Changed">{diff.changed.map((x) => <div key={x.id}><p className="font-medium">{x.label}</p><p className="text-meta text-muted-foreground">Was: {x.before} · {x.fields.join(', ')}</p></div>)}</Group>}
          {!!diff?.removed.length && <Group title="Removed" tone="danger">{diff.removed.map((x) => <p key={x.id} className="text-muted-foreground line-through">{x.label}</p>)}</Group>}
          {diff?.exit_changed && <Group title="Stop rules changed"><p className="text-muted-foreground">Who stops this automation was updated.</p></Group>}
          {!!diff?.settings.length && <Group title="Settings">{diff.settings.map((s) => <p key={s}>{SETTING[s] ?? s}</p>)}</Group>}
          {err && <p className="text-destructive">{err}</p>}
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (optional)" className="h-9 rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none focus:border-primary max-md:h-11 max-md:text-base" />
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="ghost" onClick={() => onOpenChange(false)} className="max-md:h-11">Cancel</Button>
          <Button onClick={() => void publish()} disabled={busy || !!diff?.empty} className="max-md:h-11">{busy ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />}Publish</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Group({ title, tone, children }: { title: string; tone?: 'success' | 'danger'; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className={tone === 'success' ? 'text-xs font-semibold text-success' : tone === 'danger' ? 'text-xs font-semibold text-destructive' : 'text-xs font-semibold text-muted-foreground'}>{title}</p>
      {children}
    </div>
  )
}
