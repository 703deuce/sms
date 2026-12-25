'use client'

import { useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type QuestionOption = { label: string; description?: string }
export type QuestionItem = { id: string; question: string; header?: string; options?: QuestionOption[]; multiSelect?: boolean; detail?: string; intent?: { kind: string; approve?: string; reject?: string } }
export type QuestionPending = { chat?: string; key: string; questions: QuestionItem[]; createdAt: string }

/**
 * The inline question card for an Agent chat (Dec 16 2026, P1-3): the same card the Builder page shows for the harness's
 * ask_user_question (and a plan review), pushed on the chat's live stream as a `questions` frame. The answer goes to the
 * harness through this chat's own connection (POST /api/agent-lab/builder/questions), so the agent resumes at once.
 * Approval cards keep their own Approve / Reject card.
 */
export function AgentQuestionCard({ chat, pending, className }: { chat: string; pending: QuestionPending; className?: string }) {
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const plan = pending.questions.find((q) => q.intent?.kind === 'plan-review')
  const send = async (override?: Record<string, string[]>) => {
    setBusy(true)
    setErr(null)
    const chosen = override ?? picks
    const answers = pending.questions.map((q) => ({ id: q.id, selected: chosen[q.id] ?? [], ...(custom[q.id]?.trim() ? { custom: custom[q.id].trim() } : {}) }))
    const r = await fetch('/api/agent-lab/builder/questions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat, key: pending.key, answer: { answers } }),
    }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) {
      const d = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {}
      setErr(d.error || 'Could not send the answer. Try again.')
      return false
    }
    // The card leaves when the live stream's next `questions` frame no longer lists it.
    return true
  }
  const toggle = (q: QuestionItem, label: string) =>
    setPicks((m) => {
      const cur = m[q.id] ?? []
      return { ...m, [q.id]: q.multiSelect ? (cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]) : [label] }
    })
  const ready = pending.questions.every((q) => (picks[q.id]?.length ?? 0) > 0 || custom[q.id]?.trim())
  return (
    <div className={cn('max-w-full rounded-xl border border-primary/40 bg-primary/5 p-3 md:ml-9 md:max-w-[92%]', className)} data-builder="question" data-testid="question-card" data-question-kind={plan ? 'plan' : 'question'}>
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-primary">{plan ? 'Plan to approve' : 'Quick question'}</div>
      <div className="flex flex-col gap-3">
        {pending.questions.map((q) => (
          <div key={q.id} className="flex flex-col gap-1.5">
            {q.header && !plan ? <div className="text-[11px] text-muted-foreground">{q.header}</div> : null}
            <div className="text-sm font-medium">{q.question}</div>
            {q.detail ? <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-2 text-xs leading-relaxed">{q.detail}</div> : null}
            {q.options?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((o) => {
                  const on = (picks[q.id] ?? []).includes(o.label)
                  return (
                    <Button
                      variant="outline"
                      key={o.label}
                      type="button"
                      disabled={busy}
                      title={o.description}
                      onClick={() => (plan || (!q.multiSelect && pending.questions.length === 1 && !custom[q.id]?.trim()) ? void send({ [q.id]: [o.label] }) : toggle(q, o.label))}
                      className={cn('h-auto rounded-full border px-3 py-1 text-left text-xs font-normal whitespace-normal shadow-none', on ? 'border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : 'border-border bg-background hover:bg-muted')}
                      data-option={o.label}
                      aria-pressed={on}
                    >
                      {o.label}
                      {o.description ? <span className="block text-[11px] opacity-70">{o.description}</span> : null}
                    </Button>
                  )
                })}
              </div>
            ) : null}
            <Input
              value={custom[q.id] ?? ''}
              onChange={(e) => setCustom((m) => ({ ...m, [q.id]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy && ready) void send()
              }}
              placeholder={plan ? 'Or say what to change…' : q.options?.length ? 'Or type your own answer…' : 'Type your answer…'}
              className="h-auto rounded-lg border border-border bg-background px-2 py-1.5 text-sm shadow-none md:text-sm dark:bg-background"
              data-question-input={q.id}
            />
          </div>
        ))}
      </div>
      {err ? <p className="mt-2 text-xs text-destructive">{err}</p> : null}
      <div className="mt-2 flex justify-end">
        <Button type="button" size="sm" disabled={busy || !ready} onClick={() => void send()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send answer
        </Button>
      </div>
    </div>
  )
}
