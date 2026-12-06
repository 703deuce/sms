'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { LifeBuoy, Loader2, Send, Sparkles } from 'lucide-react'
import { AgentMarkdown } from '@/components/agent-lab/agent-lab-markdown'
import { IconTile } from '@/components/app/page-primitives'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { formatPhone, fullTime } from './api'
import {
  isWorking, prefillQuestion, supportApi, useSupportEvents,
  type SupportSettings, type SupportThread,
} from './support-api'

export type AskSubject = { kind: string; ref?: string | null; label?: string }

export function AskTelnyxSheet({
  open, onOpenChange, subject,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subject: AskSubject | null
}) {
  const [thread, setThread] = useState<SupportThread | null>(null)
  const [settings, setSettings] = useState<SupportSettings | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [ticketSummary, setTicketSummary] = useState('')
  const threadIdRef = useRef<string | null>(null)

  const kind = subject?.kind ?? 'general'
  const ref = subject?.ref ?? null
  const heading = subject?.label ?? (kind === 'number' && ref ? formatPhone(ref) : ref) ?? 'Telnyx support'

  useEffect(() => {
    if (!open || !subject) return
    setErr(null)
    setThread(null); threadIdRef.current = null
    setDraft(prefillQuestion(kind, ref))
    setTicketSummary('')
    supportApi<SupportSettings>('settings').then(setSettings).catch(() => setSettings(null))
    const q = new URLSearchParams()
    q.set('subject_kind', kind)
    if (ref) q.set('subject_ref', ref)
    q.set('limit', '1')
    supportApi<{ items: SupportThread[] }>(`threads?${q}`)
      .then(async (r) => {
        const id = r.items[0]?.id
        if (!id) return
        const full = await supportApi<SupportThread>(`threads/${id}`)
        setThread(full); threadIdRef.current = full.id
        setDraft('')
      })
      .catch(() => {})
  }, [open, kind, ref, subject])

  useSupportEvents((e) => {
    const id = e.data?.thread_id || e.data?.data?.thread_id || threadIdRef.current
    if (!id || (threadIdRef.current && id !== threadIdRef.current)) return
    supportApi<SupportThread>(`threads/${id}`).then((full) => { setThread(full); threadIdRef.current = full.id }).catch(() => {})
  })

  const latest = thread?.asks?.length ? thread.asks[thread.asks.length - 1] : null
  const working = isWorking(latest?.state)

  async function send(text: string, asFollowup: boolean) {
    const question = text.trim()
    if (!question || busy) return
    setBusy(true)
    setErr(null)
    try {
      const r = asFollowup && thread
        ? await supportApi<{ thread_id: string }>('threads/' + thread.id + '/ask', { body: { question } })
        : await supportApi<{ thread_id: string }>('ask', { body: { question, subject_kind: kind, subject_ref: ref } })
      const full = await supportApi<SupportThread>(`threads/${r.thread_id}`)
      setThread(full); threadIdRef.current = full.id
      setDraft('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send')
    } finally {
      setBusy(false)
    }
  }

  async function openTicket() {
    if (!thread) return
    setBusy(true)
    setErr(null)
    try {
      await supportApi(`threads/${thread.id}/ticket`, { body: { summary: ticketSummary.trim() || latest?.question || heading, approved_by: 'owner' } })
      const full = await supportApi<SupportThread>(`threads/${thread.id}`)
      setThread(full)
      setTicketOpen(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not open a ticket')
    } finally {
      setBusy(false)
    }
  }

  const asks = thread?.asks ?? []
  const hint = useMemo(() => {
    if (working) return 'Investigating… usually under a minute'
    return 'Answers are advice only. Nothing here changes your numbers or registrations.'
  }, [working])

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-lg" data-testid="ask-telnyx-sheet">
          <SheetHeader className="border-b border-border px-5 py-4">
            <div className="flex items-start gap-3 pr-8">
              <IconTile icon={LifeBuoy} tone="primary" size="sm" />
              <div className="min-w-0">
                <SheetTitle className="text-[15px] font-semibold">Ask Telnyx</SheetTitle>
                <SheetDescription className="text-[12.5px]">{heading}</SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>}

              {asks.length === 0 && !working && (
                <div className="rounded-md border border-border surface-raised px-3 py-3">
                  <p className="text-[13px] text-muted-foreground">Ask a question about this {kind === 'general' ? 'account' : kind}. Telnyx investigates and writes back here. You can follow up in the same thread.</p>
                </div>
              )}

              {asks.map((a) => (
                <div key={a.id} className="space-y-2">
                  <div className="flex justify-end">
                    <div className="max-w-[90%] rounded-md bg-accent px-3 py-2 text-[13.5px] leading-relaxed text-accent-foreground">
                      {a.question}
                      <div className="mt-1 text-[11px] text-muted-foreground">{fullTime(a.asked_at)}</div>
                    </div>
                  </div>
                  {a.answer && (
                    <div className="max-w-[95%] rounded-md border border-border bg-card px-3 py-2 text-[13.5px] leading-relaxed">
                      <div className="mb-1 flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
                        <Sparkles className="size-3.5" />Telnyx
                        {a.answered_at && <span>· {fullTime(a.answered_at)}</span>}
                      </div>
                      <AgentMarkdown text={a.answer} className="text-[13.5px] text-foreground" />
                    </div>
                  )}
                  {isWorking(a.state) && !a.answer && <Investigating />}
                  {['failed', 'rejected', 'canceled', 'timeout'].includes(a.state) && !a.answer && (
                    <p className="text-[13px] text-destructive">
                      {a.state === 'timeout' ? 'This is taking longer than usual. The service will keep the task and can resume.' : `The ask ${a.state}.`}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-border px-5 py-3">
              <p className="mb-2 text-[12px] text-muted-foreground">{hint}</p>
              <div className="flex items-end gap-2">
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={thread ? 'Ask a follow-up…' : 'Ask Telnyx…'}
                  rows={3}
                  className="min-h-[4.5rem] flex-1 resize-none text-[13.5px]"
                  data-testid="ask-telnyx-draft"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      send(draft, Boolean(thread))
                    }
                  }}
                />
                <Button
                  size="sm"
                  disabled={busy || working || !draft.trim()}
                  onClick={() => send(draft, Boolean(thread))}
                  data-testid="ask-telnyx-send"
                >
                  {busy || working ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                  {thread ? 'Follow up' : 'Ask'}
                </Button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!thread || !settings?.allow_tickets || busy}
                  onClick={() => { setTicketSummary(latest?.question ?? ''); setTicketOpen(true) }}
                  title={settings?.allow_tickets ? 'Open a Telnyx support ticket in this conversation' : 'Tickets stay off until the owner allows them'}
                >
                  Open support ticket
                </Button>
                <span className="text-[11px] text-muted-foreground">⌘↵ to send</span>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={ticketOpen} onOpenChange={setTicketOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Open a Telnyx support ticket?</AlertDialogTitle>
            <AlertDialogDescription>
              This files a ticket with Telnyx, as us, in this same conversation. It does not change numbers or registrations. Only do this when you want Telnyx support involved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={ticketSummary} onChange={(e) => setTicketSummary(e.target.value)} rows={3} className="text-[13.5px]" placeholder="What should the ticket say?" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!ticketSummary.trim() || busy} onClick={(e) => { e.preventDefault(); openTicket() }}>
              Open ticket
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Investigating() {
  return (
    <div className="max-w-[95%] space-y-2 rounded-md border border-border bg-card px-3 py-3" aria-live="polite">
      <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />Investigating… usually under a minute
      </p>
      <div className="h-2.5 w-full rounded-sm skeleton-shimmer" />
      <div className="h-2.5 w-5/6 rounded-sm skeleton-shimmer" />
      <div className={cn('h-2.5 w-2/3 rounded-sm skeleton-shimmer')} />
    </div>
  )
}
