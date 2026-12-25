'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Bot,
  Code2,
  Columns2,
  Command,
  Download,
  Eye,
  FileCode2,
  FileDiff,
  FolderGit2,
  GitBranch,
  Globe,
  Keyboard,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Palette,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

export type CodeThemeId = 'harbor-light' | 'crisp-slate' | 'midnight'

export const CODE_THEMES: { id: CodeThemeId; label: string; desc: string; swatch: string }[] = [
  { id: 'harbor-light', label: 'Transovo Harbor', desc: 'Signature bright blue-slate finish', swatch: 'bg-gradient-to-br from-blue-600 to-indigo-500' },
  { id: 'crisp-slate', label: 'Crisp Studio', desc: 'Cool neutral surface with indigo accents', swatch: 'bg-gradient-to-br from-slate-700 to-blue-600' },
  { id: 'midnight', label: 'Midnight Harbor', desc: 'Deep navy surfaces for low-light focus', swatch: 'bg-gradient-to-br from-slate-900 to-indigo-700' },
]

export type PaletteProject = { id: string; label: string; meta?: string }
export type PaletteFile = { path: string; name: string }

export type PaletteAction = {
  id: string
  label: string
  hint: string
  group: 'Views' | 'Workspace' | 'Tools & Hub' | 'Session'
  shortcut?: string
  icon: typeof Command
  onSelect: () => void
}

export function CodeCommandPalette({
  open,
  onOpenChange,
  files,
  projects,
  actions,
  onOpenFile,
  onOpenProject,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  files: PaletteFile[]
  projects: PaletteProject[]
  actions: PaletteAction[]
  onOpenFile: (path: string) => void
  onOpenProject: (id: string) => void
}) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const q = query.trim().toLowerCase()

  const matchedActions = useMemo(
    () =>
      actions.filter(
        (a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q) || a.group.toLowerCase().includes(q),
      ),
    [actions, q],
  )

  const matchedFiles = useMemo(
    () => files.filter((f) => !q || f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)).slice(0, 12),
    [files, q],
  )

  const matchedProjects = useMemo(
    () => projects.filter((p) => !q || p.label.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)).slice(0, 8),
    [projects, q],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl" data-testid="code-command-palette">
        <DialogHeader className="sr-only">
          <DialogTitle>Command palette</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-[#e5edf5] bg-[#fbfcfe] px-3.5 py-2.5 dark:border-border dark:bg-card">
          <Search className="size-4 shrink-0 text-blue-600" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files, commands, past conversations, or tools…"
            aria-label="Command palette search"
            autoFocus
            className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          />
          <Kbd>Esc</Kbd>
        </div>
        <ScrollArea className="max-h-[min(28rem,70dvh)]">
          <div className="space-y-4 p-3">
            {matchedActions.length > 0 ? (
              <div className="space-y-1">
                <p className="px-2 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">Commands &amp; Panels</p>
                {matchedActions.map((a) => {
                  const Icon = a.icon
                  return (
                    <Button
                      key={a.id}
                      type="button"
                      variant="ghost"
                      className="flex h-auto w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50/70 dark:hover:bg-muted"
                      onClick={() => {
                        onOpenChange(false)
                        a.onSelect()
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="size-4 shrink-0 text-blue-600" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium text-slate-900 dark:text-foreground">{a.label}</span>
                          <span className="block truncate text-[11px] font-normal text-slate-500 dark:text-muted-foreground">{a.hint}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">{a.group}</Badge>
                        {a.shortcut ? <Kbd>{a.shortcut}</Kbd> : null}
                      </span>
                    </Button>
                  )
                })}
              </div>
            ) : null}

            {matchedFiles.length > 0 ? (
              <div className="space-y-1">
                <p className="px-2 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">Project Files</p>
                {matchedFiles.map((f) => (
                  <Button
                    key={f.path}
                    type="button"
                    variant="ghost"
                    className="flex h-8 w-full items-center justify-start gap-2 rounded-lg px-2.5 text-left text-xs font-normal hover:bg-blue-50/70 dark:hover:bg-muted"
                    onClick={() => {
                      onOpenChange(false)
                      onOpenFile(f.path)
                    }}
                  >
                    <FileCode2 className="size-3.5 shrink-0 text-slate-400" />
                    <span className="truncate font-mono text-[12px] text-slate-800 dark:text-foreground">{f.path.replace(/^out\//, '')}</span>
                  </Button>
                ))}
              </div>
            ) : null}

            {matchedProjects.length > 0 ? (
              <div className="space-y-1">
                <p className="px-2 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">Past Conversations &amp; Projects</p>
                {matchedProjects.map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    variant="ghost"
                    className="flex h-auto w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-blue-50/70 dark:hover:bg-muted"
                    onClick={() => {
                      onOpenChange(false)
                      onOpenProject(p.id)
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FolderGit2 className="size-3.5 shrink-0 text-blue-500" />
                      <span className="truncate text-xs font-medium text-slate-800 dark:text-foreground">{p.label}</span>
                    </span>
                    {p.meta ? <span className="shrink-0 text-[10.5px] text-slate-400">{p.meta}</span> : null}
                  </Button>
                ))}
              </div>
            ) : null}

            {matchedActions.length === 0 && matchedFiles.length === 0 && matchedProjects.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">No matching files, commands, or conversations.</div>
            ) : null}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

const SHORTCUT_GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: 'Navigation & Search',
    items: [
      { keys: ['⌘', 'K'], label: 'Open Command Palette (files, commands, past chats)' },
      { keys: ['⌘', 'F'], label: 'Find in current conversation' },
      { keys: ['?'], label: 'Open Keyboard Shortcuts list' },
    ],
  },
  {
    title: 'Panels & Layout',
    items: [
      { keys: ['⌘', 'J'], label: 'Show or hide the terminal' },
      { keys: ['⌘', 'B'], label: 'Toggle Agent-only view / IDE view' },
      { keys: ['⌘', '⇧', 'S'], label: 'Toggle Split view of two sessions' },
    ],
  },
  {
    title: 'Chat & Composer',
    items: [
      { keys: ['/'], label: 'Open Slash commands menu' },
      { keys: ['@'], label: 'Mention files, terminal output, diffs, or past chats' },
      { keys: ['↑', '↓'], label: 'Cycle through prompt history' },
      { keys: ['Enter'], label: 'Send message (Shift+Enter for new line)' },
    ],
  },
]

export function CodeShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="code-shortcuts-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <Keyboard className="size-4 text-blue-600" /> Keyboard Shortcuts
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">
          {SHORTCUT_GROUPS.map((g) => (
            <div key={g.title} className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{g.title}</p>
              <div className="divide-y divide-[#e5edf5] rounded-xl border border-[#e5edf5] bg-[#fbfcfe] dark:divide-border dark:border-border dark:bg-card">
                {g.items.map((it) => (
                  <div key={it.label} className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
                    <span className="text-slate-700 dark:text-foreground">{it.label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {it.keys.map((k) => (
                        <Kbd key={k}>{k}</Kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export const PALETTE_ICONS = {
  Bot,
  Code2,
  Columns2,
  Command,
  Download,
  Eye,
  FileCode2,
  FileDiff,
  FolderGit2,
  GitBranch,
  Globe,
  Keyboard,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Palette,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
}
