'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Code2,
  Database,
  Eye,
  GitBranch,
  Globe,
  History,
  Inbox,
  KeyRound,
  Maximize2,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Shield,
  Smartphone,
  Tablet,
  Type,
  Users,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { WorkspacePanel } from '@/lib/agent-lab/builder-ux'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type CommandItem = { id: string; label: string; group: string; shortcut?: string; icon: typeof Globe; run: () => void }

export function BuilderCommandPalette({
  open,
  onClose,
  onSelectPanel,
  onSetDevice,
  onToggleEditText,
  onToggleVisualEdit,
  onToggleExpandPreview,
  onOpenPublish,
  onRefreshPreview,
  onNewProject,
}: {
  open: boolean
  onClose: () => void
  onSelectPanel: (p: WorkspacePanel) => void
  onSetDevice: (d: 'desktop' | 'tablet' | 'mobile') => void
  onToggleEditText?: () => void
  onToggleVisualEdit: () => void
  onToggleExpandPreview: () => void
  onOpenPublish: () => void
  onRefreshPreview: () => void
  onNewProject: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const commands = useMemo<CommandItem[]>(
    () => [
      { id: 'device-desktop', label: 'Desktop preview (100%)', group: 'Preview', shortcut: 'D', icon: Monitor, run: () => { onSelectPanel('preview'); onSetDevice('desktop') } },
      { id: 'device-tablet', label: 'Tablet preview (768px)', group: 'Preview', shortcut: 'T', icon: Tablet, run: () => { onSelectPanel('preview'); onSetDevice('tablet') } },
      { id: 'device-mobile', label: 'Mobile preview (390px)', group: 'Preview', shortcut: 'M', icon: Smartphone, run: () => { onSelectPanel('preview'); onSetDevice('mobile') } },
      { id: 'edit-text', label: 'Toggle Edit Text in Preview', group: 'Actions', icon: Type, run: () => onToggleEditText?.() },
      { id: 'visual-edit', label: 'Toggle Design Inspector', group: 'Actions', icon: Palette, run: onToggleVisualEdit },
      { id: 'expand-preview', label: 'Toggle Expand Preview (Hide Chat)', group: 'Actions', icon: Maximize2, run: onToggleExpandPreview },
      { id: 'open-publish', label: 'Open Publish & Share', group: 'Actions', icon: Rocket, run: onOpenPublish },
      { id: 'refresh-preview', label: 'Refresh Live Preview', group: 'Actions', icon: RefreshCw, run: onRefreshPreview },
      { id: 'new-project', label: 'Start New Project', group: 'Actions', icon: Plus, run: onNewProject },
      { id: 'panel-preview', label: 'Switch to Preview', group: 'Workspace Panels', icon: Eye, run: () => onSelectPanel('preview') },
      { id: 'panel-code', label: 'Switch to Code', group: 'Workspace Panels', icon: Code2, run: () => onSelectPanel('code') },
      { id: 'panel-database', label: 'Open Built-In Database (appdb)', group: 'Workspace Panels', icon: Database, run: () => onSelectPanel('database') },
      { id: 'panel-auth', label: 'Open Users & Auth (Stage 3)', group: 'Workspace Panels', icon: Users, run: () => onSelectPanel('auth') },
      { id: 'panel-vault', label: 'Open Vault (API Keys)', group: 'Workspace Panels', icon: KeyRound, run: () => onSelectPanel('vault') },
      { id: 'panel-forms', label: 'Open Forms Inbox', group: 'Workspace Panels', icon: Inbox, run: () => onSelectPanel('forms') },
      { id: 'panel-domains', label: 'Open Domains & Hosting', group: 'Workspace Panels', icon: Globe, run: () => onSelectPanel('domains') },
      { id: 'panel-github', label: 'Open GitHub & Export', group: 'Workspace Panels', icon: GitBranch, run: () => onSelectPanel('github') },
      { id: 'panel-seo', label: 'Open SEO & Social Preview', group: 'Workspace Panels', icon: Search, run: () => onSelectPanel('seo') },
      { id: 'panel-history', label: 'Open Versions & Rollback', group: 'Workspace Panels', icon: History, run: () => onSelectPanel('history') },
      { id: 'panel-security', label: 'Open Security Check', group: 'Workspace Panels', icon: Shield, run: () => onSelectPanel('security') },
    ],
    [onSelectPanel, onSetDevice, onToggleEditText, onToggleVisualEdit, onToggleExpandPreview, onOpenPublish, onRefreshPreview, onNewProject],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q))
  }, [commands, query])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0)) }
      else if (e.key === 'Enter' && filtered[index]) { e.preventDefault(); filtered[index].run(); onClose() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, filtered, index, onClose])

  if (!open) return null

  return (
    <div
      data-testid="builder-command-palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/35 px-4 pt-[12vh] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Builder command palette"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
          <Search className="size-4 shrink-0 text-slate-400" />
          <Input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setIndex(0) }}
            placeholder="Jump to a tool, preview device, or action…"
            className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
          <kbd className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">No matching commands.</div>
          ) : (
            filtered.map((item, i) => {
              const Icon = item.icon
              const active = i === index
              return (
                <Button variant="ghost" size="sm"
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => { item.run(); onClose() }}
                  className={cn('whitespace-normal', 
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors max-md:min-h-11',
                    active ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Icon className={cn('size-4 shrink-0', active ? 'text-blue-600' : 'text-slate-400')} />
                  <span className="flex-1 truncate font-medium">{item.label}</span>
                  <span className="text-[10px] text-slate-400">{item.group}</span>
                  {item.shortcut && <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">{item.shortcut}</kbd>}
                </Button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
