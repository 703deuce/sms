'use client'

import { toast } from 'sonner'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { rtApi, rtEvents } from '@/lib/agent-lab/receptionist-api'

export type Cfg = Record<string, any>
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export const DAY_LABEL: Record<(typeof DAYS)[number], string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

export const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Chinese', 'Japanese', 'Korean', 'Hindi'] as const

export function fmtPhone(n?: string | null) {
  if (!n) return '—'
  const d = String(n).replace(/\D/g, '')
  const ten = d.length === 11 && d.startsWith('1') ? d.slice(1) : d
  if (ten.length === 10) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`
  return String(n)
}

/** "2 min ago" / "just now" for cached-check timestamps. */
export function relTime(iso?: string | null) {
  if (!iso) return 'not checked yet'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'not checked yet'
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  return `${Math.round(h / 24)} days ago`
}

export type BookingHealth = {
  checked_at?: string
  items: Record<string, { ok: boolean; detail?: string }>
}

export const TOOLKIT_LABEL: Record<string, string> = {
  microsoft: 'Microsoft 365',
  googlecalendar: 'Google Calendar',
  outlook: 'Outlook',
  cal: 'Transovo Calendar',
}

/**
 * Draft-first config hook.
 *
 * Pages edit a DRAFT (GET/PATCH config/draft). The receptionist keeps
 * answering from the LIVE config (GET config) until the draft is published
 * (POST config/publish). State displays — tiles, assignment, review — read
 * `live`; editing controls read `cfg` (the draft view, draft ?? live).
 * The SSE config.updated event still refreshes the live config.
 */
export function useReceptionistConfig() {
  const [cfg, setCfg] = useState<Cfg | null>(null)
  const [live, setLive] = useState<Cfg | null>(null)
  const [hasDraft, setHasDraft] = useState(false)
  const [draftMeta, setDraftMeta] = useState<{ updated_at?: string; updated_by?: string; diff?: any }>({})
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const hasDraftRef = useRef(false)
  hasDraftRef.current = hasDraft

  const reload = useCallback(async () => {
    try {
      const [liveR, draftR] = await Promise.all([
        rtApi<{ config: Cfg }>('config'),
        rtApi<{ draft: Cfg | null; has_draft: boolean; updated_at?: string; updated_by?: string; diff?: any }>('config/draft').catch(() => null),
      ])
      setLive(liveR.config)
      if (draftR) {
        setHasDraft(Boolean(draftR.has_draft))
        setDraftMeta({ updated_at: draftR.updated_at, updated_by: draftR.updated_by, diff: draftR.diff })
        setCfg(draftR.has_draft && draftR.draft ? draftR.draft : liveR.config)
      } else {
        setCfg(liveR.config)
      }
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load')
    }
  }, [])
  useEffect(() => { reload() }, [reload])
  useEffect(() => rtEvents((ev) => {
    if (ev.type === 'config.updated' && ev.data?.config) {
      setLive(ev.data.config)
      // A live change (e.g. from chat) becomes the editing view only when
      // there is no local draft that would be clobbered by it.
      if (!hasDraftRef.current) setCfg(ev.data.config)
    }
  }), [])

  async function patch(partial: Cfg, note?: string) {
    setSaving(true)
    try {
      const r = await rtApi<any>('config/draft', { method: 'PATCH', body: { ...partial, note: note || 'page save', changed_by: 'owner' } })
      const next = r?.draft ?? r?.config
      if (next) setCfg(next)
      // The service reports has_draft by DIFFERENCE: an edit that leaves
      // the draft identical to live drops the draft, and the reply says so.
      // Trust it — never assume a save created unpublished changes.
      const nowDraft = Boolean(r?.has_draft)
      setHasDraft(nowDraft)
      setDraftMeta(nowDraft ? { updated_at: r?.updated_at, updated_by: r?.updated_by, diff: r?.diff } : {})
      if (!nowDraft && !next && live) setCfg(live)
      setErr(null)
      toast.success(nowDraft ? 'Saved as draft — not live yet.' : 'Saved — same as your live setup, so there is nothing to publish.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save'
      setErr(msg)
      toast.error(`Not saved: ${msg}`)
    } finally {
      setSaving(false)
    }
  }

  async function publish(note?: string) {
    setSaving(true)
    try {
      const r = await rtApi<any>('config/publish', { method: 'POST', body: { note: note || 'published from the receptionist pages' } })
      const next = r?.config ?? r?.draft
      if (next) { setLive(next); setCfg(next) }
      setHasDraft(false)
      setDraftMeta({})
      setErr(null)
      toast.success('Live now. Your receptionist uses this on the next call.')
      return true
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not publish'
      setErr(msg)
      toast.error(`Not published: ${msg}`)
      return false
    } finally {
      setSaving(false)
    }
  }

  async function discardDraft() {
    setSaving(true)
    try {
      await rtApi('config/draft', { method: 'DELETE' })
      setHasDraft(false)
      setDraftMeta({})
      if (live) setCfg(live)
      toast.success('Draft discarded. Your receptionist keeps using the live setup.')
    } catch (e) {
      toast.error(`Could not discard: ${e instanceof Error ? e.message : 'failed'}`)
    } finally {
      setSaving(false)
    }
  }

  /**
   * Call handling is the one LIVE-direct surface: PUT call-handling writes
   * the live config immediately (it takes effect on the next call) and is
   * NOT part of the draft. Draft/live subtlety: if a draft exists that was
   * seeded from an older live config, publishing it later would silently
   * revert a call-handling change, because publish replaces live wholesale.
   * So after a call-handling PUT we also PATCH the same call_handling block
   * into the draft when one exists, keeping the two in step.
   */
  async function patchCallHandling(block: Cfg) {
    setSaving(true)
    try {
      await rtApi('call-handling', { method: 'PUT', body: block })
      setLive((prev) => (prev ? { ...prev, call_handling: { ...(prev.call_handling || {}), ...block } } : prev))
      if (hasDraftRef.current) {
        const merged = { ...((cfg?.call_handling as Cfg) || {}), ...block }
        const r = await rtApi<any>('config/draft', { method: 'PATCH', body: { call_handling: merged, note: 'call handling (mirrored from live)', changed_by: 'owner' } })
        const next = r?.draft ?? r?.config
        if (next) setCfg(next)
        // The mirror can make the draft identical to live (call handling
        // was its only stale block); the service then drops the draft and
        // reports has_draft false — follow it, or the pages would claim
        // unpublished changes that no longer exist.
        const nowDraft = Boolean(r?.has_draft)
        setHasDraft(nowDraft)
        if (!nowDraft) {
          setDraftMeta({})
          if (!next) setCfg((prev) => (prev ? { ...prev, call_handling: merged } : prev))
        }
      } else {
        setCfg((prev) => (prev ? { ...prev, call_handling: { ...(prev.call_handling || {}), ...block } } : prev))
      }
      setErr(null)
      toast.success('Call handling updated — it applies on the next call.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save'
      setErr(msg)
      toast.error(`Not saved: ${msg}`)
    } finally {
      setSaving(false)
    }
  }

  return { cfg, live, hasDraft, draftMeta, err, saving, patch, publish, discardDraft, patchCallHandling, reload }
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
