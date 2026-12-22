'use client'

/**
 * Design & Visual Inspector panel:
 * - Theme Variables (:root CSS variables with instant live preview + direct source commit)
 * - Direct Visual Editor (P1 #1): Image / Pixabay stock photo swapper & Link / Button URL editor
 * - Per-Element Style & Section Inspector (P1 #2): spacing, text/bg color, alignment, section move up/down, hide & delete
 */
import { ArrowDown, ArrowUp, EyeOff, Image as ImageIcon, Link2, Move, Palette, Save, Search, Sliders, Trash2, Type } from 'lucide-react'
import { HarborPulseDot, HarborShimmer } from '../harbor-ui'
import { LayoutNudgeToolbar } from '../panels/layout-nudge-toolbar'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DESIGN_COLOR, FONT_CHOICES, isFontVar } from '@/lib/agent-lab/builder-code'
import type { SelectedElement, VisualEditPatchPayload } from '@/lib/agent-lab/preview-bridge'
import { codeAction } from './api'
import { quickOutcome, type QuickEditAnswer } from './quick-edit'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type ThemeVar = { name: string; value: string; file: string }

type StockPhoto = { id: string; title: string; url: string; thumbnail: string; creator: string; source: string }

/**
 * One quick-edit call that keeps the HTTP status + body (codeAction throws both away). The quick-edit contract
 * (quick-edit.tsx, tested): 200 + {ok, id} = applied; 200 + {ok:false, fallback} = NOT applied — the model chose
 * the agent; 423/busy = the agent is working. Callers must read the outcome with quickOutcome and may only claim
 * a save on 'applied'.
 */
async function quickEditCall(chat: string, body: Record<string, unknown>): Promise<{ status: number; body: QuickEditAnswer }> {
  const res = await fetch('/api/agent-lab/builder/changes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat, op: 'quick-edit', ...body }),
  })
  return { status: res.status, body: (await res.json().catch(() => ({}))) as QuickEditAnswer }
}

export function DesignPanel({
  chat,
  app,
  rev = 0,
  running,
  selected = [],
  onLive,
  onDirectImageSwap,
  viewport = 'desktop',
  onVisualLayoutEdit,
  onSaved,
  onAskAgent,
  onEditText,
}: {
  chat: string
  app: string | null
  rev?: number
  running: boolean
  selected?: SelectedElement[]
  viewport?: 'desktop' | 'tablet' | 'mobile'
  onLive: (name: string, value: string) => void
  onDirectImageSwap?: (selector: string | null, url: string, alt: string) => void
  onVisualLayoutEdit?: (patch: VisualEditPatchPayload) => void
  onSaved: () => void
  onAskAgent?: (prompt: string) => void
  /** Switch the preview into click-to-edit text mode (the same mode the "Edit text" toolbar toggle enters). */
  onEditText?: () => void
}) {
  const [tab, setTab] = useState<'theme' | 'element' | 'layout'>(selected.length > 0 ? 'element' : 'theme')
  const [vars, setVars] = useState<ThemeVar[] | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // P1 #1 & #2: Selected element visual controls
  const activeEl = selected[0] ?? null
  const [imgUrl, setImgUrl] = useState('')
  const [stockQuery, setStockQuery] = useState('')
  const [stockResults, setStockResults] = useState<StockPhoto[]>([])
  const [stockBusy, setStockBusy] = useState(false)
  const [stockErr, setStockErr] = useState<string | null>(null)
  const [stockSearched, setStockSearched] = useState(false)

  const searchStock = async (q: string) => {
    const clean = q.trim()
    if (!clean) return
    setStockBusy(true)
    setStockErr(null)
    setStockSearched(true)
    try {
      const r = await fetch(`/api/agent-lab/builder/stock-photos?q=${encodeURIComponent(clean)}`, { cache: 'no-store' })
      const d = (await r.json().catch(() => null)) as { photos?: StockPhoto[]; error?: string } | null
      if (!r.ok) {
        setStockErr(d?.error || 'Could not search stock photos right now.')
        setStockResults([])
      } else {
        setStockResults(d?.photos ?? [])
      }
    } catch {
      setStockErr('Could not search stock photos right now.')
      setStockResults([])
    } finally {
      setStockBusy(false)
    }
  }

  const swapImageDirect = async (url: string, alt = '') => {
    if (!app || running || !url.trim()) return
    const cleanUrl = url.trim()
    setElBusy(true)
    setElMsg(null)
    // 1. Instant live preview swap via bridge (preview only — not a save)
    onDirectImageSwap?.(activeEl?.selector ?? null, cleanUrl, alt)
    // 2. Direct source patch via quick-edit (no full LLM chat turn). The full element goes with the call — a bare
    // selector cannot be resolved to a source location — and the message follows the real outcome.
    if (!activeEl) {
      setElMsg('Preview updated — select the image in the preview to save the change to source')
      setElBusy(false)
      return
    }
    const instruction = `Directly update the image src attribute to "${cleanUrl}"${alt ? ` and alt attribute to "${alt}"` : ''} without changing layout.`
    try {
      const r = await quickEditCall(chat, { app, element: activeEl, instruction })
      const outcome = quickOutcome(r.status, r.body)
      if (outcome.kind === 'applied') {
        setElMsg('Image updated directly in source')
        onSaved()
      } else if (outcome.kind === 'agent') {
        if (onAskAgent) {
          onAskAgent(`Update the image (${activeEl.selector}) src to "${cleanUrl}"${alt ? ` and alt to "${alt}"` : ''}`)
          setElMsg('Preview updated — the source change was sent to the Builder agent')
        } else {
          setElMsg('Preview updated — ask the Builder agent to save this image change to source')
        }
      } else {
        setElMsg(outcome.message)
      }
    } catch {
      setElMsg('Preview updated — the source save did not go through. Try again.')
    } finally {
      setElBusy(false)
    }
  }
  const [linkHref, setLinkHref] = useState('')
  const [linkLabel, setLinkLabel] = useState('')
  const [elColor, setElColor] = useState('#111827')
  const [elBg, setElBg] = useState('#ffffff')
  const [elPadding, setElPadding] = useState('')
  const [elAlign, setElAlign] = useState<'left' | 'center' | 'right' | ''>('')
  const [elBusy, setElBusy] = useState(false)
  const [elMsg, setElMsg] = useState<string | null>(null)

  useEffect(() => {
    if (selected.length > 0) setTab('element')
  }, [selected.length])

  const dirty = Object.keys(draft).length > 0
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const shown = useRef<string | null>(null)

  useEffect(() => {
    if (!app) return
    const key = `${chat}|${app}`
    if (shown.current === key && dirtyRef.current) return
    let live = true
    if (shown.current !== key) setVars(null)
    shown.current = key
    setErr(null)
    codeAction<{ vars: ThemeVar[] }>(chat, 'theme', { app })
      .then((d) => live && setVars(d.vars))
      .catch((e) => live && (setErr(e instanceof Error ? e.message : String(e)), setVars([])))
    return () => {
      live = false
    }
  }, [chat, app, rev])

  const applyElementChange = async (instruction: string) => {
    if (!app || running) return
    // No element selected: there is nothing to write the change against. Say so instead of posting a change
    // against 'body' and claiming it saved.
    if (!activeEl) {
      setElMsg('Select an element in the preview first — then this change can be saved to source.')
      return
    }
    setElBusy(true)
    setElMsg(null)
    const targetDesc = `${activeEl.tag} (${activeEl.selector})${activeEl.text ? ` "${activeEl.text.slice(0, 40)}"` : ''}`
    try {
      // Same payload as the composer's quick edit: the full element (its source location rides along). The old
      // bare `selector` string could not be resolved to a file, so the launcher declined — and the panel still
      // printed "Saved to source", because a decline is HTTP 200 + {ok:false, fallback}, not an error.
      const r = await quickEditCall(chat, { app, element: activeEl, instruction: `On ${targetDesc}: ${instruction}` })
      const outcome = quickOutcome(r.status, r.body)
      if (outcome.kind === 'applied') {
        setElMsg('Saved to source')
        onSaved()
      } else if (outcome.kind === 'agent') {
        // The quick edit declined (or the agent is working): the same instruction goes to the agent as a real
        // chat turn, and the message says that — it does not claim a save that did not happen.
        if (onAskAgent) {
          onAskAgent(`Update ${targetDesc}: ${instruction}`)
          setElMsg('That change needs the Builder agent — sent to the chat')
        } else {
          setElMsg('That change needs the Builder agent — ask in the chat')
        }
      } else {
        setElMsg(outcome.message)
      }
    } catch {
      setElMsg('Could not reach the editor service — nothing was saved. Try again.')
    } finally {
      setElBusy(false)
    }
  }

  if (!app) return <p className="p-6 text-sm text-muted-foreground">The design settings show here once the first version is live.</p>

  const set = (name: string, value: string) => {
    setDraft((d) => ({ ...d, [name]: value }))
    onLive(name, value)
  }
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await codeAction(chat, 'theme', { app, set: draft })
      setVars((v) => v?.map((x) => (draft[x.name] ? { ...x, value: draft[x.name] } : x)) ?? v)
      setDraft({})
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }



  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 text-sm" data-builder="design">
      <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="tablist">
        <Button variant="ghost" size="sm"
          type="button"
          role="tab"
          aria-selected={tab === 'theme'}
          onClick={() => setTab('theme')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors max-md:min-h-11 ${tab === 'theme' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
          data-design-tab="theme"
        >
          <Palette className="size-3.5" /> Theme
        </Button>
        <Button variant="ghost" size="sm"
          type="button"
          role="tab"
          aria-selected={tab === 'element'}
          onClick={() => setTab('element')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors max-md:min-h-11 ${tab === 'element' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
          data-design-tab="element"
        >
          <Sliders className="size-3.5" /> Inspector
        </Button>
        <Button variant="ghost" size="sm"
          type="button"
          role="tab"
          aria-selected={tab === 'layout'}
          onClick={() => setTab('layout')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors max-md:min-h-11 ${tab === 'layout' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
          data-design-tab="layout"
        >
          <Move className="size-3.5" /> Layout
        </Button>
      </div>

      {onEditText ? (
        <Button variant="outline" size="sm"
          type="button"
          onClick={onEditText}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium max-md:min-h-11"
          data-design-edit-text
        >
          <Type className="size-3.5" /> Edit text in the preview
        </Button>
      ) : null}

      {tab === 'layout' ? (
        <LayoutNudgeToolbar
          chat={chat}
          app={app}
          activeEl={activeEl}
          viewport={viewport}
          running={running}
          onApplyLive={onVisualLayoutEdit}
          onSaved={onSaved}
        />
      ) : tab === 'theme' ? (
        !vars ? (
          <div className="space-y-2.5 p-2" aria-label="Reading theme"><div className="flex items-center gap-2 text-xs font-medium text-slate-600"><HarborPulseDot />Reading theme tokens…</div><HarborShimmer className="h-8 w-full rounded-lg" /><HarborShimmer className="h-20 w-full rounded-lg" /></div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Palette className="size-4 text-primary" />
              <h2 className="font-medium">Theme variables</h2>
            </div>
            {!vars.length ? (
              <p className="text-xs text-muted-foreground">{err ?? 'No CSS theme variables yet — use the Inspector tab to edit element styles, images, links, or sections directly.'}</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {vars.map((v) => {
                  const value = draft[v.name] ?? v.value
                  const label = v.name.replace(/^--/, '').replace(/[-_]/g, ' ')
                  return (
                    <li key={v.name} className="flex items-center gap-3 px-3 py-2" data-var={v.name}>
                      <span className="min-w-0 flex-1 truncate capitalize">{label}</span>
                      {DESIGN_COLOR.test(value) ? (
                        <>
                          <input type="color" value={value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value.slice(0, 7)} onChange={(e) => set(v.name, e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent" aria-label={label} />
                          <code className="w-20 text-xs text-muted-foreground">{value}</code>
                        </>
                      ) : isFontVar(v.name) ? (
                        <Select value={value} onValueChange={(val) => { if (val !== null) set(v.name, val) }}>
                          <SelectTrigger size="sm" aria-label={label} className="h-8 max-w-56 px-2 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[value, ...FONT_CHOICES.filter((f) => f !== value)].map((f) => (
                              <SelectItem key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input value={value} onChange={(e) => set(v.name, e.target.value)} className="h-8 w-32 rounded-md border border-border bg-background px-2 text-xs" aria-label={label} />
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {err && vars.length ? <p className="text-xs text-destructive">{err}</p> : null}
            {vars.length ? (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void save()} disabled={!dirty || busy || running} title={running ? 'Wait for the agent to finish' : undefined} data-design-save>
                  {busy ? <HarborPulseDot /> : <Save className="size-4" />} Save design
                </Button>
                {dirty ? <Button size="sm" variant="ghost" onClick={() => { for (const v of vars) if (draft[v.name]) onLive(v.name, v.value); setDraft({}) }}>Reset</Button> : null}
              </div>
            ) : null}
          </>
        )
      ) : (
        <div className="space-y-4" data-builder="element-inspector">
          <div className="rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
            {activeEl ? (
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-foreground">{activeEl.tag} · {activeEl.selector}</span>
              </div>
            ) : (
              <span className="text-muted-foreground">Tip: Click the crosshair icon in the chat bar to target a specific element, or apply edits below directly.</span>
            )}
          </div>

          {/* Direct Image & Live Stock Photo Swapper (FE-16) */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="image-swapper">
            <div className="flex items-center gap-1.5 text-xs font-medium"><ImageIcon className="size-3.5 text-primary" /> Swap Image / Live Stock Search</div>
            <div className="flex gap-1.5">
              <Input
                type="url"
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="Paste image URL…"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
              />
              <Button size="sm" className="h-8 px-2.5 text-xs" disabled={!imgUrl.trim() || elBusy || running} onClick={() => void swapImageDirect(imgUrl)}>
                Apply
              </Button>
            </div>
            <form
              className="flex gap-1.5"
              onSubmit={(e) => { e.preventDefault(); void searchStock(stockQuery) }}
            >
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
                <Input
                  type="text"
                  value={stockQuery}
                  onChange={(e) => setStockQuery(e.target.value)}
                  placeholder="Search live stock photos (e.g. architecture, clinic)…"
                  className="h-7 w-full rounded-md border border-border bg-background pl-7 pr-2 text-xs"
                  data-inspector="stock-search-input"
                />
              </div>
              <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={stockBusy || !stockQuery.trim()} data-inspector="stock-search-btn">
                {stockBusy ? 'Searching…' : 'Search'}
              </Button>
            </form>
            {stockErr ? <p className="text-[11px] text-destructive">{stockErr}</p> : null}
            {stockResults.length > 0 ? (
              <div className="grid grid-cols-3 gap-1.5" data-inspector="stock-results">
                {stockResults.map((s) => (
                  <Button variant="ghost"
                    key={s.id}
                    type="button"
                    disabled={elBusy || running}
                    onClick={() => { setImgUrl(s.url); void swapImageDirect(s.url, s.title) }}
                    className="group relative overflow-hidden rounded-md border border-border text-left transition-colors hover:border-primary h-auto whitespace-normal"
                    title={`Use "${s.title}" (${s.source})`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.thumbnail} alt={s.title} loading="lazy" className="h-14 w-full object-cover" />
                    <span className="block truncate px-1 py-0.5 text-[10px] text-muted-foreground group-hover:text-foreground">{s.title}</span>
                  </Button>
                ))}
              </div>
            ) : stockSearched && !stockBusy && !stockErr ? (
              <p className="text-[11px] text-muted-foreground">No stock photos matched “{stockQuery}”. Try another keyword.</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">Search open-licensed photography or paste any image URL to swap directly without running a full build turn.</p>
            )}
          </div>

          {/* P1 #1: Link / Button URL Editor */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="link-editor">
            <div className="flex items-center gap-1.5 text-xs font-medium"><Link2 className="size-3.5 text-primary" /> Link &amp; Button URL</div>
            <Input
              type="text"
              value={linkHref}
              onChange={(e) => setLinkHref(e.target.value)}
              placeholder="Destination URL or #section (e.g. /pricing)"
              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
            />
            <div className="flex gap-1.5">
              <Input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="Optional button/link text…"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
              />
              <Button
                size="sm"
                className="h-8 px-2.5 text-xs"
                disabled={!linkHref.trim() || elBusy || running}
                onClick={() => void applyElementChange(`Set the link/button href to "${linkHref.trim()}"${linkLabel.trim() ? ` and label text to "${linkLabel.trim()}"` : ''}`)}
              >
                Save link
              </Button>
            </div>
          </div>

          {/* P1 #2: Per-Element Style Inspector */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="style-controls">
            <div className="flex items-center gap-1.5 text-xs font-medium"><Sliders className="size-3.5 text-primary" /> Element Style</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                <span>Text</span>
                <input type="color" value={elColor} onChange={(e) => setElColor(e.target.value)} className="h-6 w-8 cursor-pointer bg-transparent" />
              </label>
              <label className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                <span>Background</span>
                <input type="color" value={elBg} onChange={(e) => setElBg(e.target.value)} className="h-6 w-8 cursor-pointer bg-transparent" />
              </label>
            </div>
            <div className="flex gap-1.5">
              <Input
                type="text"
                value={elPadding}
                onChange={(e) => setElPadding(e.target.value)}
                placeholder="Spacing / padding (e.g. 24px 16px)"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
              />
              <Select value={elAlign || '__none__'} onValueChange={(val) => setElAlign(val === '__none__' || !val ? '' : (val as typeof elAlign))}>
                <SelectTrigger size="sm" aria-label="Text alignment" className="h-8 px-2 text-xs">
                  <SelectValue placeholder="Align">{elAlign ? elAlign[0].toUpperCase() + elAlign.slice(1) : 'Align'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Align</SelectItem>
                  <SelectItem value="left">Left</SelectItem>
                  <SelectItem value="center">Center</SelectItem>
                  <SelectItem value="right">Right</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 w-full text-xs"
              disabled={elBusy || running}
              onClick={() => void applyElementChange(`Update inline/CSS styles: color ${elColor}, background-color ${elBg}${elPadding ? `, padding ${elPadding}` : ''}${elAlign ? `, text-align ${elAlign}` : ''}`)}
            >
              {elBusy ? <HarborPulseDot className="mr-1.5" /> : null} Apply style to element
            </Button>
          </div>

          {/* P1 #2: Section Reorder / Hide / Delete */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="section-controls">
            <div className="text-xs font-medium">Section Controls</div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={elBusy || running} onClick={() => void applyElementChange('Move this section up one position above the previous sibling section')}>
                <ArrowUp className="size-3.5" /> Move up
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={elBusy || running} onClick={() => void applyElementChange('Move this section down one position below the next sibling section')}>
                <ArrowDown className="size-3.5" /> Move down
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={elBusy || running} onClick={() => void applyElementChange('Hide this section cleanly (add hidden / display: none)')}>
                <EyeOff className="size-3.5" /> Hide section
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs text-destructive hover:text-destructive" disabled={elBusy || running} onClick={() => void applyElementChange('Remove this section completely from the page')}>
                <Trash2 className="size-3.5" /> Delete section
              </Button>
            </div>
          </div>

          {elMsg ? <p className="text-xs text-muted-foreground">{elMsg}</p> : null}
        </div>
      )}
    </div>
  )
}
