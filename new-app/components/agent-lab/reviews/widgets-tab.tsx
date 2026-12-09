'use client'

import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Code2, GalleryHorizontal, LayoutGrid, List, MessageCircle, Plus, Archive } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { rv, useRv } from '@/lib/reviews/client'
import { cn } from '@/lib/utils'
import { CopyButton, Loading, Segmented, Toggle, inputCls } from '../call-tracking/ct-ui'
import { GradientIcon, RvCard, SourceMark, sourceLabel } from './rv-ui'
import type { Widget } from './types'

const KINDS: { value: string; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'carousel', label: 'Carousel', hint: 'A sliding row for your homepage', icon: GalleryHorizontal },
  { value: 'grid', label: 'Wall', hint: 'A grid of reviews for a testimonials page', icon: LayoutGrid },
  { value: 'list', label: 'List', hint: 'Stacked reviews for a sidebar or page', icon: List },
  { value: 'badge', label: 'Rating badge', hint: 'Your star rating in a small pill', icon: BadgeCheck },
  { value: 'floating', label: 'Floating badge', hint: 'Sits in the corner and opens reviews', icon: MessageCircle },
]
const SOURCES = ['google', 'facebook', 'yelp', 'first_party']

function Preview({ w, origin, version }: { w: Widget; origin: string; version: number }) {
  const doc = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:24px;font-family:system-ui;background:${w.config.theme === 'dark' ? '#0b1726' : '#f6f8fb'};min-height:100vh;box-sizing:border-box}</style></head><body><script src="${origin}/rw.js" data-widget="${w.public_key}" data-v="${version}" data-preview="1" async></script></body></html>`
  return <iframe title="Widget preview" srcDoc={doc} className="h-[440px] w-full rounded-xl border border-border bg-surface-raised" sandbox="allow-scripts allow-same-origin allow-popups" />
}

export function WidgetsTab() {
  const { data, reload } = useRv<{ items: Widget[]; script_url: string }>('widgets', ['widget'])
  const [sel, setSel] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  // RV-41: quick changes each saved { ...cfg, ...patch } from the config of the last render, so later saves overwrote
  // earlier ones (lost update). Changes now merge into the newest config (kept here until the server has it) and are
  // saved one after another, in order.
  const pending = useRef<{ id: string; config: Widget['config'] } | null>(null)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const [localCfg, setLocalCfg] = useState<{ id: string; config: Widget['config'] } | null>(null)
  if (!data) return <Loading rows={8} />
  const w = data.items.find((x) => x.id === sel) ?? data.items[0]
  const save = async (body: Partial<Widget>) => {
    if (!w) return
    try { await rv(`widgets/${w.id}`, { method: 'PATCH', body }); await reload(); setVersion((v) => v + 1) } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  const cfg = (w && localCfg?.id === w.id ? localCfg.config : w?.config) ?? {}
  const setCfg = (patch: Partial<Widget['config']>) => {
    if (!w) return
    const base = pending.current?.id === w.id ? pending.current.config : (w.config ?? {})
    const next = { ...base, ...patch } as Widget['config']
    const mine = { id: w.id, config: next }
    pending.current = mine
    setLocalCfg(mine)
    chain.current = chain.current.then(async () => {
      // Each queued save sends the newest merged config, so an older queued one never undoes a newer change.
      const latest = pending.current?.id === mine.id ? pending.current.config : next
      await save({ config: latest })
      if (pending.current === mine) { pending.current = null; setLocalCfg(null) }
    })
  }
  const scriptBase = data.script_url.replace(/\/rw\.js$/, '')
  const embed = w ? `<script src="${data.script_url}" data-widget="${w.public_key}" async></script>` : ''
  return (
    <div className="flex flex-col gap-6">
      <RvCard icon={LayoutGrid} title="Website widgets" description="Show your best reviews on your own website. They update by themselves as new reviews come in."
        actions={<Button size="sm" onClick={async () => { const n = await rv<Widget>('widgets', { method: 'POST', body: { kind: 'grid', name: 'Reviews wall' } }); await reload(); setSel(n.id) }}><Plus className="size-4" />New widget</Button>}>
        <div className="flex flex-wrap gap-2">
          {data.items.map((x) => (
            <button key={x.id} type="button" onClick={() => setSel(x.id)} className={cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors', x.id === w?.id ? 'border-transparent bg-brand-gradient text-white' : 'border-border hover:bg-muted')}>
              {x.name}<span className="ml-1.5 text-xs opacity-70">{x.views} views</span>
            </button>
          ))}
        </div>
      </RvCard>
      {w ? (
        <RvCard icon={Code2} title={<input className="w-full bg-transparent text-section-title outline-none" defaultValue={w.name} key={w.id} onBlur={(e) => e.target.value !== w.name && save({ name: e.target.value })} aria-label="Widget name" />}
          actions={<Button size="sm" variant="ghost" onClick={async () => { await save({ archived: true } as Partial<Widget>); setSel(null) }}><Archive className="size-4" />Archive</Button>}>
          <div className="grid gap-8 lg:grid-cols-[360px_minmax(0,1fr)]">
            <div className="flex flex-col gap-5">
              <div className="grid gap-2">
                {KINDS.map((k) => (
                  <button key={k.value} type="button" onClick={() => save({ kind: k.value })} className={cn('flex items-center gap-3 rounded-xl border p-3 text-left transition-colors', w.kind === k.value ? 'border-primary bg-accent/50 ring-1 ring-primary/30' : 'border-border hover:bg-muted/50')}>
                    <GradientIcon icon={k.icon} size="sm" /><span><span className="block text-sm font-medium">{k.label}</span><span className="block text-xs text-muted-foreground">{k.hint}</span></span>
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
                <label className="flex items-center justify-between gap-3">Lowest rating shown
                  <select className={cn(inputCls, 'h-8 w-auto')} value={cfg.min_rating ?? 0} onChange={(e) => setCfg({ min_rating: Number(e.target.value) })}><option value={0}>All ratings</option>{[3, 4, 5].map((n) => <option key={n} value={n}>{n}+ stars</option>)}</select></label>
                <label className="flex items-center justify-between gap-3">Most reviews shown
                  <input type="number" min={1} max={50} className={cn(inputCls, 'h-8 w-20')} defaultValue={cfg.max ?? 12} onBlur={(e) => setCfg({ max: Number(e.target.value) || 12 })} /></label>
                <div className="flex items-center justify-between gap-3">Only reviews with text<Toggle checked={!!cfg.only_text} onChange={(v) => setCfg({ only_text: v })} label="Only reviews with text" /></div>
                <div className="flex items-center justify-between gap-3">Show rating summary<Toggle checked={cfg.show_badge !== false} onChange={(v) => setCfg({ show_badge: v })} label="Show rating summary" /></div>
                <div className="flex items-center justify-between gap-3">Theme<Segmented label="Theme" value={(cfg.theme as 'light' | 'dark') ?? 'light'} onChange={(v) => setCfg({ theme: v })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div>
                <div>
                  <span className="text-muted-foreground">Sources</span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SOURCES.map((s) => {
                      const on = !(cfg.sources?.length) || cfg.sources.includes(s)
                      return <button key={s} type="button" aria-pressed={on} onClick={() => { const cur = cfg.sources?.length ? cfg.sources : SOURCES; const next = on ? cur.filter((x) => x !== s) : [...cur, s]; setCfg({ sources: next.length === SOURCES.length ? [] : next }) }} className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs', on ? 'border-primary/40 bg-accent/60' : 'border-border text-muted-foreground')}><SourceMark source={s} className="size-4 text-[9px]" />{sourceLabel(s)}</button>
                    })}
                  </div>
                </div>
                {(cfg.min_rating ?? 0) > 1 ? <p className="text-xs leading-relaxed text-muted-foreground">Filtered widgets add “Showing selected reviews · See all reviews” with a link to your full public page, so visitors are never misled about your overall rating (FTC rule on review suppression).</p> : null}
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              {origin ? <Preview w={w} origin={origin} version={version} /> : null}
              <div className="rounded-xl border border-border bg-surface-raised p-4">
                <div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium">Embed code</span><CopyButton text={embed} label="Copy code" /></div>
                <code className="block overflow-x-auto rounded-lg bg-card p-3 font-mono text-xs whitespace-nowrap">{embed}</code>
                <p className="mt-2 text-xs text-muted-foreground">Paste it where the widget should appear: WordPress (Custom HTML block), Wix (Embed code), Squarespace (Code block) or any site. Served from {scriptBase}.</p>
              </div>
            </div>
          </div>
        </RvCard>
      ) : null}
    </div>
  )
}
