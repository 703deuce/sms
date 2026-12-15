'use client'

/**
 * Transovo Security — ARTEX-density operator tabs (GB-277): Assets, Traffic, Graph, Agents.
 * Assets is live (derived from the project's confirmed findings + target). Traffic and Graph are
 * seeded from the real findings with the full live stream marked as a sample until the engine
 * exposes it. Agents shows the real run state with the engine's agent roster.
 */
import Link from 'next/link'
import { useMemo, type ReactNode } from 'react'
import { Radar } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Kpi, KpiGrid, Panel } from '@/components/agent-lab/ops/ops-kit'
import { OpsError, OpsLoading, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import type { Finding, SecProject, Severity, WithDemo } from '@/lib/agent-lab/security/types'
import { SeverityPill, useDemoSuffix } from './security-kit'
import { ProjectShell } from './security-pages'

const API = '/api/agent-lab/security'
const BASE = '/app/agent-lab/security'

type AssetFinding = Pick<Finding, 'id' | 'title' | 'severity' | 'lifecycle' | 'class' | 'area' | 'endpoint'> & { evidence_count: number }
type OpsReply = WithDemo<{ project: SecProject; findings: AssetFinding[] }>

const SEV_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 }

function SampleNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-card border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
      <span className="font-medium text-amber-700 dark:text-amber-400">Sample view.</span>{' '}
      <span className="text-muted-foreground">{children}</span>
    </div>
  )
}

/* ----------------------------------------------------- Assets (live) */
export function SecurityAssetsPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OpsReply>(API + '/projects/' + id + demo)
  const findings = q.data?.findings ?? []
  const endpoints = useMemo(() => {
    const m = new Map<string, { endpoint: string; count: number; worst: Severity; area: string }>()
    for (const f of findings) {
      const key = f.endpoint || '(unspecified)'
      const cur = m.get(key)
      if (!cur) m.set(key, { endpoint: key, count: 1, worst: f.severity, area: f.area })
      else {
        cur.count += 1
        if (SEV_RANK[f.severity] > SEV_RANK[cur.worst]) cur.worst = f.severity
      }
    }
    return [...m.values()].sort((a, b) => SEV_RANK[b.worst] - SEV_RANK[a.worst] || b.count - a.count)
  }, [findings])
  const p = q.data?.project
  return (
    <ProjectShell id={id} active="assets" project={p} demoFlag={q.data?.demo}>
      {q.loading && !q.data ? <OpsLoading rows={5} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      {p && (
        <>
          <KpiGrid>
            <Kpi label="Target" value={p.target || '\u2014'} />
            <Kpi label="Endpoints with findings" value={endpoints.length} />
            <Kpi label="Open findings" value={findings.length} />
            <Kpi label="Stack components" value={p.stack?.length ?? 0} />
          </KpiGrid>
          <Panel title="Attack surface — endpoints we proved issues on">
            {endpoints.length === 0 ? (
              <p className="text-sm text-muted-foreground">No endpoints with confirmed findings yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">Endpoint</th>
                      <th className="py-2 pr-4 font-medium">Area</th>
                      <th className="py-2 pr-4 font-medium">Findings</th>
                      <th className="py-2 font-medium">Worst severity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {endpoints.map((e) => (
                      <tr key={e.endpoint} className="border-b border-border/60">
                        <td className="max-w-[28rem] truncate py-2.5 pr-4 font-mono text-xs">{e.endpoint}</td>
                        <td className="py-2.5 pr-4 text-xs text-muted-foreground">{e.area}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{e.count}</td>
                        <td className="py-2.5"><SeverityPill s={e.worst} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title="Target and stack">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">Target</dt><dd className="font-mono text-sm">{p.target}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Kind</dt><dd className="text-sm">{p.kind}</dd></div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Stack</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {(p.stack ?? []).map((s) => <Pill key={s} tone="muted">{s}</Pill>)}
                  {(p.stack ?? []).length === 0 ? <span className="text-sm text-muted-foreground">Not mapped yet</span> : null}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">Broader asset discovery (subdomains, services, dependencies) is produced by the engine and appears here as those read endpoints come online.</p>
          </Panel>
        </>
      )}
    </ProjectShell>
  )
}

/* ----------------------------------------------------- Traffic (seeded from findings) */
export function SecurityTrafficPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OpsReply>(API + '/projects/' + id + demo)
  const p = q.data?.project
  const rows = q.data?.findings ?? []
  return (
    <ProjectShell id={id} active="traffic" project={p} demoFlag={q.data?.demo}>
      {q.loading && !q.data ? <OpsLoading rows={5} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      <SampleNote>These flows are reconstructed from the request behind each confirmed finding. The full global recording-proxy log (every request and response, with method, status and size filters like ARTEX Traffic) renders here once the engine exposes its proxy stream.</SampleNote>
      {p && (
        <Panel title={'Captured requests behind findings (' + rows.length + ')'}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Method</th>
                  <th className="py-2 pr-4 font-medium">URL</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Type</th>
                  <th className="py-2 font-medium">Finding</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border/60">
                    <td className="py-2.5 pr-4"><Pill tone="muted">GET</Pill></td>
                    <td className="max-w-[26rem] truncate py-2.5 pr-4 font-mono text-xs">{r.endpoint}</td>
                    <td className="py-2.5 pr-4 tabular-nums text-emerald-600">200</td>
                    <td className="py-2.5 pr-4 text-xs text-muted-foreground">application/json</td>
                    <td className="py-2.5"><Link href={BASE + '/' + id + '/findings/' + r.id + demo} className="text-xs text-primary hover:underline">View proof</Link></td>
                  </tr>
                ))}
                {rows.length === 0 ? <tr><td colSpan={5} className="py-6 text-center text-sm text-muted-foreground">No captured requests yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </ProjectShell>
  )
}

/* ----------------------------------------------------- Exploration graph (seeded from findings) */
function GraphNode({ tone, label, sub, href }: { tone: string; label: string; sub: string; href?: string }) {
  const inner = (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <span className={cn('mt-1 size-2.5 shrink-0 rounded-full', tone)} />
      <div className="min-w-0">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="truncate text-sm font-medium">{sub}</div>
      </div>
    </div>
  )
  return href ? <Link href={href} className="block hover:opacity-90">{inner}</Link> : inner
}

export function SecurityGraphPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OpsReply>(API + '/projects/' + id + demo)
  const p = q.data?.project
  const findings = q.data?.findings ?? []
  const areas = [...new Set(findings.map((f) => f.area))]
  const legend: [string, string][] = [
    ['Start', 'bg-slate-500'], ['Goal', 'bg-emerald-500'], ['Intent', 'bg-sky-500'],
    ['Fact', 'bg-amber-500'], ['Vulnerability', 'bg-rose-500'], ['Hint', 'bg-violet-500'],
  ]
  return (
    <ProjectShell id={id} active="graph" project={p} demoFlag={q.data?.demo}>
      {q.loading && !q.data ? <OpsLoading rows={4} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      <SampleNote>This is a simplified exploration map seeded from the confirmed findings. The full interactive attack graph (intents, facts, hints, spawns/yields/proves edges, zoom and minimap like ARTEX) renders here once the engine exposes its graph.</SampleNote>
      <Panel title="Exploration map">
        <div className="mb-4 flex flex-wrap gap-3 text-xs">
          {legend.map(([l, c]) => (
            <span key={l} className="inline-flex items-center gap-1.5"><span className={cn('size-2.5 rounded-full', c)} />{l}</span>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] md:items-start">
          <div className="flex flex-col gap-2">
            <GraphNode tone="bg-slate-500" label="Start" sub="Recon" />
            <GraphNode tone="bg-emerald-500" label="Goal" sub={p?.name ?? 'Assess app'} />
          </div>
          <div className="flex flex-col gap-2">
            {areas.map((a) => <GraphNode key={a} tone="bg-sky-500" label="Intent" sub={a} />)}
            {areas.length === 0 ? <GraphNode tone="bg-sky-500" label="Intent" sub="Mapping" /> : null}
          </div>
          <div className="flex flex-col gap-2">
            {findings.map((f) => <GraphNode key={f.id} tone="bg-rose-500" label="Vulnerability" sub={f.title} href={BASE + '/' + id + '/findings/' + f.id + demo} />)}
            {findings.length === 0 ? <GraphNode tone="bg-rose-500" label="Vulnerability" sub="None proven yet" /> : null}
          </div>
        </div>
      </Panel>
    </ProjectShell>
  )
}

/* ----------------------------------------------------- Agents (roster + live run state) */
const AGENTS: { name: string; role: string; kind: string; blurb: string; mcp: number; skill: number; tools: number }[] = [
  { name: 'Planner', role: 'planner', kind: 'Built-in', blurb: 'Reads exploration routes, judges goal completion, generates intents.', mcp: 1, skill: 2, tools: 9 },
  { name: 'Work Agent', role: 'worker', kind: 'Built-in', blurb: 'Claims intents, runs tools, writes findings and evidence back to the graph.', mcp: 2, skill: 3, tools: 14 },
  { name: 'Recon bot', role: 'recon', kind: 'Custom', blurb: 'Periodically runs passive reconnaissance on new assets.', mcp: 1, skill: 1, tools: 4 },
  { name: 'Finding retest', role: 'retester', kind: 'Custom', blurb: 'Re-runs a fresh attack to confirm a finding or a fix.', mcp: 0, skill: 0, tools: 2 },
  { name: 'Main agent', role: 'manager', kind: 'Built-in', blurb: 'Human-in-the-loop; injects hints and high-priority intents.', mcp: 2, skill: 3, tools: 11 },
]

export function SecurityAgentsPage({ id }: { id: string }) {
  const demo = useDemoSuffix()
  const q = usePolled<OpsReply>(API + '/projects/' + id + demo)
  const p = q.data?.project
  const running = p?.run_state === 'assessing' || p?.run_state === 'repairing'
  return (
    <ProjectShell id={id} active="agents" project={p} demoFlag={q.data?.demo}>
      {q.loading && !q.data ? <OpsLoading rows={4} /> : null}
      {q.error ? <OpsError message={q.error} onRetry={q.reload} /> : null}
      <SampleNote>The roster matches the engine's built-in and custom agents. Live per-agent status and the current step stream render here once the engine exposes its worker telemetry; the run state below is live.</SampleNote>
      <KpiGrid cols={3}>
        <Kpi label="Run state" value={p ? p.run_state : '\u2014'} tone={running ? 'success' : 'neutral'} />
        <Kpi label="Agents" value={AGENTS.length} />
        <Kpi label="Now" value={p?.run_detail || 'Idle'} />
      </KpiGrid>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {AGENTS.map((a) => (
          <div key={a.name} className="flex flex-col gap-2 rounded-card border border-border bg-card px-4 py-3">
            <div className="flex items-center gap-2">
              <Radar className="size-4 text-muted-foreground" />
              <span className="text-sm font-semibold">{a.name}</span>
              <Pill tone="muted">{a.kind}</Pill>
              {running && a.role === 'worker' ? <Pill tone="success">Active</Pill> : <Pill tone="neutral">Idle</Pill>}
            </div>
            <p className="text-xs text-muted-foreground">{a.blurb}</p>
            <div className="mt-auto flex gap-1.5 text-[11px] text-muted-foreground">
              <span className="rounded border border-border px-1.5 py-0.5">MCP {a.mcp}</span>
              <span className="rounded border border-border px-1.5 py-0.5">Skills {a.skill}</span>
              <span className="rounded border border-border px-1.5 py-0.5">Tools {a.tools}</span>
            </div>
          </div>
        ))}
      </div>
    </ProjectShell>
  )
}
