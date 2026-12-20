'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Layers, Lock, ShieldCheck, Sparkles, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { BUILD_STAGES, type BuildStage, type WorkspacePanel } from '@/lib/agent-lab/builder-ux'

export function StagePill({
  stage,
  saving,
  previewAsSignedIn,
  onTogglePreviewAsSignedIn,
  onAdvanceStage,
  onOpenPanel,
  compact = false,
}: {
  stage: BuildStage
  saving?: boolean
  previewAsSignedIn: boolean
  onTogglePreviewAsSignedIn: (next: boolean) => void
  onAdvanceStage: (next: BuildStage) => void
  onOpenPanel: (panel: WorkspacePanel) => void
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const meta = BUILD_STAGES[stage]

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative shrink-0">
      <Button variant="ghost" size="sm"
        type="button"
        data-testid="builder-stage-pill"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-all max-md:min-h-11 max-md:px-3',
          stage === 1
            ? 'border-blue-200/90 bg-blue-50/80 text-blue-800 hover:bg-blue-100/80'
            : stage === 2
              ? 'border-indigo-200/90 bg-indigo-50/80 text-indigo-800 hover:bg-indigo-100/80'
              : 'border-emerald-200/90 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/80',
        )}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {stage === 1 ? <Sparkles className="size-3 shrink-0" /> : stage === 2 ? <Layers className="size-3 shrink-0" /> : <ShieldCheck className="size-3 shrink-0" />}
        <span className="whitespace-nowrap">
          {compact ? meta.shortLabel : stage === 1 ? 'Design Pass · Stage 1' : meta.shortLabel}
        </span>
        <ChevronDown className={cn('size-3 opacity-70 transition-transform', open && 'rotate-180')} />
      </Button>

      {open && (
        <div
          data-testid="builder-stage-popover"
          className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
          role="dialog"
          aria-label="Build stage workflow"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">3-Stage Build Flow</span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">{meta.pillLabel}</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{meta.description}</p>

          <div className="mt-3 space-y-1.5">
            {([1, 2, 3] as BuildStage[]).map((s) => {
              const item = BUILD_STAGES[s]
              const done = stage > s
              const active = stage === s
              return (
                <Button variant="outline" size="sm"
                  key={s}
                  type="button"
                  disabled={saving || active}
                  onClick={() => {
                    onAdvanceStage(s)
                    setOpen(false)
                  }}
                  className={cn('whitespace-normal', 
                    'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition-colors max-md:min-h-11',
                    active
                      ? 'border-blue-200 bg-blue-50/70 text-slate-900'
                      : done
                        ? 'border-emerald-100 bg-emerald-50/40 text-slate-700 hover:bg-emerald-50'
                        : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                      done ? 'bg-emerald-500 text-white' : active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {done ? <Check className="size-3" /> : s}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900">{item.title}</div>
                    <div className="truncate text-[11px] text-slate-500">
                      {s === 1
                        ? 'Interactive UI & sidebar shell — zero login wall'
                        : s === 2
                          ? 'Built-in zero-signup appdb & Vault API keys'
                          : 'Built-in user login & preview-as-user toggle'}
                    </div>
                  </div>
                </Button>
              )
            })}
          </div>

          {meta.nextStage && meta.nextCta && (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => {
                onAdvanceStage(meta.nextStage!)
                setOpen(false)
              }}
              className="mt-3 w-full justify-between bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11"
            >
              <span className="truncate">{meta.nextCta}</span>
              <ArrowRight className="size-3.5 shrink-0" />
            </Button>
          )}

          {stage === 3 && (
            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-800">
                  <UserCheck className="size-3.5 text-emerald-600" />
                  Preview as Signed-In User
                </span>
                <Button variant="ghost"
                  type="button"
                  role="switch"
                  aria-checked={previewAsSignedIn}
                  aria-label="Preview as Signed-In User"
                  onClick={() => onTogglePreviewAsSignedIn(!previewAsSignedIn)}
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors max-md:h-11 max-md:bg-transparent',
                    previewAsSignedIn
                      ? 'bg-blue-600 max-md:before:bg-blue-600'
                      : 'bg-slate-200 max-md:before:bg-slate-200',
                    "max-md:before:absolute max-md:before:inset-x-0 max-md:before:top-1/2 max-md:before:h-6 max-md:before:-translate-y-1/2 max-md:before:rounded-full max-md:before:content-[''] [&>span]:z-10",

                  )}
                >
                  <span
                    className={cn(
                      'inline-block size-4 transform rounded-full bg-white shadow-xs transition-transform',
                      previewAsSignedIn ? 'translate-x-6' : 'translate-x-1',
                    )}
                  />
                </Button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onOpenPanel('auth')
                  setOpen(false)
                }}
                className="w-full justify-center gap-1.5 text-xs max-md:min-h-11"
              >
                <Lock className="size-3.5" />
                Open Users & Auth Panel
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
