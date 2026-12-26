'use client'

import { Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TagInput } from './schema-form'
import type { Catalog } from './types'
import { inputCls, Segmented } from './ui'
import type { VarOpt } from './vars'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export type Rule = { field: string; op: string; value?: unknown }
export type Condition = { match?: 'all' | 'any'; rules: Rule[] }

const NO_VALUE = new Set(['exists', 'not_exists', 'is_true', 'is_false'])
const EXTRA: { tag: string; label: string }[] = [
  { tag: 'wait.timed_out', label: 'The wait ran out without the event' },
  { tag: 'contact.tags', label: 'Tags' },
]

/** Plain-English conditions for branches, filters and trigger filters: "Lead source is Facebook", "Reply contains stop". */
export function ConditionBuilder({ value, onChange, vars, cat, empty = 'No conditions yet: this always matches.', fields }: {
  value: Condition | undefined; onChange: (c: Condition) => void; vars: VarOpt[]; cat: Catalog | null; empty?: string; fields?: { tag: string; label: string }[]
}) {
  const c: Condition = { match: value?.match ?? 'all', rules: value?.rules ?? [] }
  const opts = [...(fields ?? []), ...EXTRA.filter((e) => !(fields ?? []).some((f) => f.tag === e.tag)), ...vars.map((v) => ({ tag: v.tag, label: v.label }))]
  const seen = new Set<string>()
  const options = opts.filter((o) => (seen.has(o.tag) ? false : (seen.add(o.tag), true)))
  const set = (rules: Rule[], match = c.match) => onChange({ match, rules })
  return (
    <div className="flex flex-col gap-2.5">
      {c.rules.length > 1 && (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          Match
          <Segmented value={c.match ?? 'all'} onChange={(m) => set(c.rules, m)} options={[{ value: 'all', label: 'All of these' }, { value: 'any', label: 'Any of these' }]} />
        </div>
      )}
      {c.rules.length === 0 && <p className="text-meta text-muted-foreground">{empty}</p>}
      {c.rules.map((r, i) => {
        const known = options.some((o) => o.tag === r.field)
        return (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-2.5">
            <div className="flex items-center gap-2">
              <NativeSelect
                value={known ? r.field : '__custom'}
                onChange={(e) => set(c.rules.map((x, j) => (j === i ? { ...x, field: e.target.value === '__custom' ? '' : e.target.value } : x)))}
                className={cn(inputCls, 'flex-1')}
              >
                {!r.field && <option value="">Choose a field…</option>}
                {options.map((o) => <option key={o.tag} value={o.tag}>{o.label}</option>)}
                <option value="__custom">Something else…</option>
              </NativeSelect>
              <Button variant="custom" type="button" onClick={() => set(c.rules.filter((_, j) => j !== i))} aria-label="Remove condition" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11">
                <X className="size-4" />
              </Button>
            </div>
            {!known && r.field !== undefined && (
              <Input value={r.field} onChange={(e) => set(c.rules.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)))} placeholder="e.g. trigger.record.body" className={cn(inputCls, 'font-mono text-[13px]')} />
            )}
            <div className="flex items-start gap-2">
              <NativeSelect value={r.op} onChange={(e) => set(c.rules.map((x, j) => (j === i ? { ...x, op: e.target.value } : x)))} className={cn(inputCls, 'w-40 shrink-0')}>
                {(cat?.ops ?? []).map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
              </NativeSelect>
              {!NO_VALUE.has(r.op) && (
                <div className="min-w-0 flex-1">
                  <TagInput value={String(r.value ?? '')} onChange={(v) => set(c.rules.map((x, j) => (j === i ? { ...x, value: v } : x)))} vars={vars} placeholder="Value" />
                </div>
              )}
            </div>
          </div>
        )
      })}
      <Button variant="custom" type="button" onClick={() => set([...c.rules, { field: options[0]?.tag ?? '', op: 'eq', value: '' }])} className="flex items-center gap-1.5 self-start text-[13px] font-medium text-primary hover:underline max-md:min-h-11">
        <Plus className="size-3.5" />
        Add a condition
      </Button>
    </div>
  )
}
