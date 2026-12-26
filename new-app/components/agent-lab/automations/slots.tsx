'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { appsBySlug, useConnected, type AppRow } from './connect'
import type { Template, TemplateSlot } from './types'
import { humanizeApp } from './ui'

/** The default choice for every slot on a template. */
export function slotDefaults(t: Template): Record<string, string> {
  const out: Record<string, string> = {}
  for (const s of t.slots ?? []) out[s.id] = s.default
  return out
}

/**
 * The fill-in choices for a template: one radio-card group per slot. An option
 * whose app is not connected stays selectable but is badged — connecting happens
 * on the Connections page, never here.
 */
export function SlotPicker({ slots, value, onChange }: { slots: TemplateSlot[]; value: Record<string, string>; onChange: (id: string, v: string) => void }) {
  const { isConnected } = useConnected()
  const [names, setNames] = useState<Record<string, AppRow>>({})
  const requiresAll = useMemo(() => [...new Set(slots.flatMap((s) => s.options.flatMap((o) => o.requires ?? [])))], [slots])
  useEffect(() => {
    if (requiresAll.length) void appsBySlug(requiresAll).then((r) => setNames(Object.fromEntries(r.map((a) => [a.slug, a])))).catch(() => {})
  }, [requiresAll.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!slots.length) return null
  return (
    <div className="flex flex-col gap-5">
      {slots.map((s) => (
        <fieldset key={s.id}>
          <legend className="text-sm font-semibold">{s.label}</legend>
          {s.help && <p className="mt-1 text-[13px] text-muted-foreground">{s.help}</p>}
          <div className="mt-2.5 flex flex-col gap-2" role="radiogroup" aria-label={s.label}>
            {s.options.map((o) => {
              const picked = (value[s.id] ?? s.default) === o.value
              const missing = (o.requires ?? []).filter((r) => !isConnected(r))
              return (
                <Button variant="custom"
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  onClick={() => onChange(s.id, o.value)}
                  className={cn(
                    'flex items-start gap-3 rounded-[10px] border px-3.5 py-3 text-left transition-all duration-300 ease-(--ease-out-soft) max-md:min-h-11',
                    picked ? 'border-primary/60 bg-accent/60 shadow-xs' : 'border-border bg-card hover:border-primary/40',
                  )}
                >
                  <span className={cn('mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border', picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-transparent')}>
                    <Check className="size-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {o.label}
                      {missing.length > 0 && <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[11px] font-semibold text-warning-foreground">Not connected</span>}
                    </span>
                    {o.description && <span className="mt-0.5 block text-[13px] text-muted-foreground">{o.description}</span>}
                    {(o.requires ?? []).length > 0 && (
                      <span className="mt-1 block text-meta text-muted-foreground">Needs: {(o.requires ?? []).map((r) => names[r]?.name ?? humanizeApp(r)).join(', ')}</span>
                    )}
                  </span>
                </Button>
              )
            })}
          </div>
        </fieldset>
      ))}
    </div>
  )
}

/**
 * The builder's first-run card for a from-template draft: the template's choices,
 * presented before anything else, because the flow below already runs on them.
 * Applying writes through the same apply-slots path the CLI uses.
 */
export function SlotCard({ template, initial, pending, onApply, onDismiss }: {
  template: Template
  initial: Record<string, string>
  pending: boolean
  onApply: (choices: Record<string, string>) => Promise<void>
  onDismiss: () => void
}) {
  const [choices, setChoices] = useState<Record<string, string>>({ ...slotDefaults(template), ...initial })
  const [busy, setBusy] = useState(false)
  const apply = async (c: Record<string, string>) => {
    setBusy(true)
    try {
      await onApply(c)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="rounded-xl border border-primary/30 bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{pending ? 'A couple of quick choices' : 'Template choices'}</p>
          <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">
            This came from the “{template.name}” template. Everything is already built — the words, the timings, the follow-ups. These choices are the only pieces that are yours to drop in, and the flow below already uses them.
          </p>
        </div>
        <Button variant="custom" type="button" aria-label="Close" onClick={onDismiss} className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11">
          <X className="size-4" />
        </Button>
      </div>
      <div className="mt-4">
        <SlotPicker slots={template.slots ?? []} value={choices} onChange={(id, v) => setChoices((c) => ({ ...c, [id]: v }))} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={() => void apply(choices)} disabled={busy} className="max-md:h-11">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          Use these choices
        </Button>
        {pending && (
          <Button variant="ghost" onClick={() => void apply(slotDefaults(template))} disabled={busy} className="max-md:h-11">
            Keep the defaults
          </Button>
        )}
      </div>
    </div>
  )
}
