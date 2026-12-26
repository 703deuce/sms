'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, FolderKanban, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { PROJECTS_CHANGED_EVENT } from '@/lib/agent-lab/m5-events'
import { cn } from '@/lib/utils'

export type AgentLabProjectItem = {
  project_id: string
  slug: string
  title: string
  chat_id: string | null
  work_dir: string
  memory_file: string
  created_at?: string | number | null
  updated_at?: string | number | null
}

type ProjectSwitcherProps = {
  activeChatId: string | null
  activeProjectSlug: string | null
  onSelectProject: (project: AgentLabProjectItem | null) => void
  variant?: 'desktop' | 'mobile'
}

// Deduplicate concurrent mount fetches across desktop & mobile ProjectSwitcher instances (zero duplicate requests).
let projectsInFlight: Promise<AgentLabProjectItem[] | null> | null = null
let projectsCache: { at: number; items: AgentLabProjectItem[] } | null = null
const PROJECTS_CACHE_TTL_MS = 2_000

async function fetchProjectsDeduped(force = false): Promise<AgentLabProjectItem[] | null> {
  if (!force && projectsCache && Date.now() - projectsCache.at < PROJECTS_CACHE_TTL_MS) {
    return projectsCache.items
  }
  if (!force && projectsInFlight) return projectsInFlight
  const p = (async () => {
    try {
      const res = await fetch('/api/agent-lab/projects', { cache: 'no-store' })
      if (!res.ok) return null
      const data = (await res.json().catch(() => ({}))) as { projects?: AgentLabProjectItem[] }
      if (!Array.isArray(data.projects)) return null
      projectsCache = { at: Date.now(), items: data.projects }
      return data.projects
    } catch {
      return null
    } finally {
      if (projectsInFlight === p) projectsInFlight = null
    }
  })()
  projectsInFlight = p
  return p
}

export function ProjectSwitcher({
  activeChatId,
  activeProjectSlug,
  onSelectProject,
  variant = 'desktop',
}: ProjectSwitcherProps) {
  const [projects, setProjects] = useState<AgentLabProjectItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [creating, setCreating] = useState(false)
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadProjects = useCallback(async (force = false) => {
    try {
      const items = await fetchProjectsDeduped(force)
      if (items) setProjects(items)
    } finally {
      setLoaded(true)
    }
  }, [])

  // Zero polling: fetch once on mount and refresh only when projects change via user action or event.
  useEffect(() => {
    void loadProjects()
    const onChanged = () => {
      void loadProjects(true)
    }
    window.addEventListener(PROJECTS_CHANGED_EVENT, onChanged)
    return () => {
      window.removeEventListener(PROJECTS_CHANGED_EVENT, onChanged)
    }
  }, [loadProjects])

  const activeProject = useMemo(() => {
    if (activeProjectSlug) {
      const bySlug = projects.find((p) => p.slug === activeProjectSlug)
      if (bySlug) return bySlug
    }
    if (activeChatId) {
      const byChat = projects.find((p) => p.chat_id && p.chat_id === activeChatId)
      if (byChat) return byChat
    }
    return null
  }, [projects, activeProjectSlug, activeChatId])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle || creating) return
    setCreating(true)
    setError(null)
    try {
      const res = await fetch('/api/agent-lab/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          ...(activeChatId ? { chat_id: activeChatId } : {}),
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        project?: AgentLabProjectItem
        error?: string
      }
      if (!res.ok || !data.project) {
        setError(data.error || 'Could not create project. Please try again.')
        return
      }
      const created = data.project
      setProjects((prev) => [created, ...prev.filter((p) => p.slug !== created.slug)])
      setTitle('')
      setCreateOpen(false)
      setMenuOpen(false)
      onSelectProject(created)
      window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED_EVENT, { detail: created }))
    } catch {
      setError('Could not create project. Please try again.')
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (project: AgentLabProjectItem, e: React.MouseEvent) => {
    e.stopPropagation()
    if (deletingSlug) return
    setDeletingSlug(project.slug)
    try {
      const res = await fetch(`/api/agent-lab/projects/${encodeURIComponent(project.slug)}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.slug !== project.slug))
        if (activeProject?.slug === project.slug) {
          onSelectProject(null)
        }
        window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED_EVENT, { detail: { deleted: project.slug } }))
      }
    } catch {
      /* ignore transient delete failure */
    } finally {
      setDeletingSlug(null)
    }
  }

  const trigger =
    variant === 'mobile' ? (
      <Button
        type="button"
        variant="ghost"
        data-testid="mobile-project-switcher-trigger"
        aria-label={activeProject ? `Project: ${activeProject.title}` : 'Switch or create project'}
        className="flex h-11 min-h-11 w-full items-center justify-between gap-2 rounded-none px-3 text-left text-xs font-medium text-slate-700 hover:bg-slate-100/80 dark:text-foreground"
      >
        <span className="flex min-w-0 items-center gap-2">
          <FolderKanban className="size-4 shrink-0 text-blue-600" />
          <span className="truncate font-semibold text-slate-800 dark:text-foreground">
            {activeProject ? activeProject.title : 'All projects'}
          </span>
          {projects.length > 0 ? (
            <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
              {projects.length}
            </Badge>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
          <span>{activeProject ? 'Switch' : 'Projects'}</span>
          <ChevronDown className="size-3.5" />
        </span>
      </Button>
    ) : (
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="desktop-project-switcher-trigger"
        aria-label={activeProject ? `Project: ${activeProject.title}` : 'Switch or create project'}
        className={cn(
          'h-8 max-w-[168px] shrink-0 gap-1.5 rounded-lg border-slate-200/90 bg-slate-50/80 px-2.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-white hover:text-slate-950 dark:border-border dark:bg-muted/40 dark:text-foreground',
          activeProject && 'border-blue-200/90 bg-blue-50/60 text-blue-800 hover:bg-blue-50',
        )}
      >
        <FolderKanban className={cn('size-3.5 shrink-0', activeProject ? 'text-blue-600' : 'text-slate-500')} />
        <span className="truncate">{activeProject ? activeProject.title : 'Projects'}</span>
        {projects.length > 0 && !activeProject ? (
          <Badge variant="secondary" className="h-4 px-1 text-[10px]">
            {projects.length}
          </Badge>
        ) : null}
        <ChevronDown className="size-3 shrink-0 opacity-65" />
      </Button>
    )

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger render={trigger} />
        <PopoverContent
          align="start"
          sideOffset={6}
          data-testid="project-switcher-popover"
          className="w-72 rounded-xl border border-slate-200/90 bg-white p-2 shadow-lg dark:border-border dark:bg-popover"
        >
          <div className="flex items-center justify-between gap-2 px-1.5 py-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-foreground">Projects</span>
              {loaded ? (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  {projects.length}
                </Badge>
              ) : null}
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="project-switcher-new-btn"
              className="h-7 gap-1 rounded-md px-2 text-[11px] font-medium"
              onClick={() => {
                setError(null)
                setMenuOpen(false)
                setCreateOpen(true)
              }}
            >
              <Plus className="size-3" />
              New project
            </Button>
          </div>

          <div className="mt-1 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
            {projects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center dark:border-border dark:bg-muted/30">
                <p className="text-xs font-medium text-slate-700 dark:text-foreground">No projects yet</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-muted-foreground">
                  Keep each project&apos;s files, chat, and memory organized together.
                </p>
              </div>
            ) : (
              projects.map((p) => {
                const isSelected = activeProject?.slug === p.slug
                const isDeleting = deletingSlug === p.slug
                return (
                  <div
                    key={p.slug}
                    className={cn(
                      'group flex items-center justify-between gap-1 rounded-lg px-1 py-0.5 transition-colors',
                      isSelected ? 'bg-blue-50/85 dark:bg-blue-500/10' : 'hover:bg-slate-100/80 dark:hover:bg-muted/60',
                    )}
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      data-testid={`project-item-${p.slug}`}
                      className="h-auto min-h-9 min-w-0 flex-1 justify-start gap-2 rounded-md px-2 py-1.5 text-left font-normal hover:bg-transparent"
                      onClick={() => {
                        onSelectProject(p)
                        setMenuOpen(false)
                      }}
                    >
                      <FolderKanban
                        className={cn('size-3.5 shrink-0', isSelected ? 'text-blue-600' : 'text-slate-400')}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-xs font-medium text-slate-800 dark:text-foreground">
                          {p.title}
                        </span>
                        <span className="truncate text-[10.5px] text-slate-500 dark:text-muted-foreground">
                          {p.work_dir}
                        </span>
                      </span>
                      {isSelected ? <Check className="size-3.5 shrink-0 text-blue-600" /> : null}
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      disabled={Boolean(deletingSlug)}
                      aria-label={`Delete project ${p.title}`}
                      className="size-7 shrink-0 text-slate-400 opacity-75 hover:bg-red-50 hover:text-red-600 hover:opacity-100"
                      onClick={(e) => void handleDelete(p, e)}
                    >
                      {isDeleting ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" />}
                    </Button>
                  </div>
                )
              })
            )}
          </div>

          {activeProject ? (
            <div className="mt-1 border-t border-slate-100 pt-1.5 dark:border-border">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="h-7 w-full justify-start gap-1.5 rounded-md px-2 text-[11px] text-slate-500 hover:text-slate-800"
                onClick={() => {
                  onSelectProject(null)
                  setMenuOpen(false)
                }}
              >
                <X className="size-3" />
                Clear active project
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent data-testid="create-project-dialog" className="sm:max-w-md">
          <form onSubmit={(e) => void handleCreate(e)}>
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription>
                Give this project a clear name. Its workspace folder and memory stay organized under one roof.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex flex-col gap-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q1 Launch, Website Redesign"
                aria-label="Project title"
                data-testid="create-project-title-input"
                maxLength={120}
                autoFocus
              />
              {activeChatId ? (
                <p className="text-[11.5px] text-slate-500 dark:text-muted-foreground">
                  Links to the current chat automatically.
                </p>
              ) : null}
              {error ? (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {error}
                </p>
              ) : null}
            </div>
            <DialogFooter className="mt-5 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!title.trim() || creating}
                data-testid="create-project-submit-btn"
              >
                {creating ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Create project
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
