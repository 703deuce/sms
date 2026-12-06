'use client'

import { ArrowDownLeft, ArrowUpRight, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react'
import { AgentMarkdown } from '@/components/agent-lab/agent-lab-markdown'
import { HANDOFF_OPEN, handoffLabel, type Handoff, type HandoffMessage, type TeamAgent } from '@/lib/agent-lab/team'
import { AgentAvatar } from './agent-avatar'

/**
 * A teammate's request ("Sales sent a request") or a result coming back ("Marketing replied") inside a chat. These are the agents
 * talking to each other, and the front desk already tells the customer the outcome, so they show as one quiet line that opens on
 * click (no big card repeating the answer). No "hand-off" wording for the customer.
 */
export function HandoffCard({ h, time, agents }: { h: HandoffMessage; time?: string; agents?: TeamAgent[] }) {
  const who = agents?.find((a) => a.name === h.from)
  const result = h.kind === 'result'
  const failed = result && h.state && h.state !== 'done'
  const label = result ? (failed ? `${h.from} couldn't finish` : `${h.from} replied`) : `${h.from} sent a request`
  return (
    <div className="flex justify-center" data-role="handoff" data-handoff={h.id}>
      <details className="group w-full max-w-[min(46rem,92%)] rounded-card border border-border bg-card/60 text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground [&::-webkit-details-marker]:hidden">
          <AgentAvatar avatar={who?.avatar} name={h.from} size="sm" className="size-4 text-[10px]" />
          <span className="font-medium text-foreground">{label}</span>
          {result ? (
            failed ? <CircleAlert className="size-3.5 text-warning" /> : <CheckCircle2 className="size-3.5 text-success" />
          ) : (
            <ArrowDownLeft className="size-3.5 text-primary" />
          )}
          <span className="ml-auto">{time ?? ''}</span>
          <span className="text-[10px] group-open:hidden">Show</span>
          <span className="hidden text-[10px] group-open:inline">Hide</span>
        </summary>
        <div className="border-t border-border px-4 py-3">
          <AgentMarkdown text={h.body || '(empty)'} />
        </div>
      </details>
    </div>
  )
}

/**
 * A message relayed into this chat from another agent ("<teammate> sent a message"), in the same quiet-line style as
 * HandoffCard: the agents talking to each other is context for the customer, not a bubble pretending they typed it.
 */
export function RelayCard({ fromName, body, time, agents }: { fromName: string; body: string; time?: string; agents?: TeamAgent[] }) {
  const who = agents?.find((a) => a.name === fromName)
  return (
    <div className="flex justify-center" data-role="handoff" data-relay={fromName}>
      <details className="group w-full max-w-[min(46rem,92%)] rounded-card border border-border bg-card/60 text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground [&::-webkit-details-marker]:hidden">
          <AgentAvatar avatar={who?.avatar} name={fromName} size="sm" className="size-4 text-[10px]" />
          <span className="font-medium text-foreground">{fromName} sent a message</span>
          <ArrowDownLeft className="size-3.5 text-primary" />
          <span className="ml-auto">{time ?? ''}</span>
          <span className="text-[10px] group-open:hidden">Show</span>
          <span className="hidden text-[10px] group-open:inline">Hide</span>
        </summary>
        <div className="border-t border-border px-4 py-3">
          <AgentMarkdown text={body || '(empty)'} />
        </div>
      </details>
    </div>
  )
}

/** Strip above the messages: hand-offs this chat sent (and is waiting on) or is working on for a teammate. */
export function HandoffStrip({ items, conversationId, agents }: { items: Handoff[]; conversationId: string; agents?: TeamAgent[] }) {
  const open = items.filter((h) => HANDOFF_OPEN.has(h.status))
  if (!open.length) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-muted/30 px-3 py-1.5 text-xs">
      {open.map((h) => {
        const outgoing = h.from_cid === conversationId
        const other = outgoing ? h.to_name : h.from_name
        const avatar = (agents?.find((a) => a.id === (outgoing ? h.to_agent : h.from_agent))?.avatar) ?? (outgoing ? h.to_avatar : h.from_avatar)
        return (
          <span key={h.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5" title={h.task}>
            <AgentAvatar avatar={avatar} name={other} size="sm" className="size-4 text-[10px]" />
            {outgoing ? <ArrowUpRight className="size-3 text-primary" /> : <ArrowDownLeft className="size-3 text-primary" />}
            <span className="font-medium">{outgoing ? `${other}` : `For ${other}`}</span>
            <span className="truncate text-muted-foreground">{outgoing ? handoffLabel(h) : 'working on it'}</span>
            <Loader2 className="size-3 animate-spin text-muted-foreground" />
          </span>
        )
      })}
    </div>
  )
}
