'use client'

/**
 * Design & Visual Inspector panel:
 * - Theme Variables (:root CSS variables with instant live preview + direct source commit)
 * - Direct Visual Editor (P1 #1): Image / Pixabay stock photo swapper & Link / Button URL editor
 * - Per-Element Style & Section Inspector (P1 #2): spacing, text/bg color, alignment, section move up/down, hide & delete
 */
import { ArrowDown, ArrowUp, EyeOff, Image as ImageIcon, Link2, Loader2, Palette, Save, Search, Sliders, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DESIGN_COLOR, FONT_CHOICES, isFontVar } from '@/lib/agent-lab/builder-code'
import type { SelectedElement } from '@/lib/agent-lab/preview-bridge'
import { codeAction } from './api'

type ThemeVar = { name: string; value: string; file: string }

const STOCK_PRESETS = [
  { label: 'Modern office', url: 'https://cdn.pixabay.com/photo/2015/01/09/11/08/startup-594090_1280.jpg' },
  { label: 'Workspace laptop', url: 'https://cdn.pixabay.com/photo/2015/07/17/22/43/student-849825_1280.jpg' },
  { label: 'Architecture', url: 'https://cdn.pixabay.com/photo/2016/11/29/03/53/architecture-1867187_1280.jpg' },
  { label: 'Coffee shop', url: 'https://cdn.pixabay.com/photo/2015/05/31/10/55/man-791049_1280.jpg' },
  { label: 'Landscape', url: 'https://cdn.pixabay.com/photo/2015/12/01/20/28/road-1072823_1280.jpg' },
  { label: 'Team collaboration', url: 'https://cdn.pixabay.com/photo/2017/07/31/11/21/people-2557396_1280.jpg' },
]

export function DesignPanel({
  chat,
  app,
  rev = 0,
  running,
  selected = [],
  onLive,
  onSaved,
  onAskAgent,
}: {
  chat: string
  app: string | null
  rev?: number
  running: boolean
  selected?: SelectedElement[]
  onLive: (name: string, value: string) => void
  onSaved: () => void
  onAskAgent?: (prompt: string) => void
}) {
  const [tab, setTab] = useState<'theme' | 'element'>(selected.length > 0 ? 'element' : 'theme')
  const [vars, setVars] = useState<ThemeVar[] | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // P1 #1 & #2: Selected element visual controls
  const activeEl = selected[0] ?? null
  const [imgUrl, setImgUrl] = useState('')
  const [stockQuery, setStockQuery] = useState('')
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
    setElBusy(true)
    setElMsg(null)
    const targetDesc = activeEl ? `${activeEl.tag} (${activeEl.selector})${activeEl.text ? ` "${activeEl.text.slice(0, 40)}"` : ''}` : 'the active section'
    try {
      await codeAction(chat, 'quick-edit', {
        app,
        selector: activeEl?.selector ?? 'body',
        instruction: `On ${targetDesc}: ${instruction}`,
      })
      setElMsg('Saved to source')
      onSaved()
    } catch {
      // Fallback gracefully to direct agent turn if quick-edit endpoint declines complex structural change
      if (onAskAgent) {
        onAskAgent(`Update ${targetDesc}: ${instruction}`)
        setElMsg('Sent change to Builder')
      } else {
        setElMsg('Select an element in the preview first')
      }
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

  const filteredStock = stockQuery.trim()
    ? STOCK_PRESETS.filter((s) => s.label.toLowerCase().includes(stockQuery.trim().toLowerCase()))
    : STOCK_PRESETS

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 text-sm" data-builder="design">
      <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'theme'}
          onClick={() => setTab('theme')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${tab === 'theme' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
          data-design-tab="theme"
        >
          <Palette className="size-3.5" /> Theme
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'element'}
          onClick={() => setTab('element')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${tab === 'element' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
          data-design-tab="element"
        >
          <Sliders className="size-3.5" /> Inspector
        </button>
      </div>

      {tab === 'theme' ? (
        !vars ? (
          <p className="p-2 text-sm text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Reading the theme…</p>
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
                        <select value={value} onChange={(e) => set(v.name, e.target.value)} className="h-8 max-w-56 rounded-md border border-border bg-background px-1 text-xs" aria-label={label}>
                          {[value, ...FONT_CHOICES.filter((f) => f !== value)].map((f) => <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>)}
                        </select>
                      ) : (
                        <input value={value} onChange={(e) => set(v.name, e.target.value)} className="h-8 w-32 rounded-md border border-border bg-background px-2 text-xs" aria-label={label} />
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
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save design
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

          {/* P1 #1: Image / Pixabay Stock Photo Swapper */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="image-swapper">
            <div className="flex items-center gap-1.5 text-xs font-medium"><ImageIcon className="size-3.5 text-primary" /> Swap Image / Stock Photo</div>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                placeholder="Paste image URL…"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
              />
              <Button size="sm" className="h-8 px-2.5 text-xs" disabled={!imgUrl.trim() || elBusy || running} onClick={() => void applyElementChange(`Replace the image src with "${imgUrl.trim()}"`)}>
                Apply
              </Button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
              <input
                type="text"
                value={stockQuery}
                onChange={(e) => setStockQuery(e.target.value)}
                placeholder="Filter Pixabay stock presets…"
                className="h-7 w-full rounded-md border border-border bg-background pl-7 pr-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {filteredStock.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={elBusy || running}
                  onClick={() => { setImgUrl(s.url); void applyElementChange(`Replace the image src with Pixabay photo "${s.url}" (alt: "${s.label}")`) }}
                  className="group relative overflow-hidden rounded-md border border-border text-left transition-colors hover:border-primary"
                  title={`Use ${s.label}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.url} alt={s.label} loading="lazy" className="h-12 w-full object-cover" />
                  <span className="block truncate px-1 py-0.5 text-[10px] text-muted-foreground group-hover:text-foreground">{s.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* P1 #1: Link / Button URL Editor */}
          <div className="space-y-2 rounded-lg border border-border p-3" data-inspector="link-editor">
            <div className="flex items-center gap-1.5 text-xs font-medium"><Link2 className="size-3.5 text-primary" /> Link &amp; Button URL</div>
            <input
              type="text"
              value={linkHref}
              onChange={(e) => setLinkHref(e.target.value)}
              placeholder="Destination URL or #section (e.g. /pricing)"
              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
            />
            <div className="flex gap-1.5">
              <input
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
              <input
                type="text"
                value={elPadding}
                onChange={(e) => setElPadding(e.target.value)}
                placeholder="Spacing / padding (e.g. 24px 16px)"
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
              />
              <select value={elAlign} onChange={(e) => setElAlign(e.target.value as typeof elAlign)} className="h-8 rounded-md border border-border bg-background px-1.5 text-xs" aria-label="Text alignment">
                <option value="">Align</option>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 w-full text-xs"
              disabled={elBusy || running}
              onClick={() => void applyElementChange(`Update inline/CSS styles: color ${elColor}, background-color ${elBg}${elPadding ? `, padding ${elPadding}` : ''}${elAlign ? `, text-align ${elAlign}` : ''}`)}
            >
              {elBusy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null} Apply style to element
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
