'use client'

/**
 * Transovo Security building blocks: severity and lifecycle pills, the lifecycle stepper, proof (evidence) cards,
 * code diffs, coverage bars and the project tabs. Pure presentation.
 */
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { BadgeCheck, ChevronDown, CircleDashed, FlaskConical, ShieldAlert } from 'lucide-react'
import type { Tone } from '@/lib/agent-lab/ops'
import { cn } from '@/lib/utils'
import { Pill } from '@/components/agent-lab/ops/ops-ui'
import type { CoverageArea, CoverageOutcome, Evidence, EvidenceRole, Lifecycle, RunState, Severity } from '@/lib/agent-lab/security/types'

export const SEV: Record<Severity, { label: string; tone: Tone; bar: string }> = {
  critical: { label: 'Critical', tone: 'danger', bar: 'bg-destructive' },
  high: { label: 'High', tone: 'danger', bar: 'bg-destructive/70' },
  medium: { label: 'Medium', tone: 'warning', bar: 'bg-warning' },
  low: { label: 'Low', tone: 'info', bar: 'bg-primary/60' },
  info: { label: 'Info', tone: 'muted', bar: 'bg-muted-foreground/40' },
}

export const LIFE: Record<Lifecycle, { label: string; tone: Tone; blurb: string }> = {
  suspected: { label: 'Suspected', tone: 'muted', blurb: 'Looks like a problem. Not proven yet, so it is not counted as real.' },
  confirmed: { label: 'Confirmed', tone: 'danger', blurb: 'Proven with a captured request and response that the server checked.' },
  repaired: { label: 'Repaired', tone: 'warning', blurb: 'A fix is in. Waiting for a fresh attack to prove it holds.' },
  verified: { label: 'Verified', tone: 'success', blurb: 'A fresh attack failed after the fix, and the app\u2019s main flows still work.' },
  regression: { label: 'Regression', tone: 'danger', blurb: 'It was fixed and verified, then came back.' },
  false_positive: { label: 'False alarm', tone: 'muted', blurb: 'Tried for real and disproven. Counterevidence is attached.' },
  dismissed: { label: 'Dismissed', tone: 'muted', blurb: 'Closed on purpose.' },
}

export const RUN: Record<RunState, { label: string; tone: Tone; blurb: string }> = {
  idle: { label: 'Idle', tone: 'muted', blurb: 'Nothing running.' },
  assessing: { label: 'Assessing', tone: 'info', blurb: 'Testing the app now.' },
  repairing: { label: 'Repairing', tone: 'warning', blurb: 'Preparing or applying fixes.' },
  monitoring: { label: 'Monitoring', tone: 'success', blurb: 'Watching for new problems and regressions.' },
}

export const OUTCOME: Record<CoverageOutcome, { label: string; tone: Tone; bar: string; done: boolean }> = {
  reported: { label: 'Problem found', tone: 'danger', bar: 'bg-destructive', done: true },
  no_issue_found: { label: 'No problem', tone: 'success', bar: 'bg-success', done: true },
  ruled_out: { label: 'Ruled out', tone: 'success', bar: 'bg-success/60', done: true },
  not_applicable: { label: 'Not applicable', tone: 'muted', bar: 'bg-muted-foreground/40', done: true },
  needs_follow_up: { label: 'Follow-up', tone: 'warning', bar: 'bg-warning', done: false },
  untested: { label: 'Not checked yet', tone: 'muted', bar: 'bg-transparent', done: false },
}

export const ROLE: Record<EvidenceRole, string> = {
  repro: 'Reproduces the problem',
  supporting: 'Supporting proof',
  counter: 'Counterevidence',
  fix_proof: 'Proof the fix holds',
  regression: 'Proof it came back',
}

const SOURCE: Record<Evidence['source'], string> = {
  proxy_capture: 'Captured by the recording proxy',
  browser_operator: 'Captured in a real browser',
  worker_tool: 'Worker tool output',
  agent_claim: 'Agent note',
}

export function fmtET(iso: string | null | undefined, withDay = true): string {
  if (!iso) return '\u2014'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '\u2014'
  const s = d.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    ...(withDay ? { month: 'short', day: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${s} ET`
}

export function money(n: number) {
  return `$${n.toFixed(2)}`
}

export function minutes(n: number) {
  const h = Math.floor(n / 60)
  const m = Math.round(n % 60)
  return h ? `${h} h ${m} min` : `${m} min`
}

/** Keeps ?demo=1 on links and API calls when the page was opened that way. */
export function useDemoSuffix(): string {
  const params = useSearchParams()
  return params?.get('demo') === '1' ? '?demo=1' : ''
}

export function SeverityPill({ s }: { s: Severity }) {
  return <Pill tone={SEV[s].tone}>{SEV[s].label}</Pill>
}

export function LifecyclePill({ l }: { l: Lifecycle }) {
  return <Pill tone={LIFE[l].tone}>{LIFE[l].label}</Pill>
}

export function RunPill({ r }: { r: RunState }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {(r === 'assessing' || r === 'repairing') && <span className="size-2 animate-pulse rounded-full bg-primary" aria-hidden />}
      <Pill tone={RUN[r].tone}>{RUN[r].label}</Pill>
    </span>
  )
}

export function ProofBadge({ verified, total }: { verified: number; total: number }) {
  if (verified > 0)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
        <BadgeCheck className="size-3.5" /> Proof verified{total > 1 ? ` (${verified})` : ''}
      </span>
    )
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <CircleDashed className="size-3.5" /> Not proven yet
    </span>
  )
}

const STEPS: Lifecycle[] = ['suspected', 'confirmed', 'repaired', 'verified']

/** Suspected -> Confirmed -> Repaired -> Verified, with Regression shown as a red loop back. */
export function LifecycleStepper({ state }: { state: Lifecycle }) {
  if (state === 'false_positive' || state === 'dismissed') {
    return (
      <div className="rounded-lg border border-border bg-surface-raised px-4 py-3 text-sm">
        <span className="font-medium">{LIFE[state].label}.</span> <span className="text-muted-foreground">{LIFE[state].blurb}</span>
      </div>
    )
  }
  const reached = state === 'regression' ? 4 : STEPS.indexOf(state)
  return (
    <div className="flex flex-col gap-2">
      <ol className="grid grid-cols-4 gap-1.5" aria-label="Lifecycle">
        {STEPS.map((s, i) => {
          const done = i <= reached
          const current = state !== 'regression' && i === reached
          return (
            <li key={s} className="flex min-w-0 flex-col gap-1.5">
              <div className={cn('h-1.5 rounded-full', done ? (state === 'regression' ? 'bg-destructive/50' : 'bg-primary') : 'bg-secondary')} />
              <span className={cn('truncate text-[11px] sm:text-xs', current ? 'font-semibold text-foreground' : done ? 'text-foreground/80' : 'text-muted-foreground')}>
                {LIFE[s].label}
              </span>
            </li>
          )
        })}
      </ol>
      {state === 'regression' && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs">
          <ShieldAlert className="size-4 shrink-0 text-destructive" /> Regression: this was verified fixed, then came back.
        </div>
      )}
    </div>
  )
}

function Highlight({ text, quote }: { text: string; quote?: string }) {
  if (!quote || !text.includes(quote)) return <>{text}</>
  const i = text.indexOf(quote)
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-warning/30 px-0.5 text-foreground">{quote}</mark>
      {text.slice(i + quote.length)}
    </>
  )
}

function Block({ label, text, quote }: { label: string; text: string; quote?: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <pre className="max-h-72 overflow-auto rounded-md border border-border bg-surface-raised p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all sm:text-xs">
        <Highlight text={text} quote={quote} />
      </pre>
    </div>
  )
}

export function EvidenceCard({ e, defaultOpen = false }: { e: Evidence; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div id={e.id} className={cn('rounded-lg border bg-card', e.superseded ? 'border-dashed border-border opacity-75' : 'border-border')}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left" aria-expanded={open}>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">{e.title}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{ROLE[e.role]}</span>
            <span>{SOURCE[e.source]}</span>
            <span>{fmtET(e.captured_at)}</span>
            {e.method && e.status != null && (
              <span className="font-mono">
                {e.method} \u2192 {e.status}
              </span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-2 pt-0.5">
            {e.server_verified ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                <BadgeCheck className="size-3.5" /> Server verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <FlaskConical className="size-3.5" /> Not verified by the server, so it cannot confirm anything
              </span>
            )}
            {e.superseded && <Pill tone="muted">Superseded by newer proof</Pill>}
          </span>
        </div>
        <ChevronDown className={cn('mt-1 size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
          {e.url && <div className="font-mono text-[11px] break-all text-muted-foreground sm:text-xs">{e.url}</div>}
          {e.request && <Block label="Request sent" text={e.request} quote={e.quote} />}
          {e.response && <Block label="Response received" text={e.response} quote={e.quote} />}
          {e.output && <Block label="Output" text={e.output} quote={e.quote} />}
          {e.quote && (
            <p className="text-xs text-muted-foreground">
              The highlighted part is the exact text this claim relies on. The server checked that it is really in the captured bytes.
            </p>
          )}
          <div className="font-mono text-[10px] text-muted-foreground">Proof id {e.id}</div>
        </div>
      )}
    </div>
  )
}

export function DiffView({ diff }: { diff: string }) {
  return (
    <pre className="max-h-96 overflow-auto rounded-md border border-border bg-surface-raised py-2 font-mono text-[11px] leading-relaxed sm:text-xs">
      {diff.split('\n').map((line, i) => (
        <div
          key={i}
          className={cn(
            'px-3 whitespace-pre-wrap break-all',
            line.startsWith('+++') || line.startsWith('---')
              ? 'font-semibold text-foreground'
              : line.startsWith('@@')
                ? 'text-primary'
                : line.startsWith('+')
                  ? 'bg-success/10 text-success'
                  : line.startsWith('-')
                    ? 'bg-destructive/10 text-destructive'
                    : 'text-foreground/80',
          )}
        >
          {line || ' '}
        </div>
      ))}
    </pre>
  )
}

export function coverageStats(a: CoverageArea) {
  const total = a.items.length
  const done = a.items.filter((i) => OUTCOME[i.outcome].done).length
  return { total, done }
}

export function CoverageBar({ area }: { area: CoverageArea }) {
  const total = area.items.length || 1
  const order: CoverageOutcome[] = ['reported', 'no_issue_found', 'ruled_out', 'not_applicable', 'needs_follow_up', 'untested']
  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
      {order.map((o) => {
        const n = area.items.filter((i) => i.outcome === o).length
        return n ? <div key={o} className={OUTCOME[o].bar} style={{ width: `${(n / total) * 100}%` }} /> : null
      })}
    </div>
  )
}

export function SecurityTabs({ projectId, active }: { projectId: string; active: 'overview' | 'findings' | 'assets' | 'traffic' | 'graph' | 'agents' | 'activity' | 'monitoring' }) {
  const demo = useDemoSuffix()
  const tabs = [
    { key: 'overview', label: 'Overview', href: `/app/agent-lab/security/${projectId}` },
    { key: 'findings', label: 'Findings', href: `/app/agent-lab/security/${projectId}/findings` },
    { key: 'activity', label: 'Activity', href: `/app/agent-lab/security/${projectId}/activity` },
    { key: 'assets', label: 'Assets', href: `/app/agent-lab/security/${projectId}/assets` },
    { key: 'traffic', label: 'Traffic', href: `/app/agent-lab/security/${projectId}/traffic` },
    { key: 'graph', label: 'Graph', href: `/app/agent-lab/security/${projectId}/graph` },
    { key: 'agents', label: 'Agents', href: `/app/agent-lab/security/${projectId}/agents` },
    { key: 'monitoring', label: 'Monitoring', href: `/app/agent-lab/security/${projectId}/monitoring` },
  ] as const
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" aria-label="Security sections">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href + demo}
          aria-current={active === t.key ? 'page' : undefined}
          className={cn(
            'shrink-0 rounded-md px-3 py-2 text-[13px] font-medium transition-colors max-md:min-h-10',
            active === t.key ? 'bg-background text-foreground shadow-xs ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}

export function DemoBanner({ show }: { show: boolean | undefined }) {
  if (!show) return null
  return (
    <div className="rounded-card border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
      <span className="font-medium">Demo data.</span>{' '}
      <span className="text-muted-foreground">
        This is a realistic sample assessment so you can walk the whole flow. Live results appear here as soon as the security service is connected.
      </span>
    </div>
  )
}

const CVSS_LABELS: Record<string, [string, Record<string, string>]> = {
  AV: ['Reached from', { N: 'The internet', A: 'Nearby network', L: 'Local access', P: 'Physical access' }],
  AC: ['Difficulty', { L: 'Easy', H: 'Hard' }],
  PR: ['Account needed', { N: 'None', L: 'Any customer account', H: 'Admin account' }],
  UI: ['Victim must click', { N: 'No', R: 'Yes' }],
  S: ['Spreads beyond the app', { U: 'No', C: 'Yes' }],
  C: ['Data exposed', { N: 'None', L: 'Some', H: 'A lot' }],
  I: ['Data changed', { N: 'None', L: 'Some', H: 'A lot' }],
  A: ['Service disrupted', { N: 'No', L: 'Somewhat', H: 'Badly' }],
}

export function cvssPlain(vector: string): { label: string; value: string }[] {
  return vector
    .split('/')
    .slice(1)
    .map((part) => part.split(':'))
    .filter(([k]) => k in CVSS_LABELS)
    .map(([k, v]) => ({ label: CVSS_LABELS[k][0], value: CVSS_LABELS[k][1][v] ?? v }))
}
