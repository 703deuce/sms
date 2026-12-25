'use client'

/**
 * Code screen preview. Reuses the Builder preview pane and the Builder preview registry.
 * A registered live/sleeping app or server is shown in that pane, smaller than Builder.
 * A command-line program with no server is not shown as a browser preview.
 */

import { useState } from 'react'
import { Monitor, Terminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PreviewPane } from '@/components/agent-lab/builder/preview-pane'
import type { PreviewEntry } from '@/lib/agent-lab/builder'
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
}: {
  previewKey: string | null
  entry: PreviewEntry | null
  title: string
  running: boolean
  errors: RuntimeErrorItem[]
  buildErrors: Record<string, string>
}) {
  const [mode, setMode] = useState<'app' | 'browser'>('app')
  const [frameKey, setFrameKey] = useState(0)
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
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-1.5 dark:border-border">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-muted">
          <button
            type="button"
            onClick={() => setMode('app')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium',
              mode === 'app' ? 'bg-white text-slate-900 shadow-2xs dark:bg-card dark:text-foreground' : 'text-slate-600',
            )}
          >
            {showWeb ? kindLabel : 'Preview'}
          </button>
          <button
            type="button"
            onClick={() => setMode('browser')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium',
              mode === 'browser' ? 'bg-white text-slate-900 shadow-2xs dark:bg-card dark:text-foreground' : 'text-slate-600',
            )}
          >
            <Monitor className="size-3.5" /> Live screen
          </button>
        </div>
        {base ? (
          <a href={base} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-blue-600 hover:underline">
            Open tab ↗
          </a>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'browser' ? (
          <LiveScreen onClose={() => setMode('app')} />
        ) : base ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="code-preview-pane">
            <PreviewPane
              base={base}
              device="desktop"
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
          <div className="flex h-full flex-col items-center justify-center p-6 text-center" data-testid="code-preview-empty">
            <Terminal className="mb-2.5 size-6 text-slate-400" />
            <p className="text-sm font-semibold text-slate-800 dark:text-foreground">
              {gone ? 'This preview is no longer running' : notWeb ? 'This program is not a web preview' : 'No running app or server'}
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-muted-foreground">
              {gone
                ? 'The registered preview was deleted or expired, so it is not shown as a live page.'
                : 'When a web app or server is running, its preview appears here. A command-line program with no server stays in the terminal, not in a browser frame.'}
            </p>
            <Button size="sm" variant="outline" className="mt-3 rounded-xl" onClick={() => setMode('browser')}>
              <Monitor className="size-3.5" /> Open live screen
            </Button>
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
