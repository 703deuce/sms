'use client'

import { useMemo, useRef, useState } from 'react'
import { Braces, ChevronDown } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { areaCls, inputCls } from './ui'
import type { VarOpt } from './vars'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'

/** A text field where any merge tag from earlier in the automation can be inserted at the cursor. */
export function TagInput({ value, onChange, vars, multiline, placeholder, rows = 3, invalid, mono }: {
  value: string; onChange: (v: string) => void; vars: VarOpt[]; multiline?: boolean; placeholder?: string; rows?: number; invalid?: boolean; mono?: boolean
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const m = new Map<string, VarOpt[]>()
    for (const v of vars) if (!q || v.label.toLowerCase().includes(q.toLowerCase()) || v.tag.toLowerCase().includes(q.toLowerCase())) m.set(v.group, [...(m.get(v.group) ?? []), v])
    return [...m.entries()]
  }, [vars, q])
  const insert = (tag: string) => {
    const el = ref.current
    const text = `{{${tag}}}`
    const a = el?.selectionStart ?? value.length
    const b = el?.selectionEnd ?? value.length
    onChange(value.slice(0, a) + text + value.slice(b))
    setOpen(false)
    setQ('')
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(a + text.length, a + text.length)
    })
  }
  const common = {
    ref: ref as never,
    value,
    placeholder,
    'aria-invalid': invalid || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
  }
  return (
    <div className="relative">
      {multiline ? (
        <Textarea {...common} rows={rows} className={cn(areaCls, 'pr-10', mono && 'font-mono text-[13px]', invalid && 'border-destructive')} />
      ) : (
        <Input {...common} className={cn(inputCls, 'pr-10', mono && 'font-mono text-[13px]', invalid && 'border-destructive')} />
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Insert a value from earlier in this automation"
          title="Insert a value"
          className="absolute top-1 right-1 grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary max-md:size-9"
        >
          <Braces className="size-4" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 gap-0 p-0">
          <div className="border-b border-border p-2">
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search values…" className="border-0 shadow-none dark:bg-transparent py-0 h-8 w-full rounded-md bg-muted/50 px-2.5 text-sm outline-none" />
          </div>
          <div className="max-h-72 overflow-y-auto p-1">
            {groups.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Nothing matches. You can type a tag like {'{{trigger.record.field}}'} yourself.</p>}
            {groups.map(([g, list]) => (
              <div key={g} className="py-1">
                <p className="px-2 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
                {list.map((v) => (
                  <Button variant="custom" key={v.tag} type="button" onClick={() => insert(v.tag)} className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent max-md:min-h-11">
                    <span className="truncate">{v.label}</span>
                    <code className="shrink-0 text-[11px] text-muted-foreground">{v.tag.length > 26 ? `${v.tag.slice(0, 25)}…` : v.tag}</code>
                  </Button>
                ))}
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

type Prop = { type?: string | string[]; title?: string; description?: string; default?: unknown; enum?: unknown[]; items?: Prop; properties?: Record<string, Prop>; required?: string[]; format?: string; maxLength?: number }
export type JsonSchema = { properties?: Record<string, Prop>; required?: string[] }

const primary = (p: Prop) => (Array.isArray(p.type) ? p.type.find((t) => t !== 'null') : p.type) ?? 'string'

function toText(v: unknown, p: Prop): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string') return v
  if (primary(p) === 'array' && Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')) return v.join('\n')
  return typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v)
}

function fromText(text: string, p: Prop): unknown {
  const t = primary(p)
  if (text === '') return undefined
  // Structured values are stored parsed, even when merge tags sit inside them as plain
  // string values — the engines render the tags later, per run.
  if (t === 'object') {
    try { return JSON.parse(text) } catch { return text }
  }
  if (t === 'array' && text.trim().startsWith('[')) {
    try { return JSON.parse(text) } catch { return text }
  }
  if (/\{\{/.test(text)) return text
  if (t === 'integer' || t === 'number') {
    const n = Number(text)
    return Number.isFinite(n) ? n : text
  }
  if (t === 'array') {
    const it = primary(p.items ?? {})
    const parts = text.split(/\n|,/).map((x) => x.trim()).filter(Boolean)
    return it === 'integer' || it === 'number' ? parts.map(Number) : parts
  }
  return text
}

function problem(v: unknown, p: Prop, required: boolean): string | null {
  if (required && (v === undefined || v === '' || (Array.isArray(v) && !v.length))) return 'Required'
  const t = primary(p)
  if (typeof v === 'string' && !/\{\{/.test(v)) {
    if ((t === 'integer' || t === 'number') && v !== '') return 'Use a number'
    if (t === 'object' && v) return 'Use valid JSON, like {"key": "value"}'
    if (t === 'array' && v.trim().startsWith('[')) return 'Use valid JSON'
  }
  return null
}

/**
 * ONE schema-driven form for every Composio action and trigger. It reads the tool's JSON schema (from Composio), so no connector
 * has its own form: required fields first, the rest folded away, every field accepts merge tags from earlier steps.
 */
export function SchemaForm({ schema, value, onChange, vars, showErrors, skip = [] }: {
  schema: JsonSchema | null | undefined; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; vars: VarOpt[]; showErrors?: boolean; skip?: string[]
}) {
  const [more, setMore] = useState(false)
  const props = Object.entries(schema?.properties ?? {}).filter(([k]) => !skip.includes(k))
  const req = new Set(schema?.required ?? [])
  const required = props.filter(([k]) => req.has(k))
  const optional = props.filter(([k]) => !req.has(k))
  const set = (k: string, v: unknown) => {
    const next = { ...value }
    if (v === undefined) delete next[k]
    else next[k] = v
    onChange(next)
  }
  const field = ([k, p]: [string, Prop]) => {
    const isReq = req.has(k)
    const v = value[k]
    const err = showErrors ? problem(v, p, isReq) : null
    const label = p.title || k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
    const t = primary(p)
    let control: React.ReactNode
    if (p.enum?.length) {
      control = (
        <NativeSelect value={String(v ?? '')} onChange={(e) => set(k, e.target.value === '' ? undefined : p.enum!.find((x) => String(x) === e.target.value))} className={cn(inputCls, 'pr-8')}>
          <option value="">{isReq ? 'Choose…' : 'Not set'}</option>
          {p.enum.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
        </NativeSelect>
      )
    } else if (t === 'boolean') {
      control = (
        <div className="flex h-9 items-center gap-2">
          <Switch checked={v === true} onCheckedChange={(c) => set(k, c)} />
          <span className="text-sm text-muted-foreground">{v === true ? 'Yes' : 'No'}</span>
        </div>
      )
    } else if (t === 'object' && p.properties) {
      const sub = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
      control = (
        <div className="rounded-lg border border-border p-3">
          <SchemaForm schema={{ properties: p.properties, required: p.required }} value={sub} onChange={(nv) => set(k, Object.keys(nv).length ? nv : undefined)} vars={vars} showErrors={showErrors} />
        </div>
      )
    } else if (t === 'array' && p.items && primary(p.items) === 'object' && p.items.properties) {
      const rows = (Array.isArray(v) ? v : []) as Record<string, unknown>[]
      const itemSchema: JsonSchema = { properties: p.items.properties, required: p.items.required }
      control = (
        <div className="flex flex-col gap-2">
          {rows.map((row, i) => (
            <div key={i} className="rounded-lg border border-border p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-meta text-muted-foreground">Item {i + 1}</span>
                <Button variant="custom" type="button" onClick={() => set(k, rows.filter((_, j) => j !== i))} className="text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11">Remove</Button>
              </div>
              <SchemaForm schema={itemSchema} value={row && typeof row === 'object' ? row : {}} onChange={(nv) => set(k, rows.map((r, j) => (j === i ? nv : r)))} vars={vars} showErrors={showErrors} />
            </div>
          ))}
          <Button variant="custom" type="button" onClick={() => set(k, [...rows, {}])} className="self-start text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11">+ Add item</Button>
        </div>
      )
    } else {
      const multi = t === 'array' || t === 'object' || (p.maxLength ?? 0) > 200 || /body|message|text|content|description|prompt|note|html/i.test(k)
      control = (
        <TagInput
          value={toText(v, p)}
          onChange={(x) => set(k, fromText(x, p))}
          vars={vars}
          multiline={multi}
          rows={t === 'object' || t === 'array' ? 4 : 3}
          mono={t === 'object' || (t === 'array' && typeof v !== 'string' && !!v)}
          placeholder={t === 'array' ? 'One per line' : t === 'object' ? '{ }' : p.default !== undefined ? String(p.default) : undefined}
          invalid={!!err}
        />
      )
    }
    return (
      <div key={k} className="flex flex-col gap-1.5">
        <span className="flex items-baseline gap-1.5 text-[13px] font-medium">
          {label}
          {isReq && <span className="text-meta font-normal text-muted-foreground">required</span>}
        </span>
        {control}
        {err ? <span className="text-meta text-destructive">{err}</span> : p.description ? <span className="line-clamp-3 text-meta text-muted-foreground">{p.description}</span> : null}
      </div>
    )
  }
  if (!props.length) return <p className="text-sm text-muted-foreground">This one needs nothing else.</p>
  return (
    <div className="flex flex-col gap-4">
      {required.map(field)}
      {optional.length > 0 && (
        <>
          <Button variant="custom" type="button" onClick={() => setMore((m) => !m)} className="flex items-center gap-1.5 self-start text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11">
            <ChevronDown className={cn('size-4 transition-transform', more && 'rotate-180')} />
            {more ? 'Hide' : 'Show'} {optional.length} optional {optional.length === 1 ? 'field' : 'fields'}
          </Button>
          {(more || required.length === 0) && optional.map(field)}
        </>
      )}
    </div>
  )
}

export function missingRequired(schema: JsonSchema | null | undefined, value: Record<string, unknown>): string[] {
  const out: string[] = []
  for (const k of schema?.required ?? []) {
    const v = value[k]
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) out.push(k)
  }
  return out
}
