'use client'

/**
 * Item 9 (Cursor's plan-then-build): the stock plan review (dsh-plan-mode exit_plan_mode -> user-questions 'plan-review') as an
 * editable plan with a Build button. Build = the stock Approve answer; when the customer edited the plan, the edited plan follows
 * as a steer message in the same turn ("build this version"), which the agent reads at its very next step after approval.
 * "Keep planning" = the stock Keep planning answer with the customer's feedback.
 */
import { Hammer, Loader2, MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

/** The steer text for an edited plan, or null when the plan was not changed (pure, tested). */
export function editedPlanMessage(original: string, edited: string): string | null {
  const a = original.replace(/\s+$/gm, '').trim()
  const b = edited.replace(/\s+$/gm, '').trim()
  if (!b || a === b) return null
  return `I edited your plan before approving it. Build this version (it replaces the plan you proposed):\n\n${b}`
}

export function PlanCard({ plan, approveLabel, keepLabel, busy, err, answer, steer }: {
  plan: string
  approveLabel: string
  keepLabel: string
  busy: boolean
  err: string | null
  answer: (label: string, feedback?: string) => Promise<boolean>
  steer: (text: string) => Promise<boolean>
}) {
  const [text, setText] = useState(plan)
  const [feedback, setFeedback] = useState('')
  const [step, setStep] = useState<string | null>(null)
  const edited = editedPlanMessage(plan, text)
  const build = async () => {
    setStep('build')
    if (await answer(approveLabel)) {
      if (edited) await steer(edited)
    }
    setStep(null)
  }
  return (
    <div className="ml-9 rounded-xl border border-primary/40 bg-primary/5 p-3" data-builder="question" data-question-kind="plan">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-primary">
        Plan
        <span className="font-normal normal-case text-muted-foreground">Edit anything below, then Build.</span>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="max-h-[28rem] min-h-48 w-full resize-y rounded-lg border border-border bg-background p-2 font-mono text-xs leading-relaxed"
        data-plan-editor
      />
      {edited ? <p className="pt-1 text-[11px] text-muted-foreground" data-plan-edited>Your edited plan will be built.</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void build()} data-plan-build>
          {busy && step === 'build' ? <Loader2 className="size-3.5 animate-spin" /> : <Hammer className="size-3.5" />} Build
        </Button>
        <input
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Or tell the agent what to change in the plan…"
          className="min-w-48 flex-1 rounded-lg border border-border bg-background px-2 py-1.5 text-xs"
          data-plan-feedback
        />
        <Button type="button" size="sm" variant="outline" disabled={busy || (!feedback.trim() && !edited)} onClick={() => { setStep('keep'); void answer(keepLabel, feedback.trim() || edited || undefined).finally(() => setStep(null)) }} data-plan-keep>
          {busy && step === 'keep' ? <Loader2 className="size-3.5 animate-spin" /> : <MessageSquare className="size-3.5" />} Keep planning
        </Button>
      </div>
      {err ? <p className="mt-2 text-xs text-destructive">{err}</p> : null}
    </div>
  )
}
