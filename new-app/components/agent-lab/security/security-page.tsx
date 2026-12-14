'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react'
import { HeroHeader, StatStrip } from '@/components/app/hero-header'
import { cn } from '@/lib/utils'
import type { SecurityFindingListItem, SecurityReportResponse, SecurityProjectsResponse } from '@/lib/agent-lab/security/types'

async function secApi<T>(path: string): Promise<T> {
  const r = await fetch(`/api/agent-lab/security/${path}`, { cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(j?.error ?? `Request failed (${r.status})`), { status: r.status })
  return j as T
}

function Sev({ value }: { value: string }) {
  const v = value.toLowerCase()
  const tone =
    v === 'critical' || v === 'high'
      ? 'bg-destructive/10 text-destructive'
      : v === 'medium'
        ? 'bg-warning/15 text-warning-foreground'
        : 'bg-muted text-muted-foreground'
  return (
    <span className={cn('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-semibold uppercase tracking-wide', tone)}>
      {value}
    </span>
  )
}

function FindingCard({ f }: { f: SecurityFindingListItem }) {
  return (
    <article className="overflow-hidden rounded-card border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Sev value={f.severity} />
        <span className="rounded bg-success/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-success">{f.lifecycle}</span>
        <span className="font-mono text-[12px] text-muted-foreground">{f.class}</span>
      </div>
      <div className="space-y-2 px-4 py-3">
        <h3 className="text-[15px] font-semibold leading-snug">{f.title}</h3>
        {f.plain ? <p className="text-[13px] text-muted-foreground">{f.plain}</p> : null}
        {f.endpoint ? (
          <p className="truncate font-mono text-[12px] text-muted-foreground" title={f.endpoint}>
            {f.endpoint}
          </p>
        ) : null}
        <p className="text-[12px] text-muted-foreground">
          Evidence {f.verified_evidence}/{f.evidence_count} server-verified
        </p>
      </div>
    </article>
  )
}

export function SecurityPage() {
  const [report, setReport] = useState<SecurityReportResponse | null>(null)
  const [projects, setProjects] = useState<SecurityProjectsResponse | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [r, p] = await Promise.all([
          secApi<SecurityReportResponse>('reports/2'),
          secApi<SecurityProjectsResponse>('projects'),
        ])
        if (cancelled) return
        setReport(r)
        setProjects(p)
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Failed to load security data')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const findings = report?.findings ?? []
  const high = findings.filter((f) => /critical|high/i.test(f.severity)).length

  const hero = (
    <HeroHeader
      icon={ShieldAlert}
      kicker="Security"
      title={report?.report.title ?? 'Security assessments'}
      description={
        report
          ? `Target: ${report.project.target || report.project.name}. Find → confirm → report for apps you own.`
          : 'Confirmed findings and published assessment reports for apps you own.'
      }
      actions={
        report ? (
          <a
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-[13px] font-medium hover:bg-muted"
            href="/api/agent-lab/security/reports/2/html"
            target="_blank"
            rel="noreferrer"
          >
            Open HTML report <ExternalLink className="size-3.5" />
          </a>
        ) : null
      }
    >
      {report && (
        <StatStrip
          items={[
            { label: 'Findings', value: findings.length },
            { label: 'High / critical', value: high },
            { label: 'Report', value: report.report.state },
            { label: 'Projects', value: projects?.items?.length ?? 1 },
          ]}
        />
      )}
    </HeroHeader>
  )

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        {hero}
        <div className="flex items-center gap-2 py-8 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading confirmed findings…
        </div>
      </div>
    )
  }

  if (err) {
    return (
      <div className="flex flex-col gap-6">
        {hero}
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{err}</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {hero}
      {report?.report.body ? <p className="max-w-3xl text-[14px] text-muted-foreground">{report.report.body}</p> : null}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">Confirmed findings</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {findings.map((f) => (
            <FindingCard key={f.id} f={f} />
          ))}
          {findings.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">No confirmed findings on the latest report.</p>
          ) : null}
        </div>
      </section>

      {projects?.items?.length ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Projects</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
            {projects.items.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                <div className="min-w-0">
                  <div className="font-medium">{p.name}</div>
                  {p.target ? <div className="truncate text-muted-foreground">{p.target}</div> : null}
                </div>
                <Link href="/app/agent-lab/security" className="text-primary hover:underline">
                  View
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
