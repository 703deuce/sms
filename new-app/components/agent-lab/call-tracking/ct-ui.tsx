'use client'

import { useState } from 'react'
import { Check, Copy, Globe, MapPin, Megaphone, Newspaper, PhoneCall, Radio, Search, Share2, Store, Link2, MousePointerClick, HelpCircle, type LucideIcon } from 'lucide-react'
import { copyText } from '@/lib/copy'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { channelLabel } from '@/lib/calltrack/format'

export const inputCls =
  'h-11 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-primary focus:shadow-glow placeholder:text-muted-foreground max-md:h-11'
export const selectCls = inputCls
export const textareaCls =
  'min-h-20 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary focus:shadow-glow placeholder:text-muted-foreground'

const CHANNEL_ICON: Record<string, LucideIcon> = {
  google_ads: MousePointerClick, gbp: Store, meta: Megaphone, organic: Search, referral: Link2, direct: Globe, social: Share2,
  print: Newspaper, radio_tv: Radio, directory: MapPin, other: HelpCircle, other_paid: Megaphone, campaign: Megaphone,
}

export function ChannelMark({ channel, className }: { channel: string | null | undefined; className?: string }) {
  const Icon = (channel && CHANNEL_ICON[channel]) || PhoneCall
  return <Icon className={cn('size-3.5 shrink-0 text-muted-foreground', className)} aria-hidden />
}

export function ChannelChip({ channel, label }: { channel: string | null | undefined; label?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <ChannelMark channel={channel} />
      <span className="truncate">{label || channelLabel(channel) || 'Unknown'}</span>
    </span>
  )
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'primary'
const TONE: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/15 text-warning-foreground',
  danger: 'bg-destructive/10 text-destructive',
  primary: 'bg-primary/10 text-primary',
}
export function Chip({ tone = 'neutral', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium leading-none whitespace-nowrap', TONE[tone], className)}>{children}</span>
}

export function statusTone(s: string): Tone {
  if (s === 'answered' || s === 'completed' || s === 'uploaded') return 'success'
  if (s === 'missed' || s === 'failed') return 'danger'
  if (s === 'voicemail' || s === 'pending' || s === 'queued' || s === 'validated' || s === 'skipped') return 'warning'
  if (s === 'in_progress' || s === 'ringing') return 'primary'
  return 'neutral'
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-[var(--radius-control)] bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded-[calc(var(--radius-control)-2px)] px-3 text-sm font-medium transition-colors duration-300 ease-(--ease-out-soft) max-md:min-h-11',
            value === o.value ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A full-width settings card: title and description on top, then divided rows. */
export function SettingsCard({ title, description, actions, children }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-card">
      <header className="flex items-start justify-between gap-4 border-b border-border/70 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className="divide-y divide-border/70">{children}</div>
    </section>
  )
}

export function SettingRow({ label, hint, children, stack }: { label: string; hint?: React.ReactNode; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={cn('flex gap-4 px-5 py-4', stack ? 'flex-col' : 'flex-col md:flex-row md:items-center md:justify-between')}>
      <div className="min-w-0 md:max-w-md">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <div className={cn('flex shrink-0 items-center gap-2', stack ? 'w-full' : 'md:w-72 md:justify-end')}>{children}</div>
    </div>
  )
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <span className="inline-flex min-h-11 items-center md:min-h-0">
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />
    </span>
  )
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        // R-CLIP: shared helper shows "Copied" only when the copy really happened, and "Could not copy" otherwise
        // (a refused clipboard used to leave this button silent).
        void copyText(text).then((ok) => {
          if (!ok) return
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        })
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-background px-2.5 text-xs font-medium hover:bg-muted max-md:min-h-11"
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      {done ? 'Copied' : label}
    </button>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function Delta({ now, prev, invert }: { now: number; prev: number; invert?: boolean }) {
  if (!prev && !now) return <span className="text-xs text-muted-foreground">No change</span>
  if (!prev) return <span className="text-xs text-muted-foreground">New</span>
  const d = ((now - prev) / prev) * 100
  if (Math.abs(d) < 1) return <span className="text-xs text-muted-foreground">Flat</span>
  const good = invert ? d < 0 : d > 0
  return (
    <span className={cn('text-xs font-medium tabular', good ? 'text-success' : 'text-destructive')}>
      {d > 0 ? '+' : '−'}{Math.abs(d) > 999 ? '999+' : Math.abs(Math.round(d))}%
    </span>
  )
}

export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-shimmer h-12 rounded-lg" />
      ))}
    </div>
  )
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null
}
