'use client'
import { HarborPulseDot } from './harbor-ui'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/**
 * Item 9 (Cursor's plan-then-build), LC11 (Dec 5 2026, Tony): the stock plan review (dsh-plan-mode exit_plan_mode ->
 * user-questions 'plan-review') as an editable plan with a Build button, with plan REVISIONS enforced by the harness:
 * - Build on the unchanged plan = the stock Approve answer for THIS revision (the harness then leaves plan mode).
 * - Build on an edited plan = the stock Keep planning answer carrying the edited plan: the proposed revision is rejected (it is
 *   never built), and the agent must present the edited plan as the next revision. That next review is approved automatically
 *   only when its plan is exactly the plan the customer submitted; anything else is shown for review again.
 * - While plan mode is on, the platform's plan guard (dsh-agentlab/policy) blocks every change under out/ until an approval,
 *   so nothing can be built from a revision the customer did not approve. No steer message: the old Build + steer could race.
 * LC13 (Tony's plumbing test): "include star ratings" typed in the change box + Enter did nothing, and Build then approved the
 * UNCHANGED plan (the typed change was silently dropped). Now Enter (or "Revise plan") sends the change, the agent comes back with
 * the next revision on a new card ("Revision 2"), and Build is held while a typed change is unsent. Build approves exactly the
 * revision on screen; that plan is kept for the progress dock while it is built.
 */
import { Hammer, MessageSquare } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

/** A plan as compared for an exact match (trailing spaces and surrounding blank lines ignored). Pure, tested. */
export function normalizePlan(plan: string): string {
  return plan.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim()
}

/** The edited plan, or null when the plan was not changed (pure, tested). */
export function editedPlan(original: string, edited: string): string | null {
  const a = normalizePlan(original)
  const b = normalizePlan(edited)
  if (!b || a === b) return null
  return b
}

/** The Keep planning feedback that turns the customer's edit into the next plan revision (pure, tested). */
export function revisionFeedback(plan: string, revision: number): string {
  return `The customer edited the plan. Their edited plan is revision ${revision} and is the only plan they want built. Present exactly this plan again with exit_plan_mode, word for word and unchanged; it will be approved as is. Do not build anything before that approval.\n\n${normalizePlan(plan)}`
}

const key = (chat: string) => `builder-plan-${chat}`
type Stored = { revision: number; submitted: string | null }
export function readPlanState(chat: string): Stored {
  try {
    const j = JSON.parse(sessionStorage.getItem(key(chat)) ?? 'null')
    if (j && typeof j.revision === 'number') return { revision: j.revision, submitted: typeof j.submitted === 'string' ? j.submitted : null }
  } catch {
    /* optional */
  }
  return { revision: 0, submitted: null }
}
/** The plan the customer approved with Build (shown in the progress dock while it is built). */
export type ApprovedPlan = { revision: number; plan: string; at: number }
const approvedKey = (chat: string) => `builder-plan-approved-${chat}`
export function readApprovedPlan(chat: string): ApprovedPlan | null {
  try {
    const j = JSON.parse(sessionStorage.getItem(approvedKey(chat)) ?? 'null')
    if (j && typeof j.plan === 'string' && typeof j.revision === 'number') return j as ApprovedPlan
  } catch {
    /* optional */
  }
  return null
}
export function writeApprovedPlan(chat: string, p: ApprovedPlan) {
  try {
    sessionStorage.setItem(approvedKey(chat), JSON.stringify(p))
    window.dispatchEvent(new CustomEvent('builder-plan-approved', { detail: { chat } }))
  } catch {
    /* optional */
  }
}
/** What Build does with the card as it is (pure, tested): hold while a typed change is unsent, revise when the plan text was edited. */
export function buildAction(plan: string, text: string, feedback: string): 'hold' | 'revise' | 'approve' {
  if (feedback.trim()) return 'hold'
  return editedPlan(plan, text) ? 'revise' : 'approve'
}

function writePlanState(chat: string, st: Stored) {
  try {
    sessionStorage.setItem(key(chat), JSON.stringify(st))
  } catch {
    /* optional */
  }
}

export function PlanCard({ chat, reviewKey, plan, approveLabel, keepLabel, busy, err, answer }: {
  chat: string
  reviewKey: string
  plan: string
  approveLabel: string
  keepLabel: string
  busy: boolean
  err: string | null
  answer: (label: string, feedback?: string) => Promise<boolean>
}) {
  const [text, setText] = useState(plan)
  const [feedback, setFeedback] = useState('')
  const [step, setStep] = useState<string | null>(null)
  const [revision, setRevision] = useState(1)
  const auto = useRef(false)
  const answerRef = useRef(answer)
  useEffect(() => {
    answerRef.current = answer
  }, [answer])
  // one revision number per review shown; the review the customer's own edit asked for is approved without a click
  useEffect(() => {
    const st = readPlanState(chat)
    const seen = sessionStorage.getItem(`${key(chat)}-seen-${reviewKey}`)
    const rev = seen ? Number(seen) : st.revision + 1
    if (!seen) {
      try { sessionStorage.setItem(`${key(chat)}-seen-${reviewKey}`, String(rev)) } catch { /* optional */ }
      writePlanState(chat, { ...st, revision: rev })
    }
    setRevision(rev)
    if (!auto.current && st.submitted && normalizePlan(plan) === st.submitted) {
      auto.current = true
      writePlanState(chat, { revision: rev, submitted: null })
      setStep('build')
      void answerRef.current(approveLabel).then((ok) => { if (ok) writeApprovedPlan(chat, { revision: rev, plan: normalizePlan(plan), at: Date.now() }) }).finally(() => setStep(null))
    }
  }, [chat, reviewKey, plan, approveLabel])
  const edited = editedPlan(plan, text)
  const action = buildAction(plan, text, feedback)
  const build = async () => {
    if (action === 'hold') return
    setStep('build')
    if (action === 'revise' && edited) {
      // the proposed revision is rejected; the edited plan comes back as the next revision and is approved when it matches exactly
      writePlanState(chat, { revision, submitted: edited })
      await answer(keepLabel, revisionFeedback(edited, revision + 1))
    } else {
      writePlanState(chat, { revision, submitted: null })
      if (await answer(approveLabel)) writeApprovedPlan(chat, { revision, plan: normalizePlan(plan), at: Date.now() })
    }
    setStep(null)
  }
  const revise = () => {
    const f = feedback.trim()
    if (!f || busy || step !== null) return
    setStep('keep')
    writePlanState(chat, { revision, submitted: null })
    void answer(keepLabel, `The customer asked for this change to plan revision ${revision}: ${f}\n\nUpdate the plan and present it again with exit_plan_mode as revision ${revision + 1}. Do not build anything before it is approved.`).then((ok) => { if (ok) setFeedback('') }).finally(() => setStep(null))
  }
  return (
    <div className="ml-9 rounded-xl border border-primary/40 bg-primary/5 p-3" data-builder="question" data-question-kind="plan" data-plan-revision={revision}>
      <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-primary">
        Plan
        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-normal normal-case" data-plan-revision-label>Revision {revision}</span>
        <span className="font-normal normal-case text-muted-foreground">Edit anything below, then Build.</span>
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="max-h-[28rem] min-h-48 w-full resize-y rounded-lg border border-border bg-background p-2 font-mono text-xs leading-relaxed"
        data-plan-editor
      />
      {edited ? <p className="pt-1 text-[11px] text-muted-foreground" data-plan-edited>Your edited plan becomes revision {revision + 1}; only that version will be built.</p> : null}
      <div className="mt-2 flex flex-col gap-2">
        <Input
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              revise()
            }
          }}
          placeholder="Describe what to change in the plan…"
          className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/40"
          data-plan-feedback
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy || step !== null || action === 'hold'} title={action === 'hold' ? 'Send your change first (Enter or Revise plan); you get the new revision to build' : undefined} onClick={() => void build()} data-plan-build>
            {step === 'build' ? <HarborPulseDot /> : <Hammer className="size-3.5" />} Build
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || step !== null || !feedback.trim()} onClick={revise} data-plan-keep>
            {step === 'keep' ? <HarborPulseDot /> : <MessageSquare className="size-3.5" />} Revise plan
          </Button>
        </div>
      </div>
      {action === 'hold' ? <p className="pt-1 text-[11px] text-muted-foreground" data-plan-hold>Press Enter or Revise plan to send your change; the agent comes back with revision {revision + 1} to build.</p> : null}
      {step === 'keep' ? <p className="pt-1 text-[11px] text-muted-foreground" data-plan-revising>Sent. The agent is writing revision {revision + 1}…</p> : null}
      {err ? <p className="mt-2 text-xs text-destructive">{err}</p> : null}
    </div>
  )
}
