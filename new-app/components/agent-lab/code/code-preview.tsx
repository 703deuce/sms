'use client'

/**
 * Code screen preview. Reuses the Builder preview pane and the Builder preview registry.
 * A registered live/sleeping app or server is shown in that pane, smaller than Builder.
 * A command-line program with no server is not shown as a browser preview.
 */

import { useState } from 'react'
import { Camera, CheckCircle2, Cpu, ExternalLink, Monitor, Paintbrush, Search, Smartphone, Tablet, Terminal, Wand2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PreviewPane } from '@/components/agent-lab/builder/preview-pane'
import type { Device, PreviewEntry } from '@/lib/agent-lab/builder'
import type { RuntimeErrorItem } from '@/lib/agent-lab/builder-ux'
import { previewBase } from '@/components/agent-lab/agent-lab-preview-card'
import { LiveScreen } from '@/components/agent-lab/agent-lab-extras'
import { cn } from '@/lib/utils'

const WEB_KINDS = new Set(['static', 'server', 'expo', 'viewer'])
const GONE = new Set(['deleted', 'expired', 'missing'])

export function previewIsRunningWeb(entry: PreviewEntry | null, key: string | null): boolean {
  if (!key) return false
  if (!entry) return true
  if (entry.status && GONE.has(entry.status)) return false
  if (entry.kind && !WEB_KINDS.has(entry.kind)) return false
  return true
}

export function CodePreview({
  previewKey,
  entry,
  title,
  running,
  errors,
  buildErrors,
  onAskAgent,
}: {
  previewKey: string | null
  entry: PreviewEntry | null
  title: string
  running: boolean
  errors: RuntimeErrorItem[]
  buildErrors: Record<string, string>
  onAskAgent?: (prompt: string) => void
}) {
  const [mode, setMode] = useState<'app' | 'browser'>('app')
  const [frameKey, setFrameKey] = useState(0)
  const [device, setDevice] = useState<Device>('desktop')
  const [previewSearch, setPreviewSearch] = useState('')
  const [autoVerify, setAutoVerify] = useState(false)
  const [designNotes, setDesignNotes] = useState(false)
  const showWeb = previewIsRunningWeb(entry, previewKey)
  const base = showWeb && previewKey ? previewBase(previewKey) : null
  const gone = Boolean(previewKey && entry?.status && GONE.has(entry.status))
  const notWeb = Boolean(previewKey && entry?.kind && !WEB_KINDS.has(entry.kind))
  const kindLabel = entry?.kind === 'server' ? 'Running server' : entry?.kind === 'static' ? 'Running app' : entry?.kind ? `Running ${entry.kind}` : 'Running preview'

  const fromBuild: RuntimeErrorItem[] = Object.entries(buildErrors).map(([k, msg]) => ({
    id: `pv-${k}`,
    source: 'build',
    summary: String(msg).split('\n')[0].slice(0, 140) || 'Build error detected',
    detail: String(msg),
    file: k,
    at: Date.now(),
  }))
  const shownErrors = [...fromBuild, ...errors]

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="code-preview">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 px-2.5 py-1.5 dark:border-border">
        <ToggleGroup
          value={[mode]}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v
            if (next === 'app' || next === 'browser') setMode(next)
          }}
          variant="outline"
          size="sm"
          spacing={0}
          aria-label="Preview mode"
        >
          <ToggleGroupItem value="app" className="h-7 px-2 text-xs">
            {showWeb ? kindLabel : 'Preview'}
          </ToggleGroupItem>
          <ToggleGroupItem value="browser" className="h-7 gap-1 px-2 text-xs">
            <Monitor className="size-3.5" /> Live screen
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex w-full min-w-0 items-center gap-1.5">
          <div className="relative hidden min-w-0 flex-1 sm:block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-blue-500/70" />
            <Input
              value={previewSearch}
              onChange={(e) => setPreviewSearch(e.target.value)}
              placeholder="Search…"
              aria-label="Search preview"
              data-testid="code-preview-search"
              className="h-7 w-full min-w-0 rounded-full border-blue-100/90 bg-white pl-7 text-[11.5px] shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] focus-visible:border-blue-300"
            />
          </div>
          <Popover>
            <PopoverTrigger
              render={
                <Button type="button" size="xs" variant="outline" className="h-7 shrink-0 gap-1 rounded-full border-blue-200/80 bg-gradient-to-b from-white to-blue-50/70 px-2.5 text-[11px] font-medium text-blue-800 shadow-[0_1px_2px_rgba(37,99,235,0.08)] hover:border-blue-300 hover:bg-blue-50" data-testid="code-preview-qa-tools" />
              }
            >
              <Wand2 className="size-3 text-blue-600" /> QA
            </PopoverTrigger>
            <PopoverContent align="end" side="bottom" className="w-80 space-y-3 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0b1f33]">Browser Testing &amp; Verification</span>
                <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><CheckCircle2 className="size-3.5 text-blue-600" /> Auto-verify changes</span>
                  <Switch checked={autoVerify} onCheckedChange={setAutoVerify} aria-label="Auto-verify changes" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><Paintbrush className="size-3.5 text-blue-600" /> Design mode notes</span>
                  <Switch checked={designNotes} onCheckedChange={setDesignNotes} aria-label="Design mode notes" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {[
                  { icon: Monitor, label: 'Browser testing' },
                  { icon: Camera, label: 'Screenshots' },
                  { icon: Smartphone, label: 'iOS Simulator' },
                  { icon: Cpu, label: 'Computer use' },
                ].map((it) => {
                  const Icon = it.icon
                  return (
                    <div key={it.label} className="flex items-center gap-1.5 rounded-lg border border-[#e5edf5] bg-[#fbfcfe] px-2 py-1.5 text-[11px] text-slate-600">
                      <Icon className="size-3 shrink-0 text-blue-600" />
                      <span className="truncate">{it.label}</span>
                    </div>
                  )
                })}
              </div>
              {onAskAgent ? (
                <Button
                  size="xs"
                  variant="outline"
                  className="h-7 w-full text-xs"
                  onClick={() => onAskAgent('Verify the running app preview across desktop and mobile viewports and report any visual or runtime issues.')}
                >
                  Ask agent to verify preview
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
          {base && mode === 'app' ? (
            <ToggleGroup
              value={[device]}
              onValueChange={(v) => {
                const next = Array.isArray(v) ? v[0] : v
                if (next === 'desktop' || next === 'tablet' || next === 'phone') setDevice(next)
              }}
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Preview device size"
              data-testid="code-preview-device"
            >
              <ToggleGroupItem value="desktop" aria-label="Desktop size" title="Desktop size" className="h-7 px-2">
                <Monitor className="size-3.5" />
              </ToggleGroupItem>
              <ToggleGroupItem value="tablet" aria-label="Tablet size" title="Tablet size" className="h-7 px-2">
                <Tablet className="size-3.5" />
              </ToggleGroupItem>
              <ToggleGroupItem value="phone" aria-label="Phone size" title="Phone size" className="h-7 px-2">
                <Smartphone className="size-3.5" />
              </ToggleGroupItem>
            </ToggleGroup>
          ) : null}
          {base ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs font-medium text-blue-600 hover:text-blue-700"
              onClick={() => window.open(base, '_blank', 'noopener,noreferrer')}
            >
              Open tab <ExternalLink className="size-3" />
            </Button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'browser' ? (
          <LiveScreen onClose={() => setMode('app')} />
        ) : base ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="code-preview-pane">
            <PreviewPane
              base={base}
              device={device}
              frameKey={frameKey}
              running={running}
              onReload={() => setFrameKey((k) => k + 1)}
              previewStatus={
                entry?.kind
                  ? { name: entry.name || previewKey || title, kind: entry.kind, ...(typeof entry.version === 'number' ? { version: entry.version } : {}) }
                  : previewKey
                    ? { name: previewKey, kind: 'static' }
                    : null
              }
            />
          </div>
        ) : (
          <div className="h-full overflow-y-auto bg-white text-center dark:bg-none" data-testid="code-preview-empty">
            <div className="flex min-h-full flex-col items-center justify-center p-3.5 max-md:justify-start max-md:p-1">
            <div className="flex w-full max-w-[15rem] shrink-0 flex-col items-center">
              <div className="flex flex-col items-center px-3 py-2 max-md:px-3 max-md:py-1.5">
                <p className="text-[13px] font-medium tracking-tight text-slate-700 dark:text-foreground">
                  {gone ? 'This preview is no longer running' : notWeb ? 'This program is not a web preview' : 'No running app or server'}
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500 max-md:hidden dark:text-muted-foreground">
                  {gone
                    ? 'The registered preview was deleted or expired, so it is not shown as a live page.'
                    : 'When a web app or server is running, its preview appears here. CLI programs stay in the terminal.'}
                </p>
                <p className="mt-1 hidden max-w-[18rem] text-[11.5px] leading-relaxed text-slate-500 dark:text-muted-foreground">
                  {gone ? 'This preview expired or was deleted.' : 'A running web app shows here. Programs without a server stay in the terminal.'}
                </p>
                <Button size="sm" variant="outline" className="mt-3 h-7 gap-1.5 rounded-md border-[#dbe5f3] bg-white px-2.5 text-xs font-medium text-slate-700 shadow-none hover:bg-blue-50 hover:text-blue-700 max-md:hidden" onClick={() => setMode('browser')}>
                  <Monitor className="size-3.5" /> Open live screen
                </Button>
              </div>
            </div>
            </div>
          </div>
        )}
      </div>
      {shownErrors.length > 0 && mode === 'app' ? (
        <div className="max-h-28 shrink-0 overflow-auto border-t border-amber-200 bg-amber-50/80 px-3 py-2 font-mono text-[11px] text-amber-950" data-testid="code-preview-logs">
          <div className="mb-1 font-sans text-[11px] font-semibold">Preview errors</div>
          {shownErrors.map((e) => (
            <pre key={e.id} className="whitespace-pre-wrap">{e.detail || e.summary}</pre>
          ))}
        </div>
      ) : null}
    </div>
  )
}
