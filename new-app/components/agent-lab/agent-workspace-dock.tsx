'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  Circle,
  ExternalLink,
  FolderOpen,
  GitCompare,
  Globe,
  ListTodo,
  Monitor,
  RefreshCw,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  AgentFileCodeViewer,
  type AgentWorkspaceFile,
} from '@/components/agent-lab/agent-file-code-viewer'
import {
  AgentActivityPanel,
  type ActivityEntry,
} from '@/components/agent-lab/agent-activity-panel'
import { cn } from '@/lib/utils'

export type WorkspaceDockTab = 'files' | 'activity' | 'changes' | 'preview' | 'tasks' | 'screen'

export type WorkspaceChangeItem = {
  id: string
  path: string
  added: number
  removed: number
  snippet: string[]
}

export type WorkspaceTaskItem = {
  id: string
  title: string
  kind: 'Agent' | 'Shell' | 'Scheduled'
  status: 'running' | 'completed' | 'scheduled'
  meta?: string
}

const DOCK_TABS: Array<{
  id: WorkspaceDockTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'changes', label: 'Changes', icon: GitCompare },
  { id: 'preview', label: 'Preview', icon: Globe },
  { id: 'tasks', label: 'Tasks', icon: ListTodo },
  { id: 'screen', label: 'Screen', icon: Monitor },
]

export function AgentWorkspaceDock({
  activeTab,
  onTabChange,
  onClose,
  agentName,
  agentId,
  files,
  selectedFile,
  onSelectFile,
  onRefreshFiles,
  fileUrl,
  renderNonCodePreview,
  activityEntries,
  changes,
  tasks,
  planSummary,
  renderLiveScreen,
  onOpenScheduleSettings,
}: {
  activeTab: WorkspaceDockTab
  onTabChange: (tab: WorkspaceDockTab) => void
  onClose: () => void
  agentName: string
  agentId?: string | null
  files: AgentWorkspaceFile[]
  selectedFile: AgentWorkspaceFile | null
  onSelectFile: (file: AgentWorkspaceFile | null) => void
  onRefreshFiles: () => void
  fileUrl: (path: string, download?: boolean) => string
  renderNonCodePreview: (file: AgentWorkspaceFile) => React.ReactNode
  activityEntries: ActivityEntry[]
  changes: WorkspaceChangeItem[]
  tasks: WorkspaceTaskItem[]
  planSummary?: string | null
  renderLiveScreen: () => React.ReactNode
  onOpenScheduleSettings: () => void
}) {
  const [previewUrl, setPreviewUrl] = useState('')
  const [previewSrc, setPreviewSrc] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const handleLoadPreview = (e: React.FormEvent) => {
    e.preventDefault()
    const raw = previewUrl.trim()
    if (!raw) return
    const normalized = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`
    setPreviewSrc(normalized)
    setReloadKey((k) => k + 1)
  }

  return (
    <aside
      data-testid="agent-workspace-dock"
      className="flex h-full min-h-0 w-[415px] shrink-0 flex-col border-l border-slate-200/85 bg-white/95 shadow-[-6px_0_24px_-16px_rgba(15,23,42,0.16)] backdrop-blur-md dark:border-border dark:bg-card xl:w-[450px]"
    >
      {/* Compact Transovo tab strip */}
      <div className="flex items-center justify-between gap-1 border-b border-slate-200/80 bg-[#f8fafc] px-2 py-1.5 dark:border-border dark:bg-muted/30">
        <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto" role="tablist" aria-label="Workspace panels">
          {DOCK_TABS.map((t) => {
            const Icon = t.icon
            const active = activeTab === t.id
            const count =
              t.id === 'files'
                ? files.length
                : t.id === 'changes'
                  ? changes.length
                  : t.id === 'tasks'
                    ? tasks.length
                    : 0
            return (
              <Button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                size="xs"
                variant={active ? 'secondary' : 'ghost'}
                data-testid={`dock-tab-${t.id}`}
                onClick={() => onTabChange(t.id)}
                className={cn(
                  'h-7 shrink-0 gap-1 rounded-lg px-1.5 text-[10.5px] font-medium',
                  active
                    ? 'border border-blue-200/80 bg-white text-[#0b1f33] shadow-2xs hover:bg-white dark:border-border dark:bg-card dark:text-foreground'
                    : 'text-slate-600 hover:bg-white/70 hover:text-foreground dark:text-muted-foreground',
                )}
              >
                <Icon className={cn('size-3', active ? 'text-blue-600' : 'text-muted-foreground')} />
                <span>{t.label}</span>
                {count > 0 ? (
                  <Badge variant="secondary" className="h-3.5 px-1 text-[9px]">
                    {count}
                  </Badge>
                ) : null}
              </Button>
            )
          })}
        </div>
        <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="Close workspace dock" className="shrink-0">
          <X className="size-3.5" />
        </Button>
      </div>

      {/* Active pane content */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'files' ? (
          <AgentFileCodeViewer
            files={files}
            agentId={agentId}
            selectedFile={selectedFile}
            onSelectFile={onSelectFile}
            onRefresh={onRefreshFiles}
            onClose={onClose}
            fileUrl={fileUrl}
            renderNonCodePreview={renderNonCodePreview}
          />
        ) : activeTab === 'activity' ? (
          <AgentActivityPanel
            agentName={agentName}
            agentId={agentId}
            entries={activityEntries}
            onClose={onClose}
          />
        ) : activeTab === 'changes' ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="agent-changes-panel">
            <div className="flex items-center justify-between border-b border-border/80 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <GitCompare className="size-4 text-blue-600" />
                <div>
                  <p className="text-xs font-semibold text-foreground">Changes &amp; Diff</p>
                  <p className="text-[10.5px] text-muted-foreground">File edits made by {agentName}</p>
                </div>
              </div>
              <Badge variant="secondary" className="text-[10px]">
                {changes.length} {changes.length === 1 ? 'file' : 'files'}
              </Badge>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-2.5 p-3">
                {changes.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
                    <GitCompare className="mx-auto mb-2 size-5 text-muted-foreground/70" />
                    <p className="text-xs font-medium text-foreground">No pending file diffs</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      When {agentName} edits code or workspace files, additions and removals appear here for review.
                    </p>
                  </div>
                ) : (
                  changes.map((c) => (
                    <div key={c.id} className="overflow-hidden rounded-xl border border-border bg-[#fbfcfe] dark:bg-muted/20">
                      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-white px-2.5 py-1.5 dark:bg-card">
                        <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-medium text-foreground">
                          {c.path}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px]">
                          <span className="text-emerald-600">+{c.added}</span>
                          <span className="text-rose-600">-{c.removed}</span>
                        </span>
                      </div>
                      <div className="overflow-x-auto py-1.5 font-mono text-[10.5px] leading-5">
                        {c.snippet.map((line, i) => (
                          <div
                            key={i}
                            className={cn(
                              'px-2.5 whitespace-pre',
                              line.startsWith('+')
                                ? 'bg-emerald-50/90 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200'
                                : line.startsWith('-')
                                  ? 'bg-rose-50/90 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200'
                                  : 'text-slate-600 dark:text-muted-foreground',
                            )}
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        ) : activeTab === 'preview' ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="agent-preview-panel">
            <div className="border-b border-border/80 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="size-4 text-blue-600" />
                  <div>
                    <p className="text-xs font-semibold text-foreground">Live Preview</p>
                    <p className="text-[10.5px] text-muted-foreground">View what {agentName} is running</p>
                  </div>
                </div>
                {previewSrc ? (
                  <div className="flex items-center gap-1">
                    <Button size="icon-xs" variant="ghost" onClick={() => setReloadKey((k) => k + 1)} aria-label="Reload preview">
                      <RefreshCw className="size-3" />
                    </Button>
                    <Button size="icon-xs" variant="ghost" render={<a href={previewSrc} target="_blank" rel="noreferrer" />} aria-label="Open preview in new tab">
                      <ExternalLink className="size-3" />
                    </Button>
                  </div>
                ) : null}
              </div>
              <form onSubmit={handleLoadPreview} className="mt-2 flex items-center gap-1.5">
                <Input
                  value={previewUrl}
                  onChange={(e) => setPreviewUrl(e.target.value)}
                  placeholder="http://localhost:3000 or preview URL…"
                  className="h-7 flex-1 bg-white font-mono text-[11px] dark:bg-background"
                />
                <Button type="submit" size="xs" variant="secondary" className="h-7 px-2.5 text-[11px]">
                  Load
                </Button>
              </form>
            </div>
            <div className="flex min-h-0 flex-1 flex-col bg-[#f8fafc] p-3 dark:bg-muted/20">
              {previewSrc ? (
                <iframe
                  key={reloadKey}
                  src={previewSrc}
                  title="Agent live preview"
                  className="h-full w-full rounded-xl border border-border bg-white shadow-2xs"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                />
              ) : (
                <div className="m-auto max-w-xs rounded-xl border border-dashed border-border bg-white px-4 py-6 text-center dark:bg-card">
                  <Globe className="mx-auto mb-2 size-5 text-blue-600/80" />
                  <p className="text-xs font-medium text-foreground">No running app selected</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    Enter a local or staging URL above, or open the Code / Builder page when running a dev server.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'tasks' ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="agent-tasks-panel">
            <div className="flex items-center justify-between border-b border-border/80 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <ListTodo className="size-4 text-blue-600" />
                <div>
                  <p className="text-xs font-semibold text-foreground">Tasks, Plan &amp; Scheduled</p>
                  <p className="text-[10.5px] text-muted-foreground">Background jobs &amp; routines</p>
                </div>
              </div>
              <Button size="xs" variant="outline" className="h-7 gap-1 text-[11px]" onClick={onOpenScheduleSettings}>
                <CalendarClock className="size-3 text-blue-600" /> Schedule
              </Button>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-3 p-3">
                {planSummary ? (
                  <div className="rounded-xl border border-blue-200/70 bg-blue-50/50 p-3 dark:border-blue-500/30 dark:bg-blue-500/10">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">Current Plan</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground">{planSummary}</p>
                  </div>
                ) : null}

                {tasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
                    <ListTodo className="mx-auto mb-2 size-5 text-muted-foreground/70" />
                    <p className="text-xs font-medium text-foreground">No active tasks or background jobs</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Running agent tasks, checklists, and scheduled routines will show up here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {tasks.map((task) => (
                      <div key={task.id} className="flex items-start justify-between gap-2 rounded-xl border border-border/80 bg-[#fbfcfe] px-2.5 py-2 dark:bg-muted/20">
                        <div className="flex min-w-0 items-start gap-2">
                          {task.status === 'completed' ? (
                            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                          ) : task.status === 'running' ? (
                            <span className="mt-1.5 size-2 shrink-0 animate-pulse rounded-full bg-blue-600" />
                          ) : (
                            <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">{task.title}</p>
                            {task.meta ? <p className="text-[10.5px] text-muted-foreground">{task.meta}</p> : null}
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0 text-[9.5px]">
                          {task.kind}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}

                <Separator />
                <div className="flex items-center justify-between gap-2">
                  <Button
                    size="xs"
                    variant="ghost"
                    className="h-7 gap-1 text-[11px] text-blue-700 hover:text-blue-800"
                    render={<Link href="/app/agent-lab/agent-calendar" />}
                  >
                    <CalendarClock className="size-3" /> Open agent calendar
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    className="h-7 gap-1 text-[11px] text-blue-700 hover:text-blue-800"
                    render={<Link href="/app/agent-lab/tasks" />}
                  >
                    All tasks
                  </Button>
                </div>
              </div>
            </ScrollArea>
          </div>
        ) : (
          <div className="h-full min-h-0 overflow-hidden" data-testid="agent-screen-panel">
            {renderLiveScreen()}
          </div>
        )}
      </div>
    </aside>
  )
}
