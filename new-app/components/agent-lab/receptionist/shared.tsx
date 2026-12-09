'use client'

import { toast } from 'sonner'
import { useEffect, useReducer, useState } from 'react'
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
 * Draft-first config hook — ONE shared store behind every surface.
 *
 * Pages edit a DRAFT (GET/PATCH config/draft). The receptionist keeps
 * answering from the LIVE config (GET config) until the draft is published
 * (POST config/publish). State displays — tiles, assignment, review — read
 * `live`; editing controls read `cfg` (the draft view, draft ?? live).
 * The SSE config.updated event still refreshes the live config.
 *
 * The state lives at module level, not inside any one component. The
 * frame's draft banner, the Overview pill and each page used to hold
 * separate hook instances with separate copies of hasDraft, so a save made
 * through one surface's instance — e.g. a wizard edit reverted back to the
 * live values, which drops the draft server-side — never reached the
 * banner's copy; it stayed up until navigation remounted everything. Now
 * every consumer reads and writes this one store, and patch() updates it
 * from the service's reply, so all surfaces agree in place.
 */
type RtState = {
  cfg: Cfg | null
  live: Cfg | null
  hasDraft: boolean
  draftMeta: { updated_at?: string; updated_by?: string; diff?: any }
  err: string | null
  saving: boolean
}

let rtState: RtState = { cfg: null, live: null, hasDraft: false, draftMeta: {}, err: null, saving: false }
const rtListeners = new Set<() => void>()
let rtLoaded = false
let rtLoadInFlight: Promise<void> | null = null
let rtSseBound = false

function rtSet(partial: Partial<RtState>) {
  rtState = { ...rtState, ...partial }
  rtListeners.forEach((l) => l())
}

async function rtReload() {
  if (rtLoadInFlight) return rtLoadInFlight
  rtLoadInFlight = (async () => {
    try {
      const [liveR, draftR] = await Promise.all([
        rtApi<{ config: Cfg }>('config'),
        rtApi<{ draft: Cfg | null; has_draft: boolean; updated_at?: string; updated_by?: string; diff?: any }>('config/draft').catch(() => null),
      ])
      const partial: Partial<RtState> = { live: liveR.config, err: null }
      if (draftR) {
        partial.hasDraft = Boolean(draftR.has_draft)
        partial.draftMeta = { updated_at: draftR.updated_at, updated_by: draftR.updated_by, diff: draftR.diff }
        partial.cfg = draftR.has_draft && draftR.draft ? draftR.draft : liveR.config
      } else {
        partial.cfg = liveR.config
      }
      rtSet(partial)
      rtLoaded = true
    } catch (e) {
      rtSet({ err: e instanceof Error ? e.message : 'Could not load' })
    } finally {
      rtLoadInFlight = null
    }
  })()
  return rtLoadInFlight
}

function rtEnsureLoaded() {
  if (!rtLoaded) void rtReload()
}

function rtBindSse() {
  if (rtSseBound) return
  rtSseBound = true
  rtEvents((ev) => {
    if (ev.type === 'config.updated' && ev.data?.config) {
      const partial: Partial<RtState> = { live: ev.data.config }
      // A live change (e.g. from chat) becomes the editing view only when
      // there is no local draft that would be clobbered by it.
      if (!rtState.hasDraft) partial.cfg = ev.data.config
      rtSet(partial)
    }
  })
}

async function rtPatch(partial: Cfg, note?: string) {
  rtSet({ saving: true })
  try {
    const r = await rtApi<any>('config/draft', { method: 'PATCH', body: { ...partial, note: note || 'page save', changed_by: 'owner' } })
    const next = r?.draft ?? r?.config
    // The service reports has_draft by DIFFERENCE: an edit that leaves
    // the draft identical to live drops the draft, and the reply says so.
    // Trust it — never assume a save created unpublished changes.
    const nowDraft = Boolean(r?.has_draft)
    const upd: Partial<RtState> = {
      hasDraft: nowDraft,
      draftMeta: nowDraft ? { updated_at: r?.updated_at, updated_by: r?.updated_by, diff: r?.diff } : {},
      err: null,
    }
    if (next) upd.cfg = next
    else if (!nowDraft && rtState.live) upd.cfg = rtState.live
    rtSet(upd)
    toast.success(nowDraft ? 'Saved as draft — not live yet.' : 'Saved — same as your live setup, so there is nothing to publish.')
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not save'
    rtSet({ err: msg })
    toast.error(`Not saved: ${msg}`)
  } finally {
    rtSet({ saving: false })
  }
}

async function rtPublish(note?: string) {
  rtSet({ saving: true })
  try {
    const r = await rtApi<any>('config/publish', { method: 'POST', body: { note: note || 'published from the receptionist pages' } })
    const next = r?.config ?? r?.draft
    const upd: Partial<RtState> = { hasDraft: false, draftMeta: {}, err: null }
    if (next) { upd.live = next; upd.cfg = next }
    rtSet(upd)
    toast.success('Live now. Your receptionist uses this on the next call.')
    return true
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not publish'
    rtSet({ err: msg })
    toast.error(`Not published: ${msg}`)
    return false
  } finally {
    rtSet({ saving: false })
  }
}

async function rtDiscardDraft() {
  rtSet({ saving: true })
  try {
    await rtApi('config/draft', { method: 'DELETE' })
    const upd: Partial<RtState> = { hasDraft: false, draftMeta: {} }
    if (rtState.live) upd.cfg = rtState.live
    rtSet(upd)
    toast.success('Draft discarded. Your receptionist keeps using the live setup.')
  } catch (e) {
    toast.error(`Could not discard: ${e instanceof Error ? e.message : 'failed'}`)
  } finally {
    rtSet({ saving: false })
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
async function rtPatchCallHandling(block: Cfg) {
  rtSet({ saving: true })
  try {
    await rtApi('call-handling', { method: 'PUT', body: block })
    if (rtState.live) rtSet({ live: { ...rtState.live, call_handling: { ...(rtState.live.call_handling || {}), ...block } } })
    if (rtState.hasDraft) {
      const merged = { ...((rtState.cfg?.call_handling as Cfg) || {}), ...block }
      const r = await rtApi<any>('config/draft', { method: 'PATCH', body: { call_handling: merged, note: 'call handling (mirrored from live)', changed_by: 'owner' } })
      const next = r?.draft ?? r?.config
      // The mirror can make the draft identical to live (call handling
      // was its only stale block); the service then drops the draft and
      // reports has_draft false — follow it, or the pages would claim
      // unpublished changes that no longer exist.
      const nowDraft = Boolean(r?.has_draft)
      const upd: Partial<RtState> = { hasDraft: nowDraft, err: null }
      if (next) upd.cfg = next
      else if (!nowDraft && rtState.cfg) upd.cfg = { ...rtState.cfg, call_handling: merged }
      if (!nowDraft) upd.draftMeta = {}
      rtSet(upd)
    } else if (rtState.cfg) {
      rtSet({ cfg: { ...rtState.cfg, call_handling: { ...(rtState.cfg.call_handling || {}), ...block } }, err: null })
    } else {
      rtSet({ err: null })
    }
    toast.success('Call handling updated — it applies on the next call.')
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not save'
    rtSet({ err: msg })
    toast.error(`Not saved: ${msg}`)
  } finally {
    rtSet({ saving: false })
  }
}

export function useReceptionistConfig() {
  const [, forceRender] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    rtListeners.add(forceRender)
    rtBindSse()
    rtEnsureLoaded()
    return () => {
      rtListeners.delete(forceRender)
      // Last receptionist surface unmounted: the next visit loads fresh,
      // exactly as a navigation remount did before the store was shared.
      if (rtListeners.size === 0) rtLoaded = false
    }
  }, [])
  return {
    cfg: rtState.cfg,
    live: rtState.live,
    hasDraft: rtState.hasDraft,
    draftMeta: rtState.draftMeta,
    err: rtState.err,
    saving: rtState.saving,
    patch: rtPatch,
    publish: rtPublish,
    discardDraft: rtDiscardDraft,
    patchCallHandling: rtPatchCallHandling,
    reload: rtReload,
  }
}

/**
 * RC-34: choosing "Send link" saved options.appointments='link' on its own, and the service refuses that without a
 * booking link, so the link field (which only appeared once 'link' was saved) could never be reached. The choice now
 * waits on the page while a link is needed, shows the link field at once, and saves the mode and the link together.
 * Switching to another mode, or a link already being set, saves straight away as before.
 */
export function useApptChoice(cfg: Cfg, patch: (p: Cfg, note?: string) => void) {
  const booking = cfg.booking || {}
  const saved: string = typeof cfg.options?.appointments === 'string' ? cfg.options.appointments : cfg.options?.appointments ? 'live' : 'off'
  const [waitingForLink, setWaitingForLink] = useState(false)
  useEffect(() => { if (saved === 'link') setWaitingForLink(false) }, [saved])
  const mode = waitingForLink ? 'link' : saved
  return {
    mode,
    waitingForLink,
    choose(next: string) {
      if (next === 'link' && saved !== 'link' && !String(booking.booking_link ?? '').trim()) { setWaitingForLink(true); return }
      setWaitingForLink(false)
      patch({ options: { ...cfg.options, appointments: next } })
    },
    saveLink(link: string) {
      if (waitingForLink) {
        if (!link.trim()) return
        patch({ options: { ...cfg.options, appointments: 'link' }, booking: { ...booking, booking_link: link.trim() } })
      } else patch({ booking: { ...booking, booking_link: link } })
    },
  }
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
