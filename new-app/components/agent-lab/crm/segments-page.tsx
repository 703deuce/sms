'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Archive, Filter, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { crm, useCrm } from '@/lib/customers/client'
import { LIFECYCLE_LABEL, prettyPhone, contactLabel } from '@/lib/customers/format'
import type { Contact, ContactList, Field, Pipeline, Segment, SegmentFilter, SegmentRule } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { AudienceTable } from './lists-page'
import { Avatar, CrmFrame, Drawer, Empty, ErrorLine, FieldLabel, inputCls, RowsSkeleton, Segmented } from './ui'

type Opt = { value: string; label: string }
type FieldDef = { label: string; ops: Opt[]; input: 'none' | 'text' | 'days' | 'select'; options?: Opt[] }

const op = (value: string, label: string): Opt => ({ value, label })
const NO_VALUE = new Set(['empty', 'not_empty', 'never', 'any_open', 'none_open'])

/** Segments: saved filters that stay up to date by themselves. Live count while you build. */
export function SegmentsPage() {
  const { data, error, loading, reload } = useCrm<{ items: Segment[] }>('segments', ['segment', 'contact', 'deal', 'list'])
  const [editing, setEditing] = useState<Segment | 'new' | null>(null)
  return (
    <CrmFrame
      title="Segments"
      subtitle="Saved filters that update themselves. Text a segment from SMS."
      actions={
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" />
          New segment
        </Button>
      }
    >
      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {loading && !data ? (
        <RowsSkeleton rows={4} />
      ) : !data?.items.length ? (
        <Empty
          icon={Filter}
          title="No segments yet"
          body="Pick conditions such as tag, lead source, last contacted, texting status, deal stage or any custom field. People join and leave on their own."
          action={
            <Button variant="outline" onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              Build a segment
            </Button>
          }
        />
      ) : (
        <AudienceTable
          rows={data.items.map((s) => ({ id: s.id, name: s.name, sub: s.description ?? describe(s.filter), count: s.count, reachable: s.reachable, by: s.created_by, at: s.updated_at, audience: s.audience }))}
          onOpen={(id) => setEditing(data.items.find((s) => s.id === id) ?? null)}
        />
      )}
      <SegmentBuilder segment={editing} onClose={() => setEditing(null)} />
    </CrmFrame>
  )
}

function describe(f: SegmentFilter) {
  const n = f.rules.length
  return n ? `${n} condition${n > 1 ? 's' : ''}, match ${f.match === 'any' ? 'any' : 'all'}` : 'Everyone'
}

function useFieldDefs(): Record<string, FieldDef> {
  const tags = useCrm<{ tags: string[] }>('contacts?limit=1', ['contact'])
  const pipes = useCrm<{ items: Pipeline[] }>('pipelines', ['deal'])
  const lists = useCrm<{ items: ContactList[] }>('lists', ['list'])
  const fields = useCrm<{ items: Field[] }>('fields?object=contact', ['field'])
  return useMemo(() => {
    const defs: Record<string, FieldDef> = {
      tag: { label: 'Tag', ops: [op('has', 'has'), op('not_has', "doesn't have")], input: 'select', options: (tags.data?.tags ?? []).map((t) => op(t, t)) },
      lifecycle: { label: 'Stage', ops: [op('is', 'is'), op('is_not', 'is not')], input: 'select', options: Object.entries(LIFECYCLE_LABEL).map(([v, l]) => op(v, l)) },
      lead_source: { label: 'Lead source', ops: [op('is', 'is'), op('is_not', 'is not'), op('empty', 'is empty')], input: 'text' },
      last_contacted: { label: 'Last contacted', ops: [op('within_days', 'within the last'), op('over_days', 'more than'), op('never', 'never')], input: 'days' },
      sms_status: { label: 'Texting', ops: [op('is', 'is')], input: 'select', options: [op('subscribed', 'Subscribed'), op('opted_out', 'Opted out')] },
      deal_stage: {
        label: 'Deal stage',
        ops: [op('is', 'has a deal in'), op('any_open', 'has an open deal'), op('none_open', 'has no open deal')],
        input: 'select',
        options: (pipes.data?.items[0]?.stages ?? []).map((s) => op(s.id, s.name)),
      },
      list: { label: 'List', ops: [op('in', 'is in'), op('not_in', 'is not in')], input: 'select', options: (lists.data?.items ?? []).map((l) => op(l.id, l.name)) },
      created: { label: 'Added', ops: [op('within_days', 'within the last')], input: 'days' },
    }
    for (const f of fields.data?.items ?? []) {
      defs[`custom.${f.key}`] =
        f.type === 'select'
          ? { label: f.label, ops: [op('is', 'is'), op('is_not', 'is not'), op('empty', 'is empty')], input: 'select', options: f.options.map((o) => op(o, o)) }
          : f.type === 'number' || f.type === 'currency'
            ? { label: f.label, ops: [op('gt', 'more than'), op('lt', 'less than'), op('empty', 'is empty')], input: 'text' }
            : { label: f.label, ops: [op('is', 'is'), op('contains', 'contains'), op('empty', 'is empty'), op('not_empty', 'is not empty')], input: 'text' }
    }
    return defs
  }, [tags.data, pipes.data, lists.data, fields.data])
}

function SegmentBuilder({ segment, onClose }: { segment: Segment | 'new' | null; onClose: () => void }) {
  const defs = useFieldDefs()
  const isNew = segment === 'new'
  const [name, setName] = useState('')
  const [filter, setFilter] = useState<SegmentFilter>({ match: 'all', rules: [] })
  const [preview, setPreview] = useState<{ count: number; reachable: number; sample: Contact[] } | null>(null)
  const [pErr, setPErr] = useState<string | null>(null)
  const [counting, setCounting] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!segment) return
    setName(segment === 'new' ? '' : segment.name)
    setFilter(segment === 'new' ? { match: 'all', rules: [{ field: 'lifecycle', op: 'is', value: 'lead' }] } : segment.filter)
  }, [segment])

  // Live count as conditions change (debounced; incomplete rules are left out).
  const ready = useMemo(() => ({ ...filter, rules: filter.rules.filter((r) => NO_VALUE.has(r.op) || (r.value !== undefined && r.value !== '')) }), [filter])
  useEffect(() => {
    if (!segment) return
    setCounting(true)
    const t = setTimeout(() => {
      crm<{ count: number; reachable: number; sample: Contact[] }>('segments/preview', { method: 'POST', body: { filter: ready } })
        .then((r) => (setPreview(r), setPErr(null)))
        .catch((e) => setPErr(e instanceof Error ? e.message : 'Could not count'))
        .finally(() => setCounting(false))
    }, 250)
    return () => clearTimeout(t)
  }, [ready, segment])

  const setRule = (i: number, patch: Partial<SegmentRule>) => setFilter((f) => ({ ...f, rules: f.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))

  // CR-46 (F-05): the service archives a segment with PATCH {archived: true}. Its list route has no archived view yet
  // (RS-CRM), so the page cannot show archived segments to restore; the confirm says it is kept, not deleted.
  const [confirmArchive, setConfirmArchive] = useState(false)
  useEffect(() => setConfirmArchive(false), [segment])
  async function archive() {
    if (segment === 'new' || !segment) return
    setBusy(true)
    try {
      await crm(`segments/${segment.id}`, { method: 'PATCH', body: { archived: true } })
      toast.success(`Archived “${segment.name}”`)
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not archive')
    } finally {
      setBusy(false)
      setConfirmArchive(false)
    }
  }
  async function save() {
    setBusy(true)
    try {
      if (isNew) await crm('segments', { method: 'POST', body: { name, filter: ready } })
      else if (segment) await crm(`segments/${segment.id}`, { method: 'PATCH', body: { name, filter: ready } })
      toast.success(isNew ? `Saved “${name}”` : 'Segment updated')
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={!!segment}
      onClose={onClose}
      title={isNew ? 'New segment' : 'Edit segment'}
      description="People who match join and leave on their own."
      width={600}
      footer={
        <>
          {!isNew && segment ? (
            <Link href={`/app/agent-lab/sms?audience=${encodeURIComponent(segment.audience)}`} className={cn(buttonVariants({ variant: 'outline' }), confirmArchive ? '' : 'mr-auto')}>
              Text this segment
            </Link>
          ) : null}
          {!isNew && segment ? (
            confirmArchive ? (
              <>
                <span className="mr-auto self-center text-sm text-muted-foreground">Archive it? It leaves this page and texting audiences; it is kept, not deleted.</span>
                <Button variant="destructive" disabled={busy} onClick={() => void archive()} data-testid="segment-archive-confirm">Archive</Button>
              </>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmArchive(true)} data-testid="segment-archive"><Archive className="size-4" />Archive</Button>
            )
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !name.trim()}>
            {busy ? 'Saving…' : isNew ? 'Save segment' : 'Save changes'}
          </Button>
        </>
      }
    >
      <FieldLabel htmlFor="sg-name">Name</FieldLabel>
      <input id="sg-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Leads not texted in 30 days" className={inputCls} />

      <div className="mt-7 flex items-center justify-between gap-3">
        <h3 className="text-section-title font-semibold">Conditions</h3>
        <Segmented
          label="Match"
          value={filter.match}
          onChange={(m) => setFilter((f) => ({ ...f, match: m }))}
          options={[
            { value: 'all', label: 'Match all' },
            { value: 'any', label: 'Match any' },
          ]}
        />
      </div>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {filter.rules.map((r, i) => {
          const d = defs[r.field] ?? defs.tag
          return (
            <li key={i} className="flex flex-wrap items-center gap-2 py-3">
              <select
                aria-label="Field"
                value={r.field}
                onChange={(e) => {
                  const nd = defs[e.target.value]
                  setRule(i, { field: e.target.value, op: nd.ops[0].value, value: '' })
                }}
                className={`${inputCls} w-40`}
              >
                {Object.entries(defs).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
              <select aria-label="Condition" value={r.op} onChange={(e) => setRule(i, { op: e.target.value })} className={`${inputCls} w-40`}>
                {d.ops.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {NO_VALUE.has(r.op) || d.input === 'none' ? null : d.input === 'select' ? (
                <select aria-label="Value" value={String(r.value ?? '')} onChange={(e) => setRule(i, { value: e.target.value })} className={`${inputCls} min-w-36 flex-1`}>
                  <option value="">Choose…</option>
                  {d.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : d.input === 'days' ? (
                <span className="flex flex-1 items-center gap-2 text-sm text-muted-foreground">
                  <input aria-label="Days" type="number" min={1} value={String(r.value ?? '')} onChange={(e) => setRule(i, { value: e.target.value })} className={`${inputCls} w-20`} />
                  days
                </span>
              ) : (
                <input aria-label="Value" value={String(r.value ?? '')} onChange={(e) => setRule(i, { value: e.target.value })} className={`${inputCls} min-w-36 flex-1`} />
              )}
              <button type="button" aria-label="Remove condition" onClick={() => setFilter((f) => ({ ...f, rules: f.rules.filter((_, j) => j !== i) }))} className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}>
                <Trash2 />
              </button>
            </li>
          )
        })}
      </ul>
      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setFilter((f) => ({ ...f, rules: [...f.rules, { field: 'tag', op: 'has', value: '' }] }))}>
        <Plus className="size-3.5" />
        Add condition
      </Button>

      <div className="mt-7 border-t border-border pt-5" aria-live="polite">
        <div className="flex items-baseline gap-3">
          <p className="text-[2rem] font-light leading-none tabular-nums tracking-[-0.02em]">{preview ? preview.count.toLocaleString() : '–'}</p>
          <p className="text-sm text-muted-foreground">
            {preview ? `people match, ${preview.reachable.toLocaleString()} can be texted` : 'people match'}
          </p>
          {counting ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
        </div>
        {pErr ? <p className="mt-2 text-sm text-destructive">{pErr}</p> : null}
        <ul className="mt-4 divide-y divide-border">
          {preview?.sample.map((c) => (
            <li key={c.id} className="flex h-11 items-center gap-3 text-sm">
              <Avatar name={c.name} seed={c.id} size={24} />
              <span className="min-w-0 flex-1 truncate">{contactLabel(c)}</span>
              <span className="text-meta text-muted-foreground">{prettyPhone(c.phone)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Drawer>
  )
}
