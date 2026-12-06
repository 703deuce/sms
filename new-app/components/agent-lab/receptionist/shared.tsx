'use client'

import { toast } from 'sonner'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { rtApi, rtEvents } from '@/lib/agent-lab/receptionist-api'

export type Cfg = Record<string, any>
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export const DAY_LABEL: Record<(typeof DAYS)[number], string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

export function fmtPhone(n?: string | null) {
  if (!n) return '—'
  const d = String(n).replace(/\D/g, '')
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  if (ten.length === 10) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
  return String(n)
}

export function useReceptionistConfig() {
  const [cfg, setCfg] = useState<Cfg | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const reload = useCallback(() => rtApi<{ config: Cfg }>('config').then((r) => { setCfg(r.config); setErr(null) }).catch((e) => setErr(e.message)), [])
  useEffect(() => { reload() }, [reload])
  useEffect(() => rtEvents((ev) => { if (ev.type === 'config.updated' && ev.data?.config) setCfg(ev.data.config) }), [])
  async function patch(partial: Cfg, note?: string) {
    setSaving(true)
    try {
      const r = await rtApi<{ config: Cfg }>('config', { method: 'PATCH', body: { ...partial, note: note || 'page save', changed_by: 'owner' } })
      setCfg(r.config)
      setErr(null)
      // Page and chat write the same phone config file, which the live receptionist reads at the start of every call: nothing else to push.
      toast.success('Updated, live now. Your receptionist uses this on the next call.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save'
      setErr(msg)
      toast.error(`Not saved: ${msg}`)
    } finally {
      setSaving(false)
    }
  }
  return { cfg, err, saving, patch, reload }
}

export function Field({ value, onSave, multiline, placeholder }: { value?: string; onSave: (v: string) => void; multiline?: boolean; placeholder?: string }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => { setV(value ?? '') }, [value])
  const cls = 'w-full rounded-md border border-border bg-background px-3 py-2.5 text-[15px] outline-none focus:border-primary'
  if (multiline) {
    return <textarea className={cn(cls, 'min-h-28 resize-y')} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? '')) onSave(v) }} />
  }
  return <input className={cls} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? '')) onSave(v) }} />
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-md border border-border p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} className={cn('rounded-[5px] px-2.5 py-1 text-[13px]', value === o.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Status({ err, saving }: { err?: string | null; saving?: boolean }) {
  if (!err && !saving) return null
  return (
    <p className={cn('mb-4 text-sm', err ? 'text-destructive' : 'text-muted-foreground')}>
      {err || 'Saving…'}
    </p>
  )
}

export { Button }
