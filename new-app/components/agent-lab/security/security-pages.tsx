'use client'

/**
 * Transovo Security pages (Phase 0): app list, per-app overview, findings, finding detail (the trust page), activity and
 * monitoring. Data: /api/agent-lab/security/* (Rust sec-api, demo fixtures until it is connected).
 * Through-line: every claim links to its proof. Coverage is how much was assessed, never a safety score.
 */
import Link from 'next/link'
import { useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Bell, Clock, Eye, FileCode2, Gauge, ListChecks, Play, Radar,
  RefreshCw, ShieldCheck, ShieldQuestion, Wrench,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Kpi, KpiGrid, Panel, PropList, Segmented, Toolbar } from '@/components/agent-lab/ops/ops-kit'
import { OpsCard, OpsEmpty, OpsError, OpsLoading, OpsPage, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import type {
  AreaKey, CoverageArea, Finding, Lifecycle, Monitoring, ProjectListItem, RunBudget, RunState, SecProject, Severity, TimelineEvent, WithDemo,
} from '@/lib/agent-lab/security/types'
import {
  CoverageBar, DemoBanner, DiffView, EvidenceCard, LIFE, LifecyclePill, LifecycleStepper, OUTCOME, ProofBadge, RUN, RunPill, SEV,
  SecurityTabs, SeverityPill, coverageStats, cvssPlain, fmtET, minutes, money, useDemoSuffix,
} from './security-kit'
import { LiveProgress, SiteAddress, useLiveRun } from './security-live'

const API = '/api/agent-lab/security'
const BASE = '/app/agent-lab/security'
const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info']
const LIFECYCLE: Lifecycle[] = ['suspected', 'confirmed', 'repaired', 'verified', 'regression']

type FindingSummary = Omit<Finding, 'evidence' | 'repair' | 'verification' | 'regression' | 'transitions'> & {
  evidence_count: number
  verified_evidence: number
  has_repair: boolean
  verification: 'fixed' | 'reproduced' | 'pending' | null
  regression: 'passed' | 'failed' | 'pending' | null
  transitions: number
}
type OverviewReply = WithDemo<{ project: SecProject; findings: FindingSummary[] }>

function useAction(demo: string) {
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  async function run(path: string, label: string, body: Record<string, unknown> = {}): Promise<boolean> {
    setBusy(label)
    setNote(null)
    try {
      const res = await fetch(`${API}/${path}${demo}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string; demo?: boolean }
      if (!res.ok) throw new Error(json.error || 'That did not work.')
      setNote({ tone: 'ok', text: (json.demo ? 'Demo: ' : '') + (json.message || 'Done.') })
      return true
    } catch (e) {
      setNote({ tone: 'error', text: e instanceof Error ? e.message : 'That did not work.' })
      return false
    } finally {
      setBusy(null)
    }
  }
  const view = note ? (
    <div className={cn('rounded-md border px-3 py-2 text-sm', note.tone === 'ok' ? 'border-success/30 bg-success/10' : 'border-destructive/30 bg-destructive/10')} role="status">
      {note.text}
    </div>
  ) : null
  return { busy, run, view }
}

function SevBars({ counts }: { counts: Record<Severity, number> }) {
  const max = Math.max(1, ...Object.values(counts))
  return (
    <ul className="flex flex-col gap-2.5">
      {SEVERITIES.map((s) => (
        <li key={s} className="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-3 text-sm">
          <span className="text-muted-foreground">{SEV[s].label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-secondary">
            <div className={cn('h-full rounded-full', SEV[s].bar)} style={{ width: `${(counts[s] / max) * 100}%` }} />
          </div>
          <span className="text-right font-medium tabular-nums">{counts[s]}</span>
        </li>
      ))}
    </ul>
  )
}

function LifecycleCounts({ counts, closed, href }: { counts: Record<Lifecycle, number>; closed: number; href: (l: Lifecycle) => string }) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {LIFECYCLE.map((l, i) => (
          <li key={l}>
            <Link href={href(l)} className={cn('flex h-full flex-col gap-1 rounded-lg border px-3 py-2.5 transition-colors hover:border-primary/40', l === 'regression' && counts[l] ? 'border-destructive/40 bg-destructive/5' : 'border-border')}>
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {i + 1 < 5 ? `${i + 1}.` : '\u21ba'} {LIFE[l].label}
              </span>
              <span className="text-2xl font-light tabular-nums">{counts[l]}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        {closed} closed as false alarms or dismissed, each with counterevidence. Only Confirmed and later count as real problems.
      </p>
    </div>
  )
}

function BudgetPanel({ b }: { b: RunBudget }) {
  const rows = [
    { label: 'Spent', value: `${money(b.spent_usd)} of ${money(b.cap_usd)}`, pct: b.spent_usd / b.cap_usd },
    { label: 'Time', value: `${minutes(b.time_spent_min)} of ${minutes(b.time_cap_min)}`, pct: b.time_spent_min / b.time_cap_min },
    { label: 'Requests', value: `${b.requests.toLocaleString()} of ${b.requests_cap.toLocaleString()}`, pct: b.requests / b.requests_cap },
  ]
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-col gap-1">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">{r.label}</span>
            <span className="tabular-nums">{r.value}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className={cn('h-full rounded-full', r.pct > 0.9 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, Math.max(2, r.pct * 100))}%` }} />
          </div>
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        {b.blocked_offscope} requests to sites outside the agreed scope were blocked and logged. The assessment stops on its own at the budget.
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------ Home (app list) */

export function SecurityHomePage() {
  const demo = useDemoSuffix()
  const q = usePolled<WithDemo<{ items: ProjectListItem[] }>>(`${API}/projects${demo}`)
  const items = q.data?.items ?? []
  return (
    <OpsPage
      icon={ShieldCheck}
      kicker="Security"
      title="Security"
      description="Your apps are tested the way an attacker would test them. Every problem comes with proof, a fix, and a re-test that shows the fix holds."
      stats={
        <KpiGrid>
          <Kpi label="Apps covered" value={q.data ? items.length : '\u2014'} />
          <Kpi label="Open proven problems" value={q.data ? items.reduce((n, p) => n + p.counts.open, 0) : '\u2014'} tone="danger" />
          <Kpi label="Fixes verified" value={q.data ? items.reduce((n, p) => n + p.counts.verified, 0) : '\u2014'} tone="success" />
          <Kpi label="Regressions" value={q.data ? items.reduce((n, p) => n + p.counts.regression, 0) : '\u2014'} tone="warning" />
        </KpiGrid>
      }
    >
      <DemoBanner show={q.data?.demo} />
      {q.loading && !q.data ? <OpsLoading /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {q.data && !items.length ? (
        <OpsEmpty icon={ShieldCheck} title="No apps yet" description="Apps you build in the Builder show up here so they can be assessed." />
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((p) => (
          <Link key={p.id} href={`${BASE}/${p.id}${demo}`} className="group">
            <OpsCard className="flex h-full flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-base font-semibold">{p.name}</div>
                  <div className="truncate font-mono text-xs text-muted-foreground">{p.target}</div>
                </div>
                <RunPill r={p.run_state} />
              </div>
              <p className="text-sm text-muted-foreground">{p.run_detail}</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-surface-raised px-2 py-2">
                  <div className={cn('text-xl font-light tabular-nums', p.counts.open ? 'text-destructive' : '')}>{p.counts.open}</div>
                  <div className="text-[11px] text-muted-foreground">Open problems</div>
                </div>
                <div className="rounded-lg bg-surface-raised px-2 py-2">
                  <div className="text-xl font-light tabular-nums text-success">{p.counts.verified}</div>
                  <div className="text-[11px] text-muted-foreground">Verified fixes</div>
                </div>
                <div className="rounded-lg bg-surface-raised px-2 py-2">
                  <div className={cn('text-xl font-light tabular-nums', p.counts.regression ? 'text-warning' : '')}>{p.counts.regression}</div>
                  <div className="text-[11px] text-muted-foreground">Regressions</div>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
                <span>{p.last_assessed_at ? `Last assessed ${fmtET(p.last_assessed_at)}` : 'First assessment running'}</span>
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </OpsCard>
          </Link>
        ))}
      </div>
    </OpsPage>
  )
}

/* ------------------------------------------------------------------------------------------------ Project shell */

export function ProjectShell({
  id, active, project, demoFlag, children, actions,
}: {
  id: string
  active: 'overview' | 'findings' | 'assets' | 'traffic' | 'graph' | 'agents' | 'activity' | 'monitoring'
  project: { name: string; run_state: RunState } | null | undefined
  demoFlag: boolean | undefined
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  const demo = useDemoSuffix()
  return (
    <OpsPage
      icon={ShieldCheck}
      kicker={
        <Link href={BASE + demo} className="inline-flex items-center gap-1 hover:underline">
          <ArrowLeft className="size-3" /> Security
        </Link>
      }
      title={project?.name ?? 'Security'}
      description={project ? RUN[project.run_state].blurb : 'Loading\u2026'}
      actions={actions}
    >
      <SecurityTabs projectId={id} active={active} />
      <DemoBanner show={demoFlag} />
      {children}
    </OpsPage>
  )
}

/* ------------------------------------------------------------------------------------------------ Overview */

function AreaCard({ a, projectId, demo }: { a: CoverageArea; projectId: string; demo: string }) {
  const [open, setOpen] = useState(false)
  const { total, done } = coverageStats(a)
  const problems = a.items.filter((i) => i.outcome === 'reported').length
  return (
    <div className="rounded-lg border border-border bg-card">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full flex-col gap-2 px-4 py-3 text-left" aria-expanded={open}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{a.label}</span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {done} of {total} assessed
          </span>
        </div>
        <CoverageBar area={a} />
        <span className="text-xs text-muted-foreground">
          {problems ? `${problems} problem${problems > 1 ? 's' : ''} found. ` : 'No problems found. '}
          {a.blurb}
        </span>
      </button>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {a.items.map((it) => (
            <li key={it.surface + it.check} className="flex flex-col gap-1 px-4 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <div className="font-medium">{it.check}</div>
                <div className="truncate font-mono text-[11px] text-muted-foreground">{it.surface}</div>
                <div className="text-xs text-muted-foreground">{it.note}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Pill tone={OUTCOME[it.outcome].tone}>{OUTCOME[it.outcome].label}</Pill>
                {it.finding_id ? (
                  <Link className="text-xs text-primary hover:underline" href={`${BASE}/${projectId}/findings/${it.finding_id}${demo}`}>
                    View proof
                  </Link>
                ) : it.evidence_id ? (
                  <span className="inline-flex items-center gap-1 text-xs text-success">
                    <BadgeCheck className="size-3.5" /> Proof kept
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function SecurityOverviewPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OverviewReply>(`${API}/projects/${id}${demo}`)
  const act = useAction(demo)
  const live = useLiveRun(id, demo, q.reload)
  const p = q.data?.project
  const findings = q.data?.findings ?? []
  const sevCounts = useMemo(() => {
    const out = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>
    for (const f of findings) if (f.lifecycle !== 'false_positive' && f.lifecycle !== 'dismissed' && f.lifecycle !== 'suspected') out[f.severity] += 1
    return out
  }, [findings])
  const lifeCounts = useMemo(() => {
    const out = Object.fromEntries(LIFECYCLE.map((s) => [s, 0])) as Record<Lifecycle, number>
    for (const f of findings) if (f.lifecycle in out) out[f.lifecycle] += 1
    return out
  }, [findings])
  const closed = findings.filter((f) => f.lifecycle === 'false_positive' || f.lifecycle === 'dismissed').length
  const totalChecks = p ? p.coverage.reduce((n, a) => n + a.items.length, 0) : 0
  const doneChecks = p ? p.coverage.reduce((n, a) => n + coverageStats(a).done, 0) : 0
  const urgent = findings.filter((f) => f.lifecycle === 'regression' || (f.lifecycle === 'confirmed' && (f.severity === 'critical' || f.severity === 'high')))

  return (
    <ProjectShell
      id={id}
      active="overview"
      project={p}
      demoFlag={q.data?.demo}
      actions={
        <div className="flex w-full flex-wrap items-start gap-2">
          <SiteAddress id={id} demo={demo} project={p} eventUrl={live.savedUrl} onSaved={() => { live.refresh(); q.reload() }} />
          <Button
            className="gap-2"
            disabled={act.busy !== null || p?.run_state === 'assessing' || live.status === 'running'}
            onClick={async () => {
              if (await act.run(`projects/${id}/assess`, 'assess')) {
                live.watch()
                q.reload()
              }
            }}
          >
            {p?.run_state === 'assessing' || live.status === 'running' ? <RefreshCw className="size-4 animate-spin" /> : <Play className="size-4" />}
            {p?.run_state === 'assessing' || live.status === 'running' ? 'Assessing\u2026' : 'Assess now'}
          </Button>
        </div>
      }
    >
      {act.view}
      <LiveProgress live={live} />
      {q.loading && !q.data ? <OpsLoading rows={4} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {p && (
        <>
          <OpsCard className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <RunPill r={p.run_state} />
              <span className="text-sm">{p.run_detail}</span>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="font-mono">{p.target}</span>
              <span>\u00b7</span>
              <span>{p.stack.join(', ')}</span>
            </div>
          </OpsCard>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="What we checked" action={<Link className="text-xs text-primary hover:underline" href="#coverage">Coverage</Link>}>
              <p className="text-sm leading-relaxed">{p.summary.checked}</p>
            </Panel>
            <Panel title="What we found" action={<Link className="text-xs text-primary hover:underline" href={`${BASE}/${id}/findings${demo}`}>Findings</Link>}>
              <p className="text-sm leading-relaxed">{p.summary.found}</p>
            </Panel>
            <Panel title="What\u2019s fixed" action={<Link className="text-xs text-primary hover:underline" href={`${BASE}/${id}/findings${demo ? demo + '&' : '?'}status=verified`}>Verified</Link>}>
              <p className="text-sm leading-relaxed">{p.summary.fixed}</p>
            </Panel>
          </div>

          {urgent.length > 0 && (
            <Panel title="Needs attention first">
              <ul className="divide-y divide-border">
                {urgent.map((f) => (
                  <li key={f.id}>
                    <Link href={`${BASE}/${id}/findings/${f.id}${demo}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <AlertTriangle className={cn('size-4 shrink-0', f.lifecycle === 'regression' ? 'text-destructive' : 'text-warning')} />
                        {f.title}
                      </span>
                      <span className="flex items-center gap-2">
                        <SeverityPill s={f.severity} />
                        <LifecyclePill l={f.lifecycle} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <Panel title="Proven problems by severity">
              <SevBars counts={sevCounts} />
              <p className="mt-3 text-xs text-muted-foreground">Counts only problems with server-verified proof. Suspected leads are not counted.</p>
            </Panel>
            <Panel title="Where each problem is">
              <LifecycleCounts counts={lifeCounts} closed={closed} href={(l) => `${BASE}/${id}/findings${demo ? demo + '&' : '?'}status=${l}`} />
            </Panel>
          </div>

          <section id="coverage" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="text-section-title font-semibold">Coverage by area</h2>
              <span className="text-xs text-muted-foreground">
                {doneChecks} of {totalChecks} planned checks assessed
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Coverage shows how much of the app we have actually assessed, including what we ruled out. It is not a safety score.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {p.coverage.map((a) => (
                <AreaCard key={a.area} a={a} projectId={id} demo={demo} />
              ))}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Budget and time" action={<Link className="text-xs text-primary hover:underline" href={`${BASE}/${id}/activity${demo}`}>Activity</Link>}>
              <BudgetPanel b={p.budget} />
            </Panel>
            <Panel title="About this assessment">
              <PropList
                items={[
                  { label: 'Target', value: <span className="font-mono text-xs">{p.target}</span> },
                  { label: 'Last assessed', value: fmtET(p.last_assessed_at) },
                  { label: 'Test accounts', value: 'Two customer accounts and the owner account' },
                  { label: 'Engine', value: <span className="font-mono text-xs">{p.engine_pin}</span> },
                ]}
              />
            </Panel>
          </div>
        </>
      )}
    </ProjectShell>
  )
}

/* ------------------------------------------------------------------------------------------------ Findings list */

const AREA_LABEL: Record<AreaKey, string> = {
  login: 'Sign-in', data_access: 'Customer data', payments: 'Payments', file_uploads: 'Uploads', dependencies: 'Dependencies', secrets: 'Secrets',
}

export function SecurityFindingsPage({ id, initialStatus }: { id: string; initialStatus?: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OverviewReply>(`${API}/projects/${id}${demo}`)
  const items = q.data?.findings ?? []
  type SevF = 'all' | Severity
  type LifeF = 'open' | 'all' | Lifecycle | 'closed'
  const [sev, setSev] = useState<SevF>('all')
  const [life, setLife] = useState<LifeF>(
    initialStatus && (LIFECYCLE as string[]).includes(initialStatus) ? (initialStatus as Lifecycle) : 'open',
  )
  const shown = items
    .filter((f) => sev === 'all' || f.severity === sev)
    .filter((f) =>
      life === 'all'
        ? true
        : life === 'open'
          ? ['suspected', 'confirmed', 'repaired', 'regression'].includes(f.lifecycle)
          : life === 'closed'
            ? f.lifecycle === 'false_positive' || f.lifecycle === 'dismissed'
            : f.lifecycle === life,
    )
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
  const n = (pred: (f: FindingSummary) => boolean) => items.filter(pred).length

  return (
    <ProjectShell id={id} active="findings" project={q.data?.project} demoFlag={q.data?.demo}>
      <Toolbar className="flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Segmented<LifeF>
          value={life}
          onChange={setLife}
          options={[
            { value: 'open', label: 'Open', count: n((f) => ['suspected', 'confirmed', 'repaired', 'regression'].includes(f.lifecycle)) },
            ...LIFECYCLE.map((l) => ({ value: l as LifeF, label: LIFE[l].label, count: n((f) => f.lifecycle === l) })),
            { value: 'closed', label: 'Closed', count: n((f) => f.lifecycle === 'false_positive' || f.lifecycle === 'dismissed') },
            { value: 'all', label: 'All', count: items.length },
          ]}
        />
        <Segmented<SevF>
          value={sev}
          onChange={setSev}
          options={[{ value: 'all', label: 'Any severity' }, ...SEVERITIES.filter((s) => s !== 'info').map((s) => ({ value: s as SevF, label: SEV[s].label, count: n((f) => f.severity === s) }))]}
        />
      </Toolbar>
      {q.loading && !q.data ? <OpsLoading rows={5} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {q.data && !shown.length ? <OpsEmpty icon={ListChecks} title="Nothing here" description="No findings match these filters." /> : null}
      {shown.length > 0 && (
        <div className="overflow-hidden rounded-card border border-border bg-card">
          <div className="hidden grid-cols-[1fr_6rem_8rem_14rem] gap-4 border-b border-border px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Finding</span>
            <span>Severity</span>
            <span>Stage</span>
            <span>Where</span>
          </div>
          <ul className="divide-y divide-border">
            {shown.map((f) => (
              <li key={f.id}>
                <Link href={`${BASE}/${id}/findings/${f.id}${demo}`} className="grid gap-2 px-5 py-3.5 transition-colors hover:bg-surface-raised md:grid-cols-[1fr_6rem_8rem_14rem] md:items-center md:gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{f.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{f.class}</span>
                      <span>{AREA_LABEL[f.area]}</span>
                      <ProofBadge verified={f.verified_evidence} total={f.evidence_count} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 md:contents">
                    <span>
                      <SeverityPill s={f.severity} />
                    </span>
                    <span>
                      <LifecyclePill l={f.lifecycle} />
                    </span>
                  </div>
                  <span className="truncate font-mono text-[11px] text-muted-foreground sm:text-xs">{f.endpoint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ProjectShell>
  )
}

/* ------------------------------------------------------------------------------------------------ Finding detail */

function Section({ icon: Icon, title, children, aside }: { icon: typeof Eye; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" /> {title}
        </span>
      }
      action={aside}
    >
      {children}
    </Panel>
  )
}

export function SecurityFindingPage({ id, fid }: { id: string; fid: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<WithDemo<{ finding: Finding; project: { id: string; name: string; target: string } | null }>>(`${API}/findings/${fid}${demo}`)
  const act = useAction(demo)
  const f = q.data?.finding
  const proof = f ? f.evidence.filter((e) => e.role === 'repro' || e.role === 'supporting' || e.role === 'counter') : []
  const fixProof = f ? f.evidence.filter((e) => e.role === 'fix_proof' || e.role === 'regression') : []

  return (
    <OpsPage
      icon={ShieldCheck}
      kicker={
        <Link href={`${BASE}/${id}/findings${demo}`} className="inline-flex items-center gap-1 hover:underline">
          <ArrowLeft className="size-3" /> {q.data?.project?.name ?? 'Findings'}
        </Link>
      }
      title={f?.title ?? 'Finding'}
      description={f ? `${f.class} \u00b7 ${f.endpoint}` : 'Loading\u2026'}
    >
      <DemoBanner show={q.data?.demo} />
      {act.view}
      {q.loading && !q.data ? <OpsLoading rows={5} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {f && (
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex min-w-0 flex-col gap-4">
            <OpsCard className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityPill s={f.severity} />
                <LifecyclePill l={f.lifecycle} />
                <ProofBadge verified={f.evidence.filter((e) => e.server_verified && !e.superseded).length} total={f.evidence.length} />
              </div>
              <LifecycleStepper state={f.lifecycle} />
              <p className="text-xs text-muted-foreground">{LIFE[f.lifecycle].blurb}</p>
            </OpsCard>

            <Section icon={Eye} title="What it is">
              <div className="flex flex-col gap-3 text-sm leading-relaxed">
                <p>{f.plain}</p>
                <p>
                  <span className="font-medium">Why it matters: </span>
                  {f.impact}
                </p>
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">How we found it: </span>
                  {f.how_found}
                </p>
              </div>
            </Section>

            {f.counterevidence && (
              <div className="rounded-card border border-success/30 bg-success/5 px-4 py-3 text-sm">
                <div className="mb-1 flex items-center gap-2 font-medium">
                  <ShieldQuestion className="size-4" /> Why this is a false alarm
                </div>
                {f.counterevidence}
              </div>
            )}

            <Section icon={BadgeCheck} title={f.lifecycle === 'false_positive' ? 'Counterevidence' : 'Proof'}>
              <p className="mb-3 text-xs text-muted-foreground">
                Each proof is the exact request we sent and the response we got back, captured by our own recording proxy or browser. A finding can only be marked
                Confirmed after the server re-checks those bytes. Agent notes alone never confirm anything.
              </p>
              <div className="flex flex-col gap-2">
                {proof.length ? proof.map((e, i) => <EvidenceCard key={e.id} e={e} defaultOpen={i === 0} />) : <p className="text-sm text-muted-foreground">No proof yet.</p>}
              </div>
            </Section>

            {f.repair && (
              <Section
                icon={Wrench}
                title="The fix"
                aside={<Pill tone={f.repair.status === 'proposed' ? 'warning' : 'success'}>{f.repair.status === 'proposed' ? 'Ready for approval' : f.repair.status === 'applied' ? 'Applied' : 'Deployed'}</Pill>}
              >
                <div className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed">{f.repair.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {f.repair.files.map((file) => (
                      <span key={file} className="inline-flex items-center gap-1 rounded bg-surface-raised px-2 py-0.5 font-mono text-[11px]">
                        <FileCode2 className="size-3" /> {file}
                      </span>
                    ))}
                  </div>
                  <DiffView diff={f.repair.diff} />
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {f.repair.applied_at && <span>Deployed {fmtET(f.repair.applied_at)}</span>}
                    {f.repair.pr_url && (
                      <a href={f.repair.pr_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                        View pull request
                      </a>
                    )}
                  </div>
                  {f.repair.status === 'proposed' && (
                    <div className="flex flex-wrap gap-2">
                      <Button className="gap-2" disabled={act.busy !== null} onClick={() => act.run(`findings/${f.id}/approve-repair`, 'approve')}>
                        <Wrench className="size-4" /> Approve and apply fix
                      </Button>
                      <p className="basis-full text-xs text-muted-foreground">Nothing is deployed without your approval. After it deploys, a fresh attack has to fail before it counts as Verified.</p>
                    </div>
                  )}
                </div>
              </Section>
            )}

            {(f.verification || fixProof.length > 0) && (
              <Section
                icon={RefreshCw}
                title="Re-test after the fix"
                aside={
                  f.verification ? (
                    <Pill tone={f.verification.result === 'fixed' ? 'success' : f.verification.result === 'reproduced' ? 'danger' : 'muted'}>
                      {f.verification.result === 'fixed' ? 'Attack failed: fixed' : f.verification.result === 'reproduced' ? 'Attack still works' : 'Re-test pending'}
                    </Pill>
                  ) : undefined
                }
              >
                <div className="flex flex-col gap-3">
                  {f.verification && <p className="text-sm leading-relaxed">{f.verification.note}</p>}
                  {f.verification?.retested_at && <p className="text-xs text-muted-foreground">Re-tested {fmtET(f.verification.retested_at)}</p>}
                  {fixProof.map((e) => (
                    <EvidenceCard key={e.id} e={e} />
                  ))}
                  {f.lifecycle !== 'verified' && f.lifecycle !== 'false_positive' && (
                    <div>
                      <Button variant="outline" className="gap-2" disabled={act.busy !== null} onClick={() => act.run(`findings/${f.id}/retest`, 'retest')}>
                        <RefreshCw className="size-4" /> Re-test now
                      </Button>
                    </div>
                  )}
                </div>
              </Section>
            )}

            {f.regression && (
              <Section
                icon={Activity}
                title="Does everything still work?"
                aside={<Pill tone={f.regression.result === 'passed' ? 'success' : f.regression.result === 'failed' ? 'danger' : 'muted'}>{f.regression.result === 'passed' ? 'All flows passed' : f.regression.result === 'failed' ? 'A flow broke' : 'Pending'}</Pill>}
              >
                <p className="mb-3 text-sm leading-relaxed">{f.regression.note}</p>
                <ul className="flex flex-col gap-1.5">
                  {f.regression.flows.map((fl) => (
                    <li key={fl.name} className="flex items-center justify-between gap-3 rounded-md bg-surface-raised px-3 py-2 text-sm">
                      <span>{fl.name}</span>
                      <Pill tone={fl.result === 'passed' ? 'success' : fl.result === 'failed' ? 'danger' : 'muted'}>{fl.result === 'passed' ? 'Passed' : fl.result === 'failed' ? 'Failed' : 'Pending'}</Pill>
                    </li>
                  ))}
                </ul>
                {f.regression.ran_at && <p className="mt-2 text-xs text-muted-foreground">Run in a real browser {fmtET(f.regression.ran_at)}</p>}
              </Section>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Section icon={Gauge} title="Severity">
              {f.cvss ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-light tabular-nums">{f.cvss.score.toFixed(1)}</span>
                    <span className="text-sm text-muted-foreground">CVSS 3.1 \u00b7 {SEV[f.severity].label}</span>
                  </div>
                  <PropList items={cvssPlain(f.cvss.vector)} />
                  <div className="font-mono text-[10px] break-all text-muted-foreground">{f.cvss.vector}</div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Scored once it is proven. Suspected leads have no score yet.</p>
              )}
            </Section>
            <Section icon={Radar} title="Where">
              <PropList
                items={[
                  { label: 'Asset', value: <span className="font-mono text-xs">{f.asset}</span> },
                  { label: 'Endpoint', value: <span className="font-mono text-xs">{f.endpoint}</span> },
                  { label: 'Area', value: AREA_LABEL[f.area] },
                  { label: 'First seen', value: fmtET(f.found_at) },
                  { label: 'Last change', value: fmtET(f.updated_at) },
                ]}
              />
            </Section>
            <Section icon={Clock} title="History">
              <ol className="flex flex-col gap-3">
                {f.transitions.map((t, i) => (
                  <li key={i} className="relative flex flex-col gap-0.5 border-l-2 border-border pl-3 text-sm">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <LifecyclePill l={t.to} />
                      <span className="text-xs text-muted-foreground">{fmtET(t.at)}</span>
                    </span>
                    <span className="text-xs">{t.reason}</span>
                    <span className="text-[11px] text-muted-foreground">{t.actor}</span>
                  </li>
                ))}
              </ol>
            </Section>
          </div>
        </div>
      )}
    </OpsPage>
  )
}

/* ------------------------------------------------------------------------------------------------ Activity */

const KIND_TONE: Record<TimelineEvent['kind'], string> = {
  run_started: 'bg-primary', discovered: 'bg-primary/60', tested: 'bg-success/60', ruled_out: 'bg-success/60', suspected: 'bg-muted-foreground/50',
  confirmed: 'bg-destructive', repair: 'bg-warning', verified: 'bg-success', regression: 'bg-destructive', blocked: 'bg-muted-foreground',
  budget: 'bg-warning', run_finished: 'bg-primary', monitor: 'bg-primary/60', false_positive: 'bg-muted-foreground/50',
}

export function SecurityActivityPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<WithDemo<{ project: { id: string; name: string; budget: RunBudget; run_state: RunState }; items: TimelineEvent[] }>>(`${API}/projects/${id}/timeline${demo}`)
  const items = [...(q.data?.items ?? [])].sort((a, b) => b.at.localeCompare(a.at))
  const b = q.data?.project.budget
  const days = new Map<string, TimelineEvent[]>()
  for (const e of items) {
    const key = new Date(e.at).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'short', day: 'numeric' })
    days.set(key, [...(days.get(key) ?? []), e])
  }
  return (
    <ProjectShell id={id} active="activity" project={q.data?.project} demoFlag={q.data?.demo}>
      {b && (
        <KpiGrid>
          <Kpi label="Spent" value={money(b.spent_usd)} sub={`of ${money(b.cap_usd)} budget`} />
          <Kpi label="Time" value={minutes(b.time_spent_min)} sub={`of ${minutes(b.time_cap_min)}`} />
          <Kpi label="Requests sent" value={b.requests.toLocaleString()} />
          <Kpi label="Blocked off-scope" value={b.blocked_offscope} sub="Dropped and logged" />
        </KpiGrid>
      )}
      {q.loading && !q.data ? <OpsLoading rows={6} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {q.data && !items.length ? <OpsEmpty icon={Activity} title="No activity yet" description="Start an assessment to see each step here." /> : null}
      {[...days.entries()].map(([day, evs]) => (
        <Panel key={day} title={day}>
          <ol className="flex flex-col">
            {evs.map((e) => (
              <li key={e.id} className="grid grid-cols-[4.75rem_0.75rem_1fr] gap-3 py-2.5 sm:grid-cols-[5.5rem_0.75rem_1fr_auto]">
                <span className="pt-0.5 text-xs tabular-nums text-muted-foreground">{fmtET(e.at, false)}</span>
                <span className={cn('mt-1.5 size-2.5 rounded-full', KIND_TONE[e.kind])} aria-hidden />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{e.title}</div>
                  <div className="text-xs text-muted-foreground">{e.detail}</div>
                  {e.finding_id && (
                    <Link href={`${BASE}/${id}/findings/${e.finding_id}${demo}`} className="text-xs text-primary hover:underline">
                      {e.evidence_id ? 'View finding and proof' : 'View finding'}
                    </Link>
                  )}
                </div>
                {e.cost_usd != null && <span className="col-start-3 text-xs tabular-nums text-muted-foreground sm:col-start-auto">{e.cost_usd ? money(e.cost_usd) : ''}</span>}
              </li>
            ))}
          </ol>
        </Panel>
      ))}
    </ProjectShell>
  )
}

/* ------------------------------------------------------------------------------------------------ Monitoring */

export function SecurityMonitoringPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<WithDemo<{ project: { id: string; name: string; run_state: RunState }; monitoring: Monitoring }>>(`${API}/projects/${id}/monitoring${demo}`)
  const act = useAction(demo)
  const [acked, setAcked] = useState<Set<string>>(new Set())
  const m = q.data?.monitoring
  const open = m ? m.alerts.filter((a) => !a.acknowledged && !acked.has(a.id)) : []
  return (
    <ProjectShell
      id={id}
      active="monitoring"
      project={q.data?.project}
      demoFlag={q.data?.demo}
      actions={
        m ? (
          <Button variant="outline" className="gap-2" disabled={act.busy !== null} onClick={() => act.run(`projects/${id}/monitoring-toggle`, 'toggle', { enabled: !m.enabled })}>
            <Bell className="size-4" /> {m.enabled ? 'Pause monitoring' : 'Turn on monitoring'}
          </Button>
        ) : undefined
      }
    >
      {act.view}
      {q.loading && !q.data ? <OpsLoading rows={4} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {m && (
        <>
          <KpiGrid>
            <Kpi label="Status" value={m.status === 'watching' ? 'Watching' : m.status === 'paused' ? 'Paused' : 'Off'} tone={m.status === 'watching' ? 'success' : 'neutral'} />
            <Kpi label="Open alerts" value={open.length} tone={open.length ? 'danger' : 'neutral'} />
            <Kpi label="Last check" value={m.last_check_at ? fmtET(m.last_check_at, false) : '\u2014'} sub={m.last_check_at ? fmtET(m.last_check_at).split(',')[0] : undefined} />
            <Kpi label="Next check" value={m.next_check_at ? fmtET(m.next_check_at, false) : '\u2014'} sub={m.next_check_at ? fmtET(m.next_check_at).split(',')[0] : undefined} />
          </KpiGrid>

          <Panel title="Alerts">
            {m.alerts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No alerts. You will get one when a new problem is proven, a fixed one comes back, or the app drifts.</p>
            ) : (
              <ul className="divide-y divide-border">
                {m.alerts.map((a) => {
                  const isAcked = a.acknowledged || acked.has(a.id)
                  return (
                    <li key={a.id} className={cn('flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between', isAcked && 'opacity-60')}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Pill tone={a.kind === 'regression' ? 'danger' : a.kind === 'new_finding' ? 'warning' : a.kind === 'canary' ? 'danger' : 'info'}>
                            {a.kind === 'regression' ? 'Regression' : a.kind === 'new_finding' ? 'New finding' : a.kind === 'canary' ? 'Canary tripped' : 'Drift'}
                          </Pill>
                          <span className="text-sm font-medium">{a.title}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{a.detail}</p>
                        <p className="text-[11px] text-muted-foreground">{fmtET(a.at)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {a.finding_id && (
                          <Link href={`${BASE}/${id}/findings/${a.finding_id}${demo}`} className="text-xs text-primary hover:underline">
                            View proof
                          </Link>
                        )}
                        {!isAcked && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAcked((s) => new Set(s).add(a.id))
                              void act.run(`projects/${id}/alerts/${a.id}/ack-alert`, 'ack')
                            }}
                          >
                            Mark seen
                          </Button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Continuous checks">
            <ul className="divide-y divide-border">
              {m.checks.map((c) => (
                <li key={c.name} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">{c.detail}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                    <Pill tone={c.last_result === 'pass' ? 'success' : c.last_result === 'alert' ? 'danger' : c.last_result === 'running' ? 'info' : 'muted'}>
                      {c.last_result === 'pass' ? 'Clear' : c.last_result === 'alert' ? 'Alert' : c.last_result === 'running' ? 'Running' : 'Paused'}
                    </Pill>
                    <span className="text-[11px] text-muted-foreground">
                      {c.schedule}
                      {c.last_run_at ? ` \u00b7 last ${fmtET(c.last_run_at)}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
          <p className="text-xs text-muted-foreground">
            Monitoring re-runs every past attack after each deploy, so a fixed problem that comes back is caught as a regression. Bait logins raise an alert the
            moment anyone tries them.
          </p>
        </>
      )}
    </ProjectShell>
  )
}
