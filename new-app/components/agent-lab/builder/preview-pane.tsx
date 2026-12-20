'use client'

import { useEffect, useState, type Ref } from 'react'
import { Check, ExternalLink, Lock, RefreshCw, RotateCcw, Sparkles, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DEVICE_WIDTH, type Device } from '@/lib/agent-lab/builder'
import type { PlanStep } from '@/lib/agent-lab/progress'
import type { PreviewStatus } from './code-mode/visual-edit'
import type { BuildStage, RuntimeErrorItem, WakeStage } from '@/lib/agent-lab/builder-ux'
import { HarborPulseDot, WakeProgressStrip } from './harbor-ui'
import { RuntimeErrorBanner } from './panels/runtime-error-banner'

export function PreviewPane({
  base,
  route = '/',
  device,
  frameKey,
  running,
  waitingPlan = false,
  waitingQuestion = false,
  buildSteps = [],
  checkingLine = null,
  frameRef,
  wakeStage = 'waking_sandbox',
  wakeElapsedSec,
  stage = 1,
  previewAsSignedIn = true,
  runtimeErrors = [],
  onFixErrors,
  onDismissErrors,
  previewingVersion,
  onReturnLatest,
  onRestorePreviewVersion,
  onReload,
  showBrowserChrome = true,
  mobileFullscreen = false,
  query = '',
  onStatus,
}: {
  base: string | null
  route?: string
  device: Device
  frameKey: number
  running: boolean
  waitingPlan?: boolean
  waitingQuestion?: boolean
  buildSteps?: PlanStep[]
  checkingLine?: string | null
  frameRef?: Ref<HTMLIFrameElement>
  wakeStage?: WakeStage
  wakeElapsedSec?: number
  stage?: BuildStage
  previewAsSignedIn?: boolean
  runtimeErrors?: RuntimeErrorItem[]
  onFixErrors?: (items: RuntimeErrorItem[]) => void
  onDismissErrors?: () => void
  previewingVersion?: { version: number; summary: string } | null
  onReturnLatest?: () => void
  onRestorePreviewVersion?: () => void
  onReload?: () => void
  showBrowserChrome?: boolean
  mobileFullscreen?: boolean
  /** Visual-edit bridge query from useVisualEdits (`?al-edit=<builder origin>&al-s=<session>`), merged after the cache-busting `r`. */
  query?: string
  /** Preview kind/name from the same-origin status proxy; drives visual-edit `supported`. */
  onStatus?: (s: PreviewStatus | null) => void
}) {
  const src = base ? buildPreviewFrameSrc(base, route, frameKey, query, stage === 3 && previewAsSignedIn) : null
  const [loaded, setLoaded] = useState(false)

  const cleanRoute = route.startsWith('/') ? route : `/${route}`

  useEffect(() => {
    if (!onStatus) return
    if (!base) {
      onStatus(null)
      return
    }
    let live = true
    const slug = previewSlugFromBase(base)
    if (!slug) {
      onStatus(null)
      return
    }
    // Same-origin proxy: fetching <slug>.sites.transovo.ai/__preview/status from the browser fails CORS.
    fetch(`/api/agent-lab/preview-status?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null))
      .then((j) => {
        if (!live) return
        if (!j || j.status === 'missing') {
          onStatus(null)
          return
        }
        const kind = typeof j.kind === 'string' ? j.kind : 'static'
        const name = typeof j.name === 'string' && j.name ? j.name : slug
        onStatus({ name, kind, ...(typeof j.version === 'number' ? { version: j.version } : {}) })
      })
      .catch(() => {
        if (live) onStatus(null)
      })
    return () => {
      live = false
    }
  }, [base, frameKey, onStatus])

  useEffect(() => {
    setLoaded(false)
  }, [src])

  const widthPx = device === 'desktop' ? undefined : DEVICE_WIDTH[device]

  if (!src) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center bg-[#F5F7FA] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
            {running ? <HarborPulseDot /> : <Sparkles className="size-4 text-blue-600" />}
            <span>
              {waitingPlan
                ? 'Review your plan on the left to start building'
                : waitingQuestion
                  ? 'Answer the quick question on the left to continue'
                  : running
                    ? checkingLine || 'Building your interactive preview…'
                    : 'Your live preview will appear here'}
            </span>
          </div>
          {buildSteps.length > 0 && (
            <div className="mt-4 space-y-2">
              {buildSteps.slice(0, 6).map((s, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span
                    className={cn(
                      'inline-flex size-4 shrink-0 items-center justify-center rounded-full',
                      s.status === 'done'
                        ? 'bg-emerald-500 text-white'
                        : s.status === 'active'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-slate-100 text-slate-400',
                    )}
                  >
                    {s.status === 'done' ? <Check className="size-2.5" /> : s.status === 'active' ? <HarborPulseDot className="size-1.5" /> : idx + 1}
                  </span>
                  <span className={cn(s.status === 'done' ? 'text-slate-500' : s.status === 'active' ? 'font-medium text-slate-900' : 'text-slate-400')}>
                    {s.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="builder-preview-canvas"
      className={cn(
        'relative flex min-h-0 flex-1 flex-col bg-[#F5F7FA]',
        mobileFullscreen ? 'p-0' : 'p-3 md:p-4',
      )}
    >
      {previewingVersion && (
        <div
          data-testid="version-preview-banner"
          className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-950"
        >
          <span className="font-medium">
            Viewing Version {previewingVersion.version} — Restore or Return to latest
          </span>
          <div className="flex items-center gap-1.5">
            {onRestorePreviewVersion && (
              <Button
                type="button"
                size="sm"
                onClick={onRestorePreviewVersion}
                className="h-7 gap-1 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-10"
              >
                <RotateCcw className="size-3" /> Restore
              </Button>
            )}
            {onReturnLatest && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onReturnLatest}
                className="h-7 bg-white text-xs max-md:h-10"
              >
                Return to latest
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 items-stretch justify-center overflow-hidden">
        <div
          data-testid="builder-preview-frame"
          data-device={device}
          style={widthPx ? { width: `min(100%, ${widthPx}px)` } : undefined}
          className={cn(
            'relative flex min-h-0 flex-col overflow-hidden bg-white transition-[width] duration-300',
            mobileFullscreen
              ? 'h-full w-full'
              : device === 'desktop'
                ? 'h-full w-full rounded-xl border border-slate-200/90 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.14)]'
                : device === 'tablet'
                  ? 'h-full rounded-[20px] border-[6px] border-slate-800/90 shadow-[0_16px_40px_-12px_rgba(15,23,42,0.22)]'
                  : 'h-full rounded-[28px] border-[7px] border-slate-900/90 shadow-[0_20px_48px_-14px_rgba(15,23,42,0.28)]',
          )}
        >
          {showBrowserChrome && !mobileFullscreen && device === 'desktop' && (
            <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-3">
              <div className="flex items-center gap-1.5" aria-hidden>
                <span className="size-2.5 rounded-full bg-slate-300/90" />
                <span className="size-2.5 rounded-full bg-slate-300/90" />
                <span className="size-2.5 rounded-full bg-slate-300/90" />
              </div>
              <div className="flex min-w-0 max-w-md flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-2.5 py-0.5 text-[11px] text-slate-600">
                <Lock className="size-2.5 shrink-0 text-emerald-600" />
                <span className="truncate font-mono">{base.replace('https://', '').replace('http://', '')}{cleanRoute === '/' ? '' : cleanRoute}</span>
              </div>
              <div className="flex items-center gap-1">
                {stage === 3 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                    <UserCheck className="size-2.5" />
                    {previewAsSignedIn ? 'Signed-In' : 'Visitor'}
                  </span>
                )}
                {onReload && (
                  <Button variant="ghost" size="icon-xs"
                    type="button"
                    onClick={onReload}
                    aria-label="Reload preview frame"
                    className="inline-flex size-6 items-center justify-center rounded text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  >
                    <RefreshCw className="size-3" />
                  </Button>
                )}
                <a
                  href={base}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open live preview in new tab"
                  className="inline-flex size-6 items-center justify-center rounded text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
          )}

          <div className="relative min-h-0 flex-1 bg-white">
            <iframe
              ref={frameRef}
              key={`${src}-${frameKey}`}
              src={src}
              title="Live website preview"
              onLoad={() => setLoaded(true)}
              className="h-full w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
            />

            {!loaded && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-50/90 p-4 backdrop-blur-[2px]">
                <WakeProgressStrip
                  stage={wakeStage}
                  label={checkingLine || 'Waking your live preview'}
                  elapsedSec={wakeElapsedSec}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {runtimeErrors.length > 0 && onFixErrors && onDismissErrors && (
        <div className="pt-2">
          <RuntimeErrorBanner
            errors={runtimeErrors}
            running={running}
            onFixWithAi={onFixErrors}
            onDismiss={onDismissErrors}
          />
        </div>
      )}
    </div>
  )
}

/** Slug of a `<slug>.sites.transovo.ai` preview base (or a same-origin preview proxy path's last segment). */
export function previewSlugFromBase(base: string): string | null {
  try {
    const u = new URL(base, 'https://transovo.ai')
    const host = u.hostname
    if (host.endsWith('.sites.transovo.ai')) return host.slice(0, -'.sites.transovo.ai'.length) || null
    const segs = u.pathname.split('/').filter(Boolean)
    return segs.length ? segs[segs.length - 1] : null
  } catch {
    return null
  }
}

/**
 * Iframe src: keeps the cache-busting `r=<frameKey>` (and `previewAuth=admin` for signed-in stage-3 previews) and appends
 * the visual-edit bridge query (`al-edit`, `al-s`) so the preview gateway injects the editing overlay.
 */
export function buildPreviewFrameSrc(base: string, route: string, frameKey: number, query = '', previewAuth = false): string {
  const cleanRoute = route.startsWith('/') ? route : `/${route}`
  const params = new URLSearchParams()
  params.set('r', String(frameKey))
  if (previewAuth) params.set('previewAuth', 'admin')
  const extra = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query)
  extra.forEach((v, k) => {
    if (k !== 'r') params.set(k, v)
  })
  return `${base}${cleanRoute === '/' ? '' : cleanRoute}?${params.toString()}`
}
