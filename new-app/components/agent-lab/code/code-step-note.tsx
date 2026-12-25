'use client'

/**
 * Progress updates in the Code chat, between inline diff bubbles.
 * Built from the conversation the page already has: the agent's own messages that the
 * customer thread otherwise hides, and the plain step labels on recorded actions.
 * These are not the model's private thoughts.
 *
 * While a part is live, later updates replace the same single line.
 * When the agent moves on, that line collapses to a short summary with a chevron.
 * Opening it shows a Thought row; opening Thought shows the recorded updates for that part.
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { inlineEditFromItem } from '@/components/agent-lab/code/code-inline-diff'
import { splitTurns, visibleAgentMessageIds } from '@/lib/agent-lab/progress'

type StepItem = {
  id: string
  type: string
  role?: string
  tool?: string
  text?: string
  title?: string
  ts?: string
  step?: unknown
  systemNote?: boolean
}

export type StatusLine = {
  text: string
  updates: string[]
  live: boolean
  summary: string
}

const PATHISH = /(\/|\\|\b(?:bash|python3?|npm|git|sed|builder-cli|asset-pool)\b|https?:\/\/)/i

function stepLabel(item: StepItem): string {
  const step = item.step && typeof item.step === 'object' ? (item.step as { label?: string; quiet?: boolean }) : null
  if (step?.quiet) return ''
  const label = (step?.label || '').trim()
  if (label && !PATHISH.test(label)) return label
  const title = (item.title || '').trim()
  if (title && title !== item.tool && !PATHISH.test(title)) return title
  return ''
}

function fileName(item: StepItem): string {
  const raw = item.text || ''
  const m = raw.match(/"(?:file_path|path|filePath)"\s*:\s*"([^"]+)"/)
  if (!m) return ''
  return m[1].split('/').filter(Boolean).pop() || ''
}

function cleanAgentText(text: string): string {
  let t = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  t = t.replace(/https?:\/\/\S+/g, '')
  t = t.replace(/\/?workspace\/\S+/g, '')
  t = t.replace(/\bout\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*/g, (m) => m.split('/').pop() || '')
  t = t.replace(/\s+/g, ' ').trim()
  if (t.length > 280) t = t.slice(0, 277).trimEnd() + '…'
  return t
}

export function plainStepUpdate(item: StepItem): string | null {
  if (item.type !== 'action') return null
  const tool = item.tool || ''
  if (/^(write|edit|create|str_replace|apply_patch|multiedit|multi_edit)$/i.test(tool)) return null
  if (tool === 'bash' && /\.replace\(/.test(item.text || '') && /Path\(/.test(item.text || '')) return null
  const label = stepLabel(item)
  if (!label) return null
  if (/^getting ready$/i.test(label)) return null
  const file = fileName(item)
  if (file && /^reading your document$/i.test(label)) return 'Reading ' + file + '.'
  if (/^looking at your image$/i.test(label)) return 'Looking over a screenshot.'
  const sentence = label.charAt(0).toUpperCase() + label.slice(1)
  return /[.!?]$/.test(sentence) ? sentence : sentence + '.'
}

export function plainAgentUpdate(item: StepItem): string | null {
  if (item.type !== 'message' || item.role !== 'agent') return null
  const text = cleanAgentText(item.text || '')
  if (text.length < 12) return null
  return text
}

function workedLabel(start?: string, end?: string, fallback?: string): string {
  const a = start ? Date.parse(start) : NaN
  const b = end ? Date.parse(end) : NaN
  if (Number.isFinite(a) && Number.isFinite(b) && b >= a) {
    const s = Math.max(1, Math.round((b - a) / 1000))
    if (s < 60) return 'Worked for ' + s + 's'
    const m = Math.floor(s / 60)
    return 'Worked for ' + m + 'm ' + String(s % 60).padStart(2, '0') + 's'
  }
  return fallback || 'Worked on this part'
}

export function statusLineByItem(items: readonly StepItem[], running: boolean): Map<string, StatusLine> {
  const out = new Map<string, StatusLine>()
  const turns = splitTurns(items as never) as StepItem[][]
  turns.forEach((turn, t) => {
    const turnLive = running && t === turns.length - 1
    const keep = visibleAgentMessageIds(turn as never, turnLive)
    let ids: string[] = []
    let texts: string[] = []
    let start: string | undefined
    let end: string | undefined
    const flush = (closed: boolean) => {
      if (!ids.length || !texts.length) {
        ids = []
        texts = []
        start = undefined
        end = undefined
        return
      }
      const live = turnLive && !closed
      out.set(ids[ids.length - 1], {
        text: texts[texts.length - 1],
        updates: texts.slice(),
        live,
        summary: workedLabel(start, end, texts[texts.length - 1]),
      })
      ids = []
      texts = []
      start = undefined
      end = undefined
    }
    for (const item of turn) {
      if (item.type === 'message') {
        if (item.role === 'user' || item.systemNote || (item.role === 'agent' && keep.has(item.id))) {
          flush(true)
          continue
        }
        const note = plainAgentUpdate(item)
        if (note) {
          ids.push(item.id)
          if (!start) start = item.ts
          end = item.ts || end
          if (texts[texts.length - 1] !== note) texts.push(note)
        }
        continue
      }
      if (item.type === 'action') {
        if (inlineEditFromItem(item)) {
          flush(true)
          continue
        }
        const note = plainStepUpdate(item)
        if (note) {
          ids.push(item.id)
          if (!start) start = item.ts
          end = item.ts || end
          if (texts[texts.length - 1] !== note) texts.push(note)
        }
      }
    }
    flush(false)
  })
  return out
}

function LiveLine({ text, updates }: { text: string; updates: number }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.scrollLeft = el.scrollWidth
  }, [text])
  return (
    <p
      ref={ref}
      className="overflow-x-hidden whitespace-nowrap px-1 text-[13px] leading-6 text-slate-600 sm:pl-9 dark:text-slate-300"
      data-testid="code-step-note"
      data-live="true"
      data-updates={updates}
      title={text}
    >
      {text}
    </p>
  )
}

export function StepNote({ line }: { line: StatusLine }) {
  const [open, setOpen] = useState(false)
  const [thoughtOpen, setThoughtOpen] = useState(false)
  if (line.live) return <LiveLine text={line.text} updates={line.updates.length} />
  return (
    <div className="px-1 sm:pl-9" data-testid="code-step-note" data-live="false" data-updates={line.updates.length}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="h-7 gap-1 px-1.5 text-[12px] font-medium text-slate-500 hover:bg-blue-50 hover:text-slate-700"
              data-testid="code-step-summary"
            />
          }
        >
          <span>{line.summary}</span>
          <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Collapsible open={thoughtOpen} onOpenChange={setThoughtOpen}>
            <CollapsibleTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-0.5 h-7 gap-1 px-1.5 text-[12px] font-medium text-slate-600 hover:bg-blue-50"
                  data-testid="code-step-thought"
                />
              }
            >
              <span>Thought</span>
              <ChevronRight className={cn('size-3.5 transition-transform', thoughtOpen && 'rotate-90')} />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-1 space-y-1 rounded-lg border border-[#e5edf5] bg-[#f6f9fc] px-3 py-2 text-[12px] leading-relaxed text-slate-600 dark:border-border dark:bg-muted/30 dark:text-slate-300" data-testid="code-step-thought-body">
                {line.updates.map((u, i) => (
                  <p key={i}>{u}</p>
                ))}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
