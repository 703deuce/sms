'use client'

/**
 * Improvements page: a customer-visible changelog of what the agent changed about itself (skills, rules,
 * instructions), with the test result (current vs new) and an Undo button on anything that has already
 * gone live. Runner contract: GET improvements -> { items: [{id, title, why, changed, files, status
 * ('proposed'|'merged'|'rolled back'), version, created_at, updated_at, can_undo, test: {summary, old, new}}] };
 * POST improvements/<id>/rollback.
 */
import { useEffect, useState } from 'react'
import { History, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatWhen } from '@/lib/agent-lab/ops'
import type { Tone } from '@/lib/agent-lab/ops'
import { fromUnix, gbPost, gbUrl } from '@/components/agent-lab/ops/gb14'
import { Kpi, KpiGrid, Panel } from '@/components/agent-lab/ops/ops-kit'
import { OpsCard, OpsEmpty, OpsError, OpsLoading, OpsPage, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'

type TestSide = { verdict?: string; cost_usd?: number | null; connector_calls?: number | null }
type Improvement = {
  id: string
  title: string
  why?: string
  changed?: string
  files?: string[]
  status: 'proposed' | 'merged' | 'rolled back' | string
  version?: number | string | null
  created_at?: string | number | null
  updated_at?: string | number | null
  can_undo?: boolean
  test?: { summary?: string | null; old?: TestSide | null; new?: TestSide | null }
}
type ImprovementsDoc = { items: Improvement[] }

const STATUS_TONE: Record<string, Tone> = { proposed: 'neutral', merged: 'success', 'rolled back': 'warning' }
const STATUS_LABEL: Record<string, string> = { proposed: 'Proposed', merged: 'Live', 'rolled back': 'Rolled back' }
const when = (t: string | number | null | undefined) => (t ? formatWhen(fromUnix(t)) : '—')

function money(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return `$${Number(n).toFixed(3)}`
}

function Side({ label, side }: { label: string; side: TestSide | null | undefined }) {
  if (!side) return null
  return (
    <div className="min-w-[9rem] flex-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm">
        {side.verdict ? <span className="capitalize">{side.verdict}</span> : '—'}
        {side.connector_calls != null ? <span className="text-muted-foreground"> · {side.connector_calls} calls</span> : null}
        {side.cost_usd != null ? <span className="text-muted-foreground"> · {money(side.cost_usd)}</span> : null}
      </p>
    </div>
  )
}

export function ImprovementsPage() {
  const doc = usePolled<ImprovementsDoc>(gbUrl('improvements'), 30_000)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const items = doc.data?.items ?? []
  const live = items.filter((i) => i.status === 'merged')
  const latest = items.length ? Math.max(...items.map((i) => Date.parse(String(fromUnix(i.updated_at || i.created_at) || '')) || 0)) : 0

  async function undo(id: string) {
    if (!window.confirm('Undo this change? The agent will go back to the previous version.')) return
    setBusy(id)
    setError(null)
    console.info('[agent-lab improvements] undo', id)
    try {
      await gbPost(`improvements/${id}/rollback`, {})
      console.info('[agent-lab improvements] undo ok', id)
      doc.reload()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'That did not work.'
      console.warn('[agent-lab improvements] undo failed', id, message)
      setError(message)
    } finally {
      setBusy(null)
    }
  }

  useEffect(() => {
    if (doc.data) console.info('[agent-lab improvements] loaded', items.length)
    else if (doc.error) console.warn('[agent-lab improvements] load failed', doc.error)
  }, [doc.data, doc.error, items.length])

  return (
    <OpsPage
      icon={History}
      title="Improvements"
      description="What your agent has changed about itself: a skill, a rule, or how it works. Each change is tested against the current version before it can go live, and anything already live can be undone from here."
      stats={
        <KpiGrid cols={3}>
        <Kpi label="Live now" value={doc.data ? live.length : '—'} icon={History} />
        <Kpi label="Proposed" value={doc.data ? items.filter((i) => i.status === 'proposed').length : '—'} />
        <Kpi label="Last change" value={latest ? when(new Date(latest).toISOString()) : '—'} />
      </KpiGrid>
      }
    >
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {doc.loading && !doc.data ? (
        <OpsLoading />
      ) : doc.error && !doc.data ? (
        <OpsError message="Improvements aren't available right now." onRetry={doc.reload} />
      ) : (
        <Panel title="Changes">
          {items.length ? (
            <div className="flex flex-col gap-2">
              {items.map((i) => (
                <OpsCard key={i.id} className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{i.title || 'Untitled change'}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Pill tone={STATUS_TONE[i.status] ?? 'neutral'}>{STATUS_LABEL[i.status] ?? i.status}</Pill>
                        {i.version != null && i.version !== '' ? <span>v{i.version}</span> : null}
                        {i.changed ? <span>{i.changed}</span> : null}
                        <span>· {when(i.updated_at || i.created_at)}</span>
                      </div>
                    </div>
                    {i.can_undo || i.status === 'merged' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === i.id}
                        aria-label="Undo this change"
                        onClick={() => void undo(i.id)}
                      >
                        <Undo2 className="size-4" /> Undo
                      </Button>
                    ) : null}
                  </div>
                  {i.why ? <p className="text-sm text-muted-foreground">{i.why}</p> : null}
                  {i.test?.summary || i.test?.old || i.test?.new ? (
                    <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Test result</p>
                      {i.test?.summary ? <p className="mt-1 text-sm">{i.test.summary}</p> : null}
                      {i.test?.old || i.test?.new ? (
                        <div className="mt-2 flex flex-wrap gap-4">
                          <Side label="Current version" side={i.test.old} />
                          <Side label="New version" side={i.test.new} />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </OpsCard>
              ))}
            </div>
          ) : (
            <OpsEmpty
              icon={History}
              title="No improvements yet"
              description="When your agent changes how it works, the change will show up here after it's tested, with a way to undo it."
            />
          )}
        </Panel>
      )}
    </OpsPage>
  )
}
