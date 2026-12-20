'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  Code2,
  Database,
  Eye,
  GitBranch,
  Globe,
  History,
  Inbox,
  KeyRound,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { MORE_MENU_GROUPS, panelLabel, type WorkspacePanel } from '@/lib/agent-lab/builder-ux'
import { Button } from '@/components/ui/button'

const PANEL_ICONS: Record<WorkspacePanel, typeof Globe> = {
  preview: Eye,
  code: Code2,
  database: Database,
  auth: Users,
  vault: KeyRound,
  forms: Inbox,
  domains: Globe,
  github: GitBranch,
  seo: Search,
  history: History,
  security: Shield,
}

export type PanelBadges = Partial<Record<WorkspacePanel, { text: string; tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' }>>

export function UnifiedNavPill({
  active,
  onSelect,
  badges = {},
  hasAlert = false,
}: {
  active: WorkspacePanel
  onSelect: (panel: WorkspacePanel) => void
  badges?: PanelBadges
  hasAlert?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const isMoreActive = active !== 'preview' && active !== 'code'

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
    <div ref={ref} className="relative flex items-center rounded-xl border border-slate-200/90 bg-slate-100/80 p-0.5 shadow-2xs">
      <Button variant="ghost" size="sm"
        type="button"
        data-testid="nav-pill-preview"
        onClick={() => {
          onSelect('preview')
          setOpen(false)
        }}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all',
          active === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
        )}
      >
        <Eye className="size-3.5" />
        <span>Preview</span>
      </Button>

      <Button variant="ghost" size="sm"
        type="button"
        data-testid="nav-pill-code"
        onClick={() => {
          onSelect('code')
          setOpen(false)
        }}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all',
          active === 'code' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
        )}
      >
        <Code2 className="size-3.5" />
        <span>Code</span>
      </Button>

      <Button variant="ghost" size="sm"
        type="button"
        data-testid="nav-pill-more"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'relative inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all',
          isMoreActive || open ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
        )}
      >
        <span className="max-w-[130px] truncate">{isMoreActive ? panelLabel(active) : 'More'}</span>
        {hasAlert && <span className="size-1.5 rounded-full bg-amber-500" aria-label="Alert badge" />}
        <ChevronDown className={cn('size-3 opacity-70 transition-transform', open && 'rotate-180')} />
      </Button>

      {open && (
        <div
          data-testid="builder-more-menu"
          role="menu"
          className="absolute left-1/2 top-full z-50 mt-2 w-[330px] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xl"
        >
          <div className="space-y-2.5">
            {MORE_MENU_GROUPS.map((group) => (
              <div key={group.id}>
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = PANEL_ICONS[item.id]
                    const badge = badges[item.id]
                    const isActive = active === item.id
                    return (
                      <Button variant="ghost"
                        key={item.id}
                        type="button"
                        role="menuitem"
                        data-testid={`more-item-${item.id}`}
                        onClick={() => {
                          onSelect(item.id)
                          setOpen(false)
                        }}
                        className={cn('h-auto whitespace-normal', 
                          'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                          isActive ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50',
                        )}
                      >
                        <span
                          className={cn(
                            'inline-flex size-7 shrink-0 items-center justify-center rounded-lg border',
                            isActive
                              ? 'border-blue-200 bg-white text-blue-600'
                              : 'border-slate-200/80 bg-slate-50 text-slate-500',
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900">
                            <span className="truncate">{item.label}</span>
                            {badge && (
                              <span
                                className={cn(
                                  'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                                  badge.tone === 'green'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : badge.tone === 'amber'
                                      ? 'bg-amber-50 text-amber-700'
                                      : badge.tone === 'red'
                                        ? 'bg-red-50 text-red-700'
                                        : badge.tone === 'blue'
                                          ? 'bg-blue-50 text-blue-700'
                                          : 'bg-slate-100 text-slate-600',
                                )}
                              >
                                {badge.text}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">{item.description}</div>
                        </div>
                      </Button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function MobileMoreSheet({
  open,
  active,
  badges = {},
  stageSlot,
  onSelect,
  onClose,
}: {
  open: boolean
  active: WorkspacePanel
  badges?: PanelBadges
  stageSlot?: React.ReactNode
  onSelect: (panel: WorkspacePanel) => void
  onClose: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      data-testid="mobile-more-sheet"
      className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/40 backdrop-blur-[2px] md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace tools"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="max-h-[86dvh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white px-4 pb-6 pt-3 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200" aria-hidden />
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Workspace Tools</h2>
            <p className="text-xs text-slate-500">Jump to any Builder tool</p>
          </div>
          <Button variant="ghost"
            type="button"
            onClick={onClose}
            aria-label="Close tools menu"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="size-5" />
          </Button>
        </div>

        {stageSlot && <div className="mb-4">{stageSlot}</div>}

        <div className="mb-4 grid grid-cols-2 gap-2">
          {(['preview', 'code'] as WorkspacePanel[]).map((id) => {
            const Icon = PANEL_ICONS[id]
            const isActive = active === id
            return (
              <Button variant="ghost"
                key={id}
                type="button"
                onClick={() => {
                  onSelect(id)
                  onClose()
                }}
                className={cn(
                  'flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium',
                  isActive ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 bg-slate-50 text-slate-700',
                )}
              >
                <Icon className="size-4" />
                <span>{id === 'preview' ? 'Preview' : 'Code'}</span>
              </Button>
            )
          })}
        </div>

        <div className="space-y-4">
          {MORE_MENU_GROUPS.map((group) => (
            <div key={group.id}>
              <div className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = PANEL_ICONS[item.id]
                  const badge = badges[item.id]
                  const isActive = active === item.id
                  return (
                    <Button variant="outline"
                      key={item.id}
                      type="button"
                      data-testid={`mobile-more-item-${item.id}`}
                      onClick={() => {
                        onSelect(item.id)
                        onClose()
                      }}
                      className={cn('whitespace-normal', 
                        'flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left',
                        isActive
                          ? 'border-blue-200 bg-blue-50/80 text-blue-900'
                          : 'border-slate-100 bg-white text-slate-800 hover:bg-slate-50',
                      )}
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <span className="truncate">{item.label}</span>
                          {badge && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                              {badge.text}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-slate-500">{item.description}</div>
                      </div>
                    </Button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
