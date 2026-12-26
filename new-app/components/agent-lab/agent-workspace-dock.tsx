'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Download,
  File,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  GitCompare,
  Globe,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Minus,
  Music,
  RefreshCw,
  Sparkles,
  Terminal,
  Upload,
  Video,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { isCodeFile, type AgentWorkspaceFile } from '@/components/agent-lab/agent-file-code-viewer'
import { cleanUploadedFilename } from '@/lib/agent-lab/repeat'
import { type ActivityEntry } from '@/components/agent-lab/agent-activity-panel'
import { cn } from '@/lib/utils'
import { workspaceFileUrl } from '@/lib/agent-lab/file-url'
import { classifyPreviewUrl } from '@/lib/agent-lab/preview-url'
import { CopyAction } from '@/components/agent-lab/copy-action'
import { AllTasksView, ScheduleView } from '@/components/agent-lab/agent-plan-views'
import { CalendarClock, ChevronUp, EyeOff } from 'lucide-react'

export type WorkspaceDockTab = 'work' | 'files' | 'activity' | 'changes' | 'preview' | 'screen' | 'tasks' | 'schedule'

export type FileDiffEntry = {
  path: string
  added: number
  removed: number
  summary?: string
}

export type WorkspaceTaskItem = DockTaskEntry
export type DockTaskEntry = {
  id: string
  title: string
  status: 'running' | 'done' | 'scheduled' | 'queued'
  meta?: string
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function fileTypeIcon(name: string) {
  const lower = name.toLowerCase()
  if (/\.(png|jpe?g|gif|webp|svg|bmp|ico|heic)$/.test(lower)) return <ImageIcon className="size-3.5 shrink-0 text-emerald-600" />
  if (/\.(mp4|mov|m4v|webm|mkv|avi)$/.test(lower)) return <Video className="size-3.5 shrink-0 text-violet-600" />
  if (/\.(mp3|wav|m4a|ogg|oga|flac|aac|opus)$/.test(lower)) return <Music className="size-3.5 shrink-0 text-pink-600" />
  if (/\.(csv|tsv|xlsx|xls|ods)$/.test(lower)) return <FileSpreadsheet className="size-3.5 shrink-0 text-green-600" />
  if (/\.(zip|tar|gz|tgz|7z|rar)$/.test(lower)) return <FileArchive className="size-3.5 shrink-0 text-amber-600" />
  if (isCodeFile(name)) return <FileCode2 className="size-3.5 shrink-0 text-blue-600" />
  if (/\.(pdf|docx?|txt|md|markdown|rtf)$/.test(lower)) return <FileText className="size-3.5 shrink-0 text-sky-600" />
  return <File className="size-3.5 shrink-0 text-slate-500" />
}

type TreeNode = {
  name: string
  path: string
  isDir: boolean
  children: TreeNode[]
  file?: AgentWorkspaceFile
}

function buildFileTree(files: AgentWorkspaceFile[], stripPrefix?: string, cleanLeaf = false): TreeNode[] {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] }
  for (let fi = 0; fi < files.length; fi++) {
    const f = files[fi]
    let rel = f.name.replace(/^\/+/, '')
    if (stripPrefix && rel.toLowerCase().startsWith(stripPrefix.toLowerCase())) {
      rel = rel.slice(stripPrefix.length)
    }
    const parts = rel.split('/').filter(Boolean)
    if (!parts.length) continue
    let cur = root
    let acc = ''
    for (let i = 0; i < parts.length; i++) {
      const isLast = i === parts.length - 1
      const part = isLast && cleanLeaf ? cleanUploadedFilename(parts[i]) : parts[i]
      acc = acc ? `${acc}/${part}` : part
      if (!isLast) {
        let next = cur.children.find((c) => c.isDir && c.name === part)
        if (!next) {
          next = { name: part, path: acc, isDir: true, children: [] }
          cur.children.push(next)
        }
        cur = next
      } else {
        // Never silently drop a distinct file if two entries share a display name.
        cur.children.push({ name: part, path: `${acc}#${fi}`, isDir: false, children: [], file: f })
      }
    }
  }
  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name)))
    for (const n of nodes) if (n.isDir) sortNodes(n.children)
  }
  sortNodes(root.children)
  return root.children
}

function isUserUpload(f: AgentWorkspaceFile): boolean {
  const n = f.name.replace(/^\/+/, '').toLowerCase()
  return n.startsWith('inputs/') || n.startsWith('uploads/') || n.includes('/inputs/')
}

function FileTreeSection({
  title,
  icon,
  nodes,
  emptyLabel,
  selectedFile,
  onSelectFile,
  fileUrl,
  defaultOpen = true,
}: {
  title: string
  icon: ReactNode
  nodes: TreeNode[]
  emptyLabel: string
  selectedFile: AgentWorkspaceFile | null
  onSelectFile: (file: AgentWorkspaceFile) => void
  fileUrl: (name: string, download?: boolean) => string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [openDirs, setOpenDirs] = useState<Record<string, boolean>>({})

  const countFiles = (list: TreeNode[]): number =>
    list.reduce((acc, n) => acc + (n.isDir ? countFiles(n.children) : 1), 0)
  const total = countFiles(nodes)

  const renderNodes = (list: TreeNode[], depth: number): ReactNode =>
    list.map((node) => {
      if (node.isDir) {
        const dirOpen = openDirs[node.path] ?? true
        return (
          <div key={`d-${node.path}`}>
            <Button variant="custom"
              type="button"
              onClick={() => setOpenDirs((prev) => ({ ...prev, [node.path]: !dirOpen }))}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[11.5px] font-medium text-slate-700 hover:bg-slate-100/80 dark:text-foreground dark:hover:bg-muted/50"
            >
              {dirOpen ? <ChevronDown className="size-3 shrink-0 text-slate-400" /> : <ChevronRight className="size-3 shrink-0 text-slate-400" />}
              {dirOpen ? <FolderOpen className="size-3.5 shrink-0 text-amber-500" /> : <Folder className="size-3.5 shrink-0 text-amber-500" />}
              <span className="truncate">{node.name}</span>
            </Button>
            {dirOpen ? <div>{renderNodes(node.children, depth + 1)}</div> : null}
          </div>
        )
      }
      const f = node.file!
      const active = selectedFile?.name === f.name
      return (
        <div
          key={`f-${node.path}`}
          style={{ paddingLeft: `${16 + depth * 12}px` }}
          className={cn(
            'group flex items-center gap-1.5 rounded-md py-1 pr-1.5 text-left transition-colors',
            active ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-100' : 'hover:bg-slate-100/80 dark:hover:bg-muted/40',
          )}
        >
          <Button variant="custom"
            type="button"
            onClick={() => onSelectFile(f)}
            data-testid={`agent-file-row-${f.name}`}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            {fileTypeIcon(node.name)}
            <span className="truncate text-[11.5px] font-medium">{node.name}</span>
            {f.size ? <span className="ml-auto shrink-0 text-[10px] text-slate-400">{formatBytes(f.size)}</span> : null}
          </Button>
          <CopyAction
            text={f.name}
            label={'Copy file path ' + node.name}
            iconOnly
            className="text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-slate-700 max-md:opacity-100"
          />
          <Button
            size="icon-xs"
            variant="ghost"
            render={<a href={workspaceFileUrl(f, true)} download />}
            className="shrink-0 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-slate-200/70 hover:text-slate-700 max-md:size-11 max-md:opacity-100"
            aria-label={'Download ' + node.name}
          >
            <Download className="size-3" />
          </Button>
        </div>
      )
    })

  return (
    <div className="rounded-lg border border-slate-200/80 bg-white dark:border-border dark:bg-card">
      <Button variant="custom"
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-[11.5px] font-semibold text-slate-800 hover:bg-slate-50/80 dark:text-foreground dark:hover:bg-muted/30"
      >
        <span className="flex items-center gap-1.5">
          {open ? <ChevronDown className="size-3.5 text-slate-400" /> : <ChevronRight className="size-3.5 text-slate-400" />}
          {icon}
          <span>{title}</span>
        </span>
        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-medium">
          {total}
        </Badge>
      </Button>
      {open ? (
        <div className="border-t border-slate-100 px-1 py-1.5 dark:border-border/60">
          {nodes.length === 0 ? (
            <p className="px-2.5 py-2 text-[11px] text-muted-foreground">{emptyLabel}</p>
          ) : (
            renderNodes(nodes, 0)
          )}
        </div>
      ) : null}
    </div>
  )
}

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
  goalText,
  reasoningSummary,
  workingStatus,
  isCoding,
  computerActive,
  renderLiveScreen,
  terminalOpen,
  onToggleTerminal,
  terminalHasOutput,
  renderTerminal,
  onOpenScheduleSettings,
  terminalMinimized = false,
  onToggleTerminalMinimize,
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
  fileUrl: (name: string, download?: boolean) => string
  renderNonCodePreview?: (file: AgentWorkspaceFile) => ReactNode
  activityEntries: ActivityEntry[]
  changes: FileDiffEntry[]
  tasks: DockTaskEntry[]
  goalText?: string | null
  reasoningSummary?: string | null
  workingStatus?: string | null
  isCoding?: boolean
  computerActive?: boolean
  renderLiveScreen: () => ReactNode
  terminalOpen: boolean
  onToggleTerminal: (open: boolean) => void
  terminalHasOutput?: boolean
  renderTerminal?: () => ReactNode
  onOpenScheduleSettings?: () => void
  terminalMinimized?: boolean
  onToggleTerminalMinimize?: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState<string | null>(null)
  const [selectedCodeText, setSelectedCodeText] = useState('')
  const [loadedFileContent, setLoadedFileContent] = useState('')
  const [fileLoad, setFileLoad] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [fileReload, setFileReload] = useState(0)
  const [previewBlocked, setPreviewBlocked] = useState(false)
  const [explanation, setExplanation] = useState<string | null>(null)
  const [explaining, setExplaining] = useState(false)

  const uploadedFiles = useMemo(() => files.filter(isUserUpload), [files])
  const agentFiles = useMemo(() => files.filter((f) => !isUserUpload(f)), [files])
  const uploadTree = useMemo(() => buildFileTree(uploadedFiles, 'inputs/', true), [uploadedFiles])
  const agentTree = useMemo(() => buildFileTree(agentFiles, 'out/'), [agentFiles])

  const activeCodeFile = useMemo(() => {
    if (selectedFile && isCodeFile(selectedFile.name)) return selectedFile
    if (isCoding) {
      return agentFiles.find((f) => isCodeFile(f.name)) ?? null
    }
    return null
  }, [selectedFile, isCoding, agentFiles])

  // Load code content when activeCodeFile changes so plain-language explainer can translate it
  useEffect(() => {
    setLoadedFileContent('')
    if (!activeCodeFile) {
      setFileLoad('idle')
      return
    }
    let cancelled = false
    setFileLoad('loading')
    fetch(workspaceFileUrl(activeCodeFile), { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error('File unavailable')
        return r.text()
      })
      .then((txt) => {
        if (!cancelled) {
          setLoadedFileContent(txt.slice(0, 14000))
          setFileLoad('ready')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedFileContent('')
          setFileLoad('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeCodeFile, fileReload])

  const explainNow = useCallback(
    async (selectionOverride?: string) => {
      const code = loadedFileContent
      const sel = selectionOverride ?? selectedCodeText
      if (!code && !sel) return
      setExplaining(true)
      try {
        const res = await fetch('/api/agent-lab/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            filePath: activeCodeFile?.name,
            selection: sel || undefined,
          }),
        })
        const data = (await res.json().catch(() => ({}))) as { explanation?: string }
        if (data.explanation) setExplanation(data.explanation)
      } catch {
        setExplanation('Could not generate a plain-English explanation right now.')
      } finally {
        setExplaining(false)
      }
    },
    [loadedFileContent, selectedCodeText, activeCodeFile?.name],
  )

  // Auto-explain when a new code file is opened
  useEffect(() => {
    if (!activeCodeFile || !loadedFileContent) return
    setExplanation(null)
    void explainNow('')
  }, [activeCodeFile?.name, loadedFileContent, explainNow])

  const handleCodeMouseUp = () => {
    const sel = window.getSelection()?.toString()?.trim() ?? ''
    if (sel.length >= 12 && sel.length <= 4000) {
      setSelectedCodeText(sel)
      void explainNow(sel)
    }
  }

  const codeViewer = activeCodeFile ? (
    <div className="flex h-full min-h-0 flex-col" onMouseUp={handleCodeMouseUp} data-testid="dock-code-viewer">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-border/80 bg-[#f8fafc] px-3 py-1.5 text-[11px] dark:bg-muted/30">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 font-medium text-foreground">
          {activeTab === 'files' ? (
            <Button size="xs" variant="ghost" onClick={() => onSelectFile(null)} className="h-7 px-2 text-xs max-md:h-11">
              ← Back to tree
            </Button>
          ) : <Code2 className="size-3.5 shrink-0 text-blue-600" />}
          <span className="truncate" title={activeCodeFile.name}>{activeCodeFile.name.split('/').pop()}</span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5">
          <CopyAction text={loadedFileContent} label="Copy code" disabled={fileLoad !== 'ready'} testId="copy-code" />
          <CopyAction text={activeCodeFile.name} label="Copy file path" testId="copy-file-path" />
          <Button size="icon-xs" variant="ghost" render={<a href={workspaceFileUrl(activeCodeFile, true)} download />} aria-label="Download file" title="Download file" className="max-md:size-11">
            <Download className="size-3.5" />
          </Button>
        </span>
      </div>
      <div className="min-h-0 flex-1 bg-[#0f172a] text-slate-100">
        <ScrollArea className="h-full">
          <pre className="p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words select-text">
            {fileLoad === 'error' ? (
              <span className="flex flex-col items-start gap-2 font-sans text-slate-200" role="alert">
                Could not load this file.
                <Button size="xs" variant="secondary" onClick={() => setFileReload((n) => n + 1)}>Try again</Button>
              </span>
            ) : fileLoad === 'ready' ? (loadedFileContent || <span className="text-slate-400">This file is empty.</span>) : 'Loading code…'}
          </pre>
        </ScrollArea>
      </div>
    </div>
  ) : null

  const previewTarget = loadedPreviewUrl
    ? classifyPreviewUrl(loadedPreviewUrl, typeof window !== 'undefined' ? window.location.origin : 'https://transovo.ai')
    : null

  useEffect(() => {
    setPreviewBlocked(false)
    if (!loadedPreviewUrl) return
    const onViolation = (e: SecurityPolicyViolationEvent) => {
      if (e.effectiveDirective === 'frame-src' || e.effectiveDirective === 'child-src') setPreviewBlocked(true)
    }
    document.addEventListener('securitypolicyviolation', onViolation)
    return () => document.removeEventListener('securitypolicyviolation', onViolation)
  }, [loadedPreviewUrl])

  const currentStep = useMemo(
    () => activityEntries.find((e) => e.status === 'running') ?? activityEntries[0] ?? null,
    [activityEntries],
  )

  return (
    <aside
      data-testid="agent-workspace-dock"
      className={cn(
        'flex h-full min-h-0 flex-col border-l border-slate-200/90 bg-[#f8fafd] transition-[width] duration-200 dark:border-border dark:bg-card',
        expanded ? 'w-[540px] lg:w-[620px]' : 'w-[370px] lg:w-[410px] xl:w-[440px]',
      )}
    >
      {/* Top tab header */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-slate-200/85 bg-white px-2.5 py-2 dark:border-border dark:bg-card">
        <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as WorkspaceDockTab)} className="min-w-0 flex-1">
          <TabsList className="grid h-8 w-full grid-cols-6 bg-slate-100/90 p-0.5 dark:bg-muted">
            <TabsTrigger value="work" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-work">
              <Sparkles className="size-3" />
              <span className="truncate">Work</span>
            </TabsTrigger>
            <TabsTrigger value="files" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-files">
              <Folder className="size-3" />
              <span className="truncate">Files</span>
            </TabsTrigger>
            <TabsTrigger value="changes" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-changes">
              <GitCompare className="size-3" />
              <span className="truncate">Diff</span>
            </TabsTrigger>
            <TabsTrigger value="preview" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-preview">
              <Globe className="size-3" />
              <span className="truncate">Preview</span>
            </TabsTrigger>
            <TabsTrigger value="screen" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-screen">
              <Monitor className="size-3" />
              <span className="truncate">Screen</span>
            </TabsTrigger>
            <TabsTrigger value="activity" className="h-7 gap-1 px-1 text-[10.5px]" data-testid="dock-tab-activity">
              <Activity className="size-3" />
              <span className="truncate">Steps</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Restore panel width' : 'Expand panel width'}
            className="text-slate-500 hover:text-slate-900"
          >
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            onClick={onClose}
            aria-label="Collapse right panel"
            data-testid="dock-close-btn"
            className="text-slate-500 hover:text-slate-900"
          >
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* SECTION 1 (TOP, LARGER BOX): Switches with the work or user-clicked tab */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white dark:bg-card" data-testid="right-panel-top-box">
        {activeTab === 'work' ? (
          activeCodeFile ? (
            codeViewer
          ) : computerActive ? (
            <div className="flex h-full min-h-0 flex-col">{renderLiveScreen()}</div>
          ) : (
            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-3 p-3.5">
                <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50/70 via-white to-slate-50 p-3.5 dark:border-border dark:from-blue-950/20 dark:via-card dark:to-card">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex size-7 items-center justify-center rounded-lg',
                          workingStatus ? 'bg-blue-600 text-white' : 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200',
                        )}
                      >
                        {workingStatus ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-foreground">
                          {workingStatus ? workingStatus : `${agentName} is ready`}
                        </p>
                        <p className="text-[10.5px] text-slate-500">
                          {workingStatus
                            ? 'Live workspace view — switches automatically when writing code or using the browser'
                            : 'Send a message, attach audio/video/files, or open Files above'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Visual summary of recent workspace deliverables / active items */}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="custom"
                    type="button"
                    onClick={() => onTabChange('files')}
                    className="flex flex-col items-start gap-1 rounded-xl border border-slate-200/80 bg-white p-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50/30 dark:border-border dark:bg-card"
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-foreground">
                      <Folder className="size-3.5 text-blue-600" /> Workspace Files
                    </span>
                    <span className="text-[10.5px] text-slate-500">
                      {uploadedFiles.length} uploaded · {agentFiles.length} returned
                    </span>
                  </Button>
                  <Button variant="custom"
                    type="button"
                    onClick={() => onTabChange('screen')}
                    className="flex flex-col items-start gap-1 rounded-xl border border-slate-200/80 bg-white p-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50/30 dark:border-border dark:bg-card"
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-foreground">
                      <Monitor className="size-3.5 text-slate-600" /> Live Screen
                    </span>
                    <span className="text-[10.5px] text-slate-500">
                      {computerActive ? 'Active now' : 'Idle — click to view'}
                    </span>
                  </Button>
                </div>

                {agentFiles.length > 0 ? (
                  <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-border dark:bg-card">
                    <div className="mb-1.5 flex items-center justify-between">
                      <p className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">Latest from {agentName}</p>
                      <Button variant="custom" type="button" onClick={() => onTabChange('files')} className="text-[10.5px] font-medium text-blue-600 hover:underline">
                        Open tree
                      </Button>
                    </div>
                    <div className="space-y-1">
                      {agentFiles.slice(0, 4).map((f) => (
                        <Button variant="custom"
                          key={f.name}
                          type="button"
                          onClick={() => {
                            onSelectFile(f)
                            if (!isCodeFile(f.name)) onTabChange('files')
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] hover:bg-slate-50 dark:hover:bg-muted/40"
                        >
                          {fileTypeIcon(f.name)}
                          <span className="truncate font-medium text-slate-800 dark:text-foreground">{f.name.split('/').pop()}</span>
                          {f.size ? <span className="ml-auto shrink-0 text-[10px] text-slate-400">{formatBytes(f.size)}</span> : null}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </ScrollArea>
          )
        ) : null}

        {activeTab === 'files' ? (
          selectedFile ? (
            isCodeFile(selectedFile.name) ? (
              codeViewer
            ) : (
              <div className="flex h-full min-h-0 flex-col">
                <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-[#f8fafc] px-3 py-2 dark:bg-muted/30">
                  <Button size="xs" variant="ghost" onClick={() => onSelectFile(null)} className="h-7 px-2 text-xs">
                    ← Back to tree
                  </Button>
                  <span className="truncate text-xs font-medium text-foreground">{selectedFile.name.split('/').pop()}</span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    <CopyAction text={selectedFile.name} label="Copy file path" testId="copy-file-path" />
                    <Button size="icon-xs" variant="ghost" render={<a href={workspaceFileUrl(selectedFile, true)} download />} aria-label="Download file" className="max-md:size-11">
                      <Download className="size-3.5" />
                    </Button>
                  </span>
                </div>
                <ScrollArea className="min-h-0 flex-1 p-3">
                  {renderNonCodePreview ? renderNonCodePreview(selectedFile) : null}
                </ScrollArea>
              </div>
            )
          ) : (
            <div className="flex h-full min-h-0 flex-col">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">Workspace Files</p>
                  <p className="truncate text-[10.5px] text-muted-foreground">
                    {uploadedFiles.length} uploaded · {agentFiles.length} from {agentName}
                  </p>
                </div>
                <Button size="icon-xs" variant="ghost" onClick={onRefreshFiles} aria-label="Refresh files">
                  <RefreshCw className="size-3.5" />
                </Button>
              </div>

              <ScrollArea className="min-h-0 flex-1 p-2.5">
                <div className="space-y-2.5" data-testid="agent-files-tree">
                  <FileTreeSection
                    title="Your uploads"
                    icon={<Upload className="size-3.5 text-blue-600" />}
                    nodes={uploadTree}
                    emptyLabel="Files you attach in chat appear here."
                    selectedFile={selectedFile}
                    onSelectFile={onSelectFile}
                    fileUrl={fileUrl}
                    defaultOpen
                  />
                  <FileTreeSection
                    title={`Files from ${agentName}`}
                    icon={<Sparkles className="size-3.5 text-emerald-600" />}
                    nodes={agentTree}
                    emptyLabel={`Files ${agentName} creates or returns appear here.`}
                    selectedFile={selectedFile}
                    onSelectFile={onSelectFile}
                    fileUrl={fileUrl}
                    defaultOpen
                  />
                </div>
              </ScrollArea>
            </div>
          )
        ) : null}

        {activeTab === 'changes' ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-border/70 px-3 py-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Changes &amp; Diff</p>
                <p className="text-[10.5px] text-muted-foreground">File edits made by {agentName}</p>
              </div>
              <Badge variant="outline" className="text-[10.5px]">{changes.length} files</Badge>
            </div>
            <ScrollArea className="min-h-0 flex-1 p-3">
              {changes.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-[#fafcff] px-4 py-8 text-center dark:bg-muted/20">
                  <GitCompare className="mb-2 size-5 text-muted-foreground/70" />
                  <p className="text-xs font-medium text-foreground">No file diffs yet</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    When {agentName} edits code or files, additions and removals appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {changes.map((c) => (
                    <div key={c.path} className="rounded-lg border border-border bg-white p-2.5 dark:bg-card">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11.5px] font-medium text-foreground">{c.path}</span>
                        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                          <span className="text-emerald-600">+{c.added}</span>
                          <span className="text-red-500">-{c.removed}</span>
                        </span>
                      </div>
                      {c.summary ? <p className="mt-1 text-[11px] text-muted-foreground">{c.summary}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        ) : null}

        {activeTab === 'preview' ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 items-center gap-1.5 border-b border-border/70 bg-[#f8fafc] px-2.5 py-2 dark:bg-muted/30">
              <Input
                value={previewUrl}
                onChange={(e) => setPreviewUrl(e.target.value)}
                placeholder="https://… or /app/agent-lab/pages/…"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    setPreviewBlocked(false)
                    setLoadedPreviewUrl(previewUrl.trim() || null)
                  }
                }}
                className="h-7 flex-1 bg-white text-xs dark:bg-background"
              />
              <Button size="xs" className="h-7 bg-blue-600 px-2.5 text-[11px] text-white hover:bg-blue-700" onClick={() => { setPreviewBlocked(false); setLoadedPreviewUrl(previewUrl.trim() || null) }}>
                Load
              </Button>
            </div>
            <div className="min-h-0 flex-1 bg-slate-50/70 p-2.5 dark:bg-muted/20">
              {previewTarget && previewTarget.kind === 'embed' && !previewBlocked ? (
                <iframe
                  src={previewTarget.url}
                  title="Live app preview"
                  className="h-full w-full rounded-lg border border-border bg-white"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  onError={() => setPreviewBlocked(true)}
                />
              ) : previewTarget ? (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-white px-5 text-center shadow-2xs dark:bg-card" data-testid="preview-fallback" role="status">
                  <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 dark:bg-blue-950/40">
                    <Globe className="size-5" />
                  </span>
                  <p className="text-xs font-semibold text-foreground">
                    {previewTarget.kind === 'invalid' ? 'Enter a valid web address' : 'This page opens in a separate tab'}
                  </p>
                  <p className="mt-1 max-w-xs break-words text-[11px] leading-relaxed text-muted-foreground">
                    {previewTarget.kind === 'invalid'
                      ? 'Use a full address starting with https:// or a page within Transovo.'
                      : 'For your security, external websites cannot be embedded in this panel. You can still view the page safely in a new tab.'}
                  </p>
                  {previewTarget.kind !== 'invalid' ? (
                    <>
                      <p className="mt-2 max-w-full truncate text-[11px] font-medium text-foreground">{previewTarget.url}</p>
                      <Button size="sm" className="mt-3 max-md:h-11" render={<a href={previewTarget.url} target="_blank" rel="noopener noreferrer" />}>
                        Open in new tab <ArrowUpRight className="size-3.5" />
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white px-4 text-center dark:bg-card">
                  <Globe className="mb-2 size-5 text-blue-600/80" />
                  <p className="text-xs font-medium text-foreground">No preview URL loaded</p>
                  <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                    Paste a local or staging URL above to preview an app your agent built.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {activeTab === 'tasks' ? <AllTasksView tasks={tasks} agentName={agentName} /> : null}

        {activeTab === 'schedule' ? <ScheduleView agentId={agentId} agentName={agentName} onManage={onOpenScheduleSettings} /> : null}

        {activeTab === 'screen' ? (
          <div className="flex h-full min-h-0 flex-col">{renderLiveScreen()}</div>
        ) : null}

        {activeTab === 'activity' ? (
          <div className="flex h-full min-h-0 flex-col" data-testid="agent-activity-panel">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">Activity</p>
                <p className="truncate text-[10.5px] text-muted-foreground">{agentName} · live steps &amp; tool calls</p>
              </div>
              <Button size="xs" variant="ghost" className="h-7 gap-1 text-[11px]" render={<Link href={agentId ? `/app/agent-lab/activity?agent=${encodeURIComponent(agentId)}` : '/app/agent-lab/activity'} />} nativeButton={false}>
                  Full log <ArrowUpRight className="size-3" />
              </Button>
            </div>
            <ScrollArea className="min-h-0 flex-1 px-3 py-2.5">
              {activityEntries.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-[#fafcff] px-4 py-8 text-center dark:bg-muted/20">
                  <Activity className="mb-2 size-5 text-muted-foreground/70" />
                  <p className="text-xs font-medium text-foreground">No steps recorded yet</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Tool calls, file edits, and agent steps appear here as the conversation runs.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activityEntries.map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-border/80 bg-[#fafcff] p-2.5 dark:bg-muted/20">
                      <div className="flex items-start gap-2">
                        {entry.status === 'running' ? (
                          <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-blue-600" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] font-medium text-foreground">{entry.title}</p>
                          {entry.detail ? <p className="mt-0.5 line-clamp-3 text-[11px] text-muted-foreground">{entry.detail}</p> : null}
                        </div>
                        {entry.at ? <span className="shrink-0 text-[10px] text-muted-foreground">{entry.at}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        ) : null}
      </div>

      {/* SECTION 2 (BOTTOM, FIRST SMALLER BOX — STAYS IN PLACE): Goal + Steps + Streamed Thinking Summary */}
      <div
        className="shrink-0 border-t border-slate-200/90 bg-white px-3 py-2.5 dark:border-border dark:bg-card"
        data-testid="right-panel-plan-box"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-foreground">
            <ListChecks className="size-3.5 text-blue-600" />
            Tasks &amp; Plan
          </span>
          <span className="ml-auto flex items-center gap-1">
            <Button size="xs" variant={activeTab === 'tasks' ? 'secondary' : 'ghost'} aria-pressed={activeTab === 'tasks'} onClick={() => onTabChange('tasks')} data-testid="dock-open-all-tasks" className="text-[11px] max-md:h-11">
              <ListChecks className="size-3" /> All tasks{tasks.length ? ' (' + tasks.length + ')' : ''}
            </Button>
            <Button size="xs" variant={activeTab === 'schedule' ? 'secondary' : 'ghost'} aria-pressed={activeTab === 'schedule'} onClick={() => onTabChange('schedule')} data-testid="dock-open-schedule" className="text-[11px] max-md:h-11">
              <CalendarClock className="size-3" /> Schedule
            </Button>
          </span>
          {workingStatus ? (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-blue-600">
              <Loader2 className="size-3 animate-spin" />
              Live
            </span>
          ) : null}
        </div>

        <div className="mt-1.5 max-h-32 space-y-1.5 overflow-y-auto pr-0.5">
          {goalText ? (
            <p className="line-clamp-2 text-[11.5px] font-medium text-slate-900 dark:text-foreground">{goalText}</p>
          ) : (
            <p className="text-[11px] text-slate-500">Ask {agentName} to start a task — its goal and step breakdown appear here.</p>
          )}

          {tasks.length > 0 ? (
            <div className="space-y-1">
              {tasks.slice(0, 4).map((t) => (
                <div key={t.id} className="flex items-center gap-1.5 text-[11px]">
                  {t.status === 'done' ? (
                    <CheckCircle2 className="size-3 shrink-0 text-emerald-600" />
                  ) : t.status === 'running' ? (
                    <Loader2 className="size-3 shrink-0 animate-spin text-blue-600" />
                  ) : (
                    <Clock className="size-3 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate text-slate-700 dark:text-muted-foreground">{t.title}</span>
                </div>
              ))}
            </div>
          ) : currentStep ? (
            <div className="flex items-center gap-1.5 text-[11px]">
              {currentStep.status === 'running' ? (
                <Loader2 className="size-3 shrink-0 animate-spin text-blue-600" />
              ) : (
                <CheckCircle2 className="size-3 shrink-0 text-emerald-600" />
              )}
              <span className="truncate text-slate-700 dark:text-muted-foreground">{currentStep.title}</span>
            </div>
          ) : null}

          {reasoningSummary ? (
            <div
              className="rounded-lg border border-blue-100 bg-blue-50/50 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700 dark:border-blue-900/40 dark:bg-blue-950/20 dark:text-slate-200"
              data-testid="thinking-summary-stream"
            >
              <span className="mr-1 font-semibold text-blue-700 dark:text-blue-300">Thinking summary:</span>
              {reasoningSummary}
            </div>
          ) : null}
        </div>
      </div>

      {/* SECTION 3 (BOTTOM, SECOND SMALLER BOX — STAYS IN PLACE): Plain-Language Code / Work Explanation */}
      <div
        className="shrink-0 border-t border-slate-200/90 bg-[#fafcff] px-3 py-2.5 dark:border-border dark:bg-muted/20"
        data-testid="right-panel-explain-box"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-foreground">
            <BookOpen className="size-3.5 text-emerald-600" />
            {activeCodeFile ? 'Plain-English Code Guide' : 'What This Means'}
          </span>
          {activeCodeFile ? (
            <Button
              size="xs"
              variant="ghost"
              className="h-6 px-1.5 text-[10.5px] text-slate-600"
              onClick={() => void explainNow()}
              disabled={explaining}
            >
              {explaining ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
            </Button>
          ) : null}
        </div>
        <div className="mt-1 max-h-28 overflow-y-auto text-[11.5px] leading-relaxed text-slate-600 dark:text-muted-foreground">
          {activeCodeFile ? (
            explaining ? (
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Loader2 className="size-3 animate-spin text-blue-600" /> Translating {selectedCodeText ? 'highlighted lines' : activeCodeFile.name.split('/').pop()}…
              </span>
            ) : explanation ? (
              <p className="whitespace-pre-line">{explanation}</p>
            ) : (
              <p>Open any code file or highlight lines above to see a plain-English explanation.</p>
            )
          ) : (
            <p>
              {workingStatus
                ? `${agentName} is currently working: ${workingStatus}. When it opens or writes code, this box automatically explains what the code does in plain English.`
                : currentStep?.detail || currentStep?.title || `When ${agentName} works on code or tasks, this box translates what is happening into plain, everyday English.`}
            </p>
          )}
        </div>
      </div>

      {/* TERMINAL AT THE BOTTOM OF THE RIGHT PANEL — closed by default unless real output or user opens it */}
      <div className="shrink-0 border-t border-slate-200/90 bg-white dark:border-border dark:bg-card" data-testid="right-panel-terminal-slot">
        <div className="flex h-9 w-full items-center justify-between gap-1 px-3 text-[11px] font-medium text-slate-700 max-md:h-12 dark:text-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <Terminal className="size-3.5 text-blue-600" />
            <span>Terminal</span>
            {terminalHasOutput ? (
              <span className="inline-block size-1.5 rounded-full bg-emerald-500" aria-label="Has output" />
            ) : null}
            {terminalOpen && terminalMinimized ? <span className="truncate text-[10.5px] font-normal text-muted-foreground">Minimized · session kept</span> : null}
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            {terminalOpen ? (
              <>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={onToggleTerminalMinimize}
                  aria-expanded={!terminalMinimized}
                  aria-label={terminalMinimized ? 'Restore terminal' : 'Minimize terminal'}
                  title={terminalMinimized ? 'Restore the terminal to its previous size' : 'Minimize terminal and keep this session running'}
                  data-testid="right-panel-terminal-minimize"
                  className="text-[10.5px] text-muted-foreground max-md:h-11"
                >
                  {terminalMinimized ? <ChevronUp className="size-3.5" /> : <Minus className="size-3.5" />}
                  {terminalMinimized ? 'Restore' : 'Minimize'}
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => onToggleTerminal(false)}
                  aria-label="Hide terminal"
                  title="Hide terminal panel"
                  data-testid="right-panel-terminal-bar"
                  className="text-[10.5px] text-muted-foreground max-md:h-11"
                >
                  <EyeOff className="size-3.5" /> Hide
                </Button>
              </>
            ) : (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onToggleTerminal(true)}
                aria-label="Open terminal"
                data-testid="right-panel-terminal-bar"
                className="text-[10.5px] text-muted-foreground max-md:h-11"
              >
                <ChevronUp className="size-3.5" /> Open
              </Button>
            )}
          </span>
        </div>
        {terminalOpen && renderTerminal ? (
          <div
            className={cn('h-48 border-t border-slate-200/80 dark:border-border', terminalMinimized && 'hidden')}
            hidden={terminalMinimized}
            data-testid="agent-terminal-dock"
          >
            {renderTerminal()}
          </div>
        ) : null}
      </div>
    </aside>
  )
}
