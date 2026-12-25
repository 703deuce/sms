'use client'

/**
 * Transovo Code — dedicated AI coding agent workspace (John Jones, Dec 24 2026).
 * Matches the Harbor Light + shadcn/ui visual system of Chat, Images, and Builder.
 * Every control is wired to real existing AgentLab / Builder backend endpoints:
 * - Projects list: GET /api/agent-lab/builder/projects
 * - Conversations & SSE runs: /api/agent-lab/conversations, /live, /messages, /queue, /stop
 * - Files & diffs (Keep / Roll back): /api/agent-lab/builder/files, /api/agent-lab/builder/changes
 * - Preview & Live browser: /api/agent-lab/builder/previews + LiveScreen
 * - GitHub connect / repos / push: /api/agent-lab/builder/github/*
 * - In-thread questions / approvals: /api/agent-lab/builder/questions
 */

import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArrowRight,
  ArrowUp,
  AtSign,
  Bell,
  BellOff,
  Check,
  Cloud,
  Columns2,
  Command,
  Copy,
  Download,
  Gauge,
  GitFork,
  Globe,
  Keyboard,
  LayoutDashboard,
  Link2,
  Maximize2,
  MessageSquare,
  MessageCircleQuestion,
  Minimize2,
  MoreHorizontal,
  Palette,
  Quote,
  RotateCcw,
  PhoneCall,
  SlidersHorizontal,
  Wrench,
  ChevronDown,
  Code2,
  Eye,
  FileCode2,
  FileDiff,
  FolderGit2,
  FolderOpen,
  GitBranch,
  History,
  ListChecks,
  Loader2,
  Menu,
  Monitor,
  Paperclip,
  Pencil,
  FilePlus2,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Slash,
  Sparkles,
  Square,
  Terminal,
  Undo2,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Kbd } from '@/components/ui/kbd'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { Textarea } from '@/components/ui/textarea'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { CustomerThread, VoiceButton } from '@/components/agent-lab/agent-lab-chat'
import { InlineDiffBubble, inlineEditFromItem } from '@/components/agent-lab/code/code-inline-diff'
import { StepNote, statusLineByItem } from '@/components/agent-lab/code/code-step-note'
import { AgentQuestionCard, type QuestionPending } from '@/components/agent-lab/agent-lab-question-card'
import { HarborPulseDot, HarborShimmer } from '@/components/agent-lab/builder/harbor-ui'
import { codeAction, useChanges } from '@/components/agent-lab/builder/code-mode/api'
import { CodePanel, type CodeFile } from '@/components/agent-lab/builder/code-mode/code-panel'
import { DiffView } from '@/components/agent-lab/builder/code-mode/diff-view'
import { GitHubExportPanel } from '@/components/agent-lab/builder/panels/github-export-panel'
import {
  applyBuilderEvent,
  EMPTY_PREVIEW_STATE,
  mergeBuilderItems,
  mergePreviews,
  previewsIn,
  visibleBuilderItems,
  type BuilderEvent,
  type BuilderItem,
  type PreviewState,
} from '@/lib/agent-lab/builder'
import type { RuntimeErrorItem } from '@/lib/agent-lab/builder-ux'
import { CodePreview } from '@/components/agent-lab/code/code-preview'
import { previewBase } from '@/components/agent-lab/agent-lab-preview-card'
import { latestTurn, liveEdits, pendingFiles } from '@/lib/agent-lab/builder-code'
import { deriveProgress } from '@/lib/agent-lab/progress'
import { CodeTerminal } from '@/components/agent-lab/code/code-terminal'
import {
  CODE_THEMES,
  CodeCommandPalette,
  CodeShortcutsDialog,
  PALETTE_ICONS,
  type CodeThemeId,
  type PaletteAction,
} from '@/components/agent-lab/code/code-command-palette'
import {
  CodeBuiltInBrowser,
  CodeModesPopover,
  CodeOverviewPanel,
  CodeSplitSessionPane,
  CodeWorkspaceHub,
  type CodeAgentMode,
  type CodeEffortLevel,
  type CodeOutputStyle,
  type CodePermissionMode,
  type HubTab,
} from '@/components/agent-lab/code/code-workspace-hub'
import { copyText } from '@/lib/copy'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type CodeProject = {
  id: string
  title?: string
  name?: string
  status?: string
  updated_at?: string
  created_at?: string
  updatedAt?: string
  createdAt?: string
  preview_url?: string | null
  published_url?: string | null
  publishedUrl?: string | null
}

type RightTab = 'files' | 'changes' | 'preview' | 'browser' | 'overview' | 'tasks' | 'github'

const STARTER_PROMPTS = [
  {
    tag: 'FULL-STACK',
    label: 'Next.js SaaS dashboard with auth & Postgres schema',
    prompt: 'Build a clean Next.js TypeScript SaaS dashboard with sidebar navigation, KPI cards, Postgres schema, and API routes.',
  },
  {
    tag: 'API',
    label: 'REST API with Zod validation and unit tests',
    prompt: 'Create a TypeScript REST API service with Zod request validation, clean error handling, and Vitest unit tests.',
  },
  {
    tag: 'UI',
    label: 'Interactive data table with filters, search & CSV export',
    prompt: 'Build a responsive shadcn/ui data table component with instant search, column filters, sorting, and CSV export.',
  },
  {
    tag: 'WORKFLOW',
    label: 'Webhook ingestion worker with retry queue & logs',
    prompt: 'Build a webhook receiver with HMAC signature verification, idempotent job queue, and a live delivery log view.',
  },
]

function CodeBrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#06B6D4] text-white shadow-[0_4px_12px_-2px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] ring-1 ring-blue-500/25',
        className,
      )}
      aria-hidden
    >
      <Code2 className="size-4" />
    </span>
  )
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
  } catch {
    return 'America/New_York'
  }
}

function formatShortWhen(ts?: string): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    if (Number.isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'America/New_York',
    }).format(d)
  } catch {
    return ''
  }
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}


/** Projects saved without a name all read "New project"; tell them apart by their published site or created date. */
function projectMeta(p: CodeProject): string {
  const when = p.updatedAt || p.updated_at || p.createdAt || p.created_at
  const d = when ? new Date(when) : null
  const date = d && !Number.isNaN(d.getTime())
    ? `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : ''
  const state = p.publishedUrl || p.published_url ? 'Published' : 'Draft'
  return [date, state, `#${p.id.slice(0, 6)}`].filter(Boolean).join(' · ')
}

function projectLabel(p: CodeProject): string {
  const raw = (p.title || p.name || '').trim()
  if (raw && raw !== 'New project' && raw !== 'Untitled project') return raw
  const site = p.publishedUrl || p.published_url
  if (site) {
    try {
      const host = new URL(site).hostname.split('.')[0]
      if (host) return host.replace(/-[a-z0-9]{4}$/i, '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    } catch {
      /* fall through to the date */
    }
  }
  const when = p.createdAt || p.created_at || p.updatedAt || p.updated_at
  const d = when ? new Date(when) : null
  if (d && !Number.isNaN(d.getTime())) {
    return `Untitled project`
  }
  return raw || 'Untitled project'
}


const SLASH_COMMANDS = [
  { cmd: '/files', hint: 'Show the file explorer and editor' },
  { cmd: '/preview', hint: 'Show the running app preview' },
  { cmd: '/browser', hint: 'Open built-in browser for docs and sites' },
  { cmd: '/overview', hint: 'Open session overview (changes, plan, PRs)' },
  { cmd: '/changes', hint: 'Expand or collapse file diffs above composer' },
  { cmd: '/tasks', hint: 'Show or hide Plan, Tasks & Activity' },
  { cmd: '/terminal', hint: 'Show or hide the interactive terminal' },
  { cmd: '/github', hint: 'GitHub source control, push, and PRs' },
  { cmd: '/plan', hint: 'Toggle Ask before edits / Plan mode' },
  { cmd: '/skills', hint: 'Open Skills & MCP Connectors hub' },
  { cmd: '/connectors', hint: 'Manage MCP connectors & integrations' },
  { cmd: '/review', hint: 'Open Code Review & Security tools' },
  { cmd: '/split', hint: 'Toggle split view of two sessions' },
  { cmd: '/search', hint: 'Find in the current conversation' },
  { cmd: '/export', hint: 'Export this conversation as Markdown' },
  { cmd: '/shortcuts', hint: 'Show keyboard shortcuts' },
  { cmd: '/rewind', hint: 'Rewind conversation & open turn restore' },
  { cmd: '/theme', hint: 'Cycle Code screen appearance theme' },
  { cmd: '/clear', hint: 'Clear composer draft' },
] as const

const ACTIVITY_ICON: Record<string, typeof Terminal> = {
  'Ran command': Terminal,
  'Edited file': Pencil,
  'Wrote file': FilePlus2,
  'Read file': FileText,
  'Checked image': Eye,
}

export function CodeWorkspace() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const projectId = searchParams.get('p') || ''
  const isMobile = useIsMobile()
  const sidebar = useSidebar()

  // Projects & GitHub status
  const [projects, setProjects] = useState<CodeProject[]>([])
  const [projectsError, setProjectsError] = useState<string | null>(null)
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [projectQuery, setProjectQuery] = useState('')
  const [projectsMenuOpen, setProjectsMenuOpen] = useState(false)
  const [ghUser, setGhUser] = useState<string | null>(null)
  const [ghBranch, setGhBranch] = useState<string | null>(null)

  // Active conversation / run state
  const [items, setItems] = useState<BuilderItem[]>([])
  const [status, setStatus] = useState<string>('idle')
  const [modelName, setModelName] = useState<string>('')
  const [title, setTitle] = useState<string>('New coding project')
  const [loadingChat, setLoadingChat] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<QuestionPending[]>([])
  const [pv, setPv] = useState<string[]>([])
  const [previewNames, setPreviewNames] = useState<Record<string, string>>({})
  const [previewState, setPreviewState] = useState<PreviewState>(EMPTY_PREVIEW_STATE)
  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeErrorItem[]>([])
  const [terminalOpen, setTerminalOpen] = useState(true)
  const [codeFiles, setCodeFiles] = useState<CodeFile[] | null>(null)
  const lastTs = useRef<string | null>(null)

  // Composer state
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [planFirst, setPlanFirst] = useState(false)
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const stopRecordingRef = useRef<(() => void) | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  // Right panel state (Files, Changes, Preview, GitHub)
  const [rightOpen, setRightOpen] = useState(true)
  const [rightTab, setRightTab] = useState<RightTab>('files')
  const [previewView, setPreviewView] = useState(false)
  const [changesOpen, setChangesOpen] = useState(false)
  const [tasksOpen, setTasksOpen] = useState(true)
  const [githubOpen, setGithubOpen] = useState(false)
  const [mobileRightOpen, setMobileRightOpen] = useState(false)
  const [selectedDiff, setSelectedDiff] = useState<{ seq: number; index: number; path: string } | null>(null)
  const [diffBusy, setDiffBusy] = useState(false)

  // New Code screen features state (all front-end, zero backend changes)
  const [mainView, setMainView] = useState<'files' | 'preview' | 'browser' | 'overview'>('files')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [hubOpen, setHubOpen] = useState(false)
  const [hubTab, setHubTab] = useState<HubTab>('skills')
  const [splitOpen, setSplitOpen] = useState(false)
  const [agentOnlyView, setAgentOnlyView] = useState(false)
  const [terminalMinimized, setTerminalMinimized] = useState(false)
  const [chatMinimized, setChatMinimized] = useState(false)
  const [themeId, setThemeId] = useState<CodeThemeId>('harbor-light')
  const [openFilePath, setOpenFilePath] = useState<string | null>(searchParams.get('file') || null)
  const [externalOpenFile, setExternalOpenFile] = useState<string | null>(searchParams.get('file') || null)

  // Session & Chat controls
  const [renamingSession, setRenamingSession] = useState(false)
  const [sessionNameInput, setSessionNameInput] = useState('')
  const [archivedIds, setArchivedIds] = useState<string[]>([])
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const [chatSearchQuery, setChatSearchQuery] = useState('')
  const [transcriptMode, setTranscriptMode] = useState<'normal' | 'thinking' | 'verbose'>('normal')
  const [sideQuestionOpen, setSideQuestionOpen] = useState(false)
  const [sideQuestionDraft, setSideQuestionDraft] = useState('')
  const [sideNotes, setSideNotes] = useState<{ q: string; at: string }[]>([])
  const [copiedDeepLink, setCopiedDeepLink] = useState(false)
  const [notificationsOn, setNotificationsOn] = useState(false)
  const [promptHistory, setPromptHistory] = useState<string[]>([])
  const [historyIdx, setHistoryIdx] = useState(-1)
  const [mentionOpen, setMentionOpen] = useState(false)
  const [diffCompareMode, setDiffCompareMode] = useState<'latest' | 'all' | 'uncommitted' | 'branch'>('latest')
  const [githubTab, setGithubTab] = useState<'push' | 'prs' | 'ai'>('push')
  const [steeredNotice, setSteeredNotice] = useState(false)
  const [companionView, setCompanionView] = useState<'preview' | 'browser' | 'overview' | null>(null)
  const [chatQuote, setChatQuote] = useState('')
  const [diffCommentText, setDiffCommentText] = useState('')
  const [rewindCutoff, setRewindCutoff] = useState<number | null>(null)
  const [mobileFocus, setMobileFocus] = useState<'both' | 'code' | 'chat'>('both')

  // Model, Mode & Permissions (persisted across sends)
  const [selectedModel, setSelectedModel] = useState('auto')
  const [agentMode, setAgentMode] = useState<CodeAgentMode>('agent')
  const [permissionMode, setPermissionMode] = useState<CodePermissionMode>('ask')
  const [effortLevel, setEffortLevel] = useState<CodeEffortLevel>('medium')
  const [outputStyle, setOutputStyle] = useState<CodeOutputStyle>('concise')
  const [plannerExecutor, setPlannerExecutor] = useState(false)
  const [deepReasoning, setDeepReasoning] = useState(false)

  // Editable Plan & Separate Task List & Project Rules
  const [explorerTab, setExplorerTab] = useState<'plan' | 'tasks' | 'activity'>('plan')
  const [editingPlan, setEditingPlan] = useState(false)
  const [customPlanSteps, setCustomPlanSteps] = useState<{ id: string; text: string; done: boolean }[]>([])
  const [newPlanStep, setNewPlanStep] = useState('')
  const [customTasks, setCustomTasks] = useState<{ id: string; text: string; done: boolean; kind: 'running' | 'background' }[]>([])
  const [newTaskText, setNewTaskText] = useState('')
  const [projectGoal, setProjectGoal] = useState('')
  const [projectNotes, setProjectNotes] = useState('')
  const [ignoreRules, setIgnoreRules] = useState('node_modules/\n.env*\ndist/')

  const running = status === 'running' || status === 'starting' || status === 'queued'
  const terminalCommands = useMemo(() => {
    const out: { id: string; command: string }[] = []
    for (const item of items) {
      if (item.type === 'action' && item.tool === 'bash' && typeof item.text === 'string' && item.text.trim()) {
        out.push({ id: item.id, command: item.text.trim() })
      }
    }
    return out
  }, [items])
  const activity = useMemo(() => {
    const verbs: Record<string, string> = { bash: 'Ran command', edit: 'Edited file', write: 'Wrote file', read: 'Read file', read_image: 'Checked image', skill: 'Loaded skill' }
    const out: { id: string; verb: string; label: string }[] = []
    for (const item of items) {
      if (item.type !== 'action') continue
      const tool = typeof item.tool === 'string' ? item.tool : ''
      const step = item.step && typeof item.step === 'object' ? (item.step as { label?: string; quiet?: boolean }) : null
      if (step?.quiet) continue
      const label = (typeof item.title === 'string' && item.title !== tool ? item.title : '') || step?.label || (typeof item.text === 'string' ? item.text.split('\n')[0] : '') || tool
      out.push({ id: item.id, verb: verbs[tool] || tool || 'Step', label })
    }
    return out.slice(-60)
  }, [items])
  const planSteps = useMemo(() => deriveProgress(items as never, running).plan, [items, running])
  const changes = useChanges(projectId, running, Boolean(projectId))
  const live = useMemo(() => liveEdits(items), [items])
  const visibleItems = useMemo(() => {
    const base = visibleBuilderItems(items, { running, hidden: new Set<string>() }).items
    return rewindCutoff !== null ? base.slice(0, rewindCutoff) : base
  }, [items, running, rewindCutoff])
  const statusLines = useMemo(() => statusLineByItem(visibleItems, running), [visibleItems, running])
  const pending = useMemo(() => pendingFiles(changes.state), [changes.state])
  const latestChangeTurn = useMemo(() => (changes.state ? latestTurn(changes.state.turns) : null), [changes.state])
  // Newest registered preview, turned into the real site URL. pv holds preview keys, not addresses.
  const activePreviewKey = pv.length ? pv[pv.length - 1] : null
  const activePreviewUrl = activePreviewKey ? previewBase(activePreviewKey) : null
  const activePreviewEntry = activePreviewKey ? previewState.previews.find((p) => p.key === activePreviewKey) ?? null : null
  const activeAppName = useMemo(() => {
    if (!activePreviewKey) return null
    if (previewNames[activePreviewKey]) return previewNames[activePreviewKey]
    if (!activePreviewUrl) return null
    const m = /\/preview\/[^/]+\/([^/?#]+)/.exec(activePreviewUrl)
    return m ? m[1] : null
  }, [activePreviewKey, activePreviewUrl, previewNames])

  // Load projects list + GitHub status once
  const loadProjects = useCallback(async () => {
    setLoadingProjects(true)
    try {
      const data = await apiJson<{ projects?: CodeProject[]; items?: CodeProject[] }>('/api/agent-lab/builder/projects')
      const list = Array.isArray(data.projects) ? data.projects : Array.isArray(data.items) ? data.items : []
      setProjects(list)
      setProjectsError(null)
    } catch (err) {
      setProjects([])
      setProjectsError(err instanceof Error ? err.message : 'Could not load projects')
    } finally {
      setLoadingProjects(false)
    }
  }, [])

  useEffect(() => {
    void loadProjects()
    const ghQuery = projectId ? `?chat=${encodeURIComponent(projectId)}` : ''
    fetch(`/api/agent-lab/builder/github/status${ghQuery}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { connected?: boolean; username?: string | null; branch?: string | null } | null) => {
        if (d?.connected && d.username) setGhUser(d.username)
        if (d?.branch) setGhBranch(d.branch)
      })
      .catch(() => null)
  }, [loadProjects, projectId])

  // Load files for active project
  const loadFiles = useCallback(async (id: string) => {
    if (!id) {
      setCodeFiles(null)
      return
    }
    try {
      const d = await apiJson<{ files?: CodeFile[] }>(`/api/agent-lab/builder/files?chat=${encodeURIComponent(id)}`)
      setCodeFiles(Array.isArray(d.files) ? d.files : [])
    } catch {
      setCodeFiles([])
    }
  }, [])

  // Load conversation history + connect SSE live stream when projectId changes
  useEffect(() => {
    if (!projectId) {
      setItems([])
      setStatus('idle')
      setTitle('New coding project')
      setQuestions([])
      setPv([])
      setPreviewNames({})
      setPreviewState(EMPTY_PREVIEW_STATE)
      setRuntimeErrors([])
      setCodeFiles(null)
      setSelectedDiff(null)
      setError(null)
      return
    }

    let alive = true
    let es: EventSource | null = null
    setLoadingChat(true)
    setError(null)
    lastTs.current = null

    const loadAndStream = async () => {
      try {
        const data = await apiJson<{
          items?: BuilderItem[]
          status?: string
          title?: string
          previews?: unknown
          questions?: QuestionPending[]
        }>(`/api/agent-lab/conversations/${encodeURIComponent(projectId)}`)
        if (!alive) return
        const nextItems = Array.isArray(data.items) ? data.items : []
        setItems(nextItems)
        setStatus(data.status || 'idle')
        if (typeof (data as { model?: string }).model === 'string') setModelName((data as { model?: string }).model || '')
        if (data.title) setTitle(data.title)
        if (Array.isArray(data.questions)) setQuestions(data.questions)
        setPv((prev) => mergePreviews(prev, previewsIn(nextItems)))
        const last = nextItems[nextItems.length - 1]
        if (typeof last?.at === 'string') lastTs.current = last.at
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (alive) setLoadingChat(false)
      }

      if (!alive) return
      void loadFiles(projectId)
      try {
        const reg = await apiJson<Omit<BuilderEvent, 'kind'> & { runtimeErrors?: unknown }>(`/api/agent-lab/builder/previews?chat=${encodeURIComponent(projectId)}`)
        if (alive && Array.isArray(reg.previews)) {
          setPreviewState((prev) => applyBuilderEvent(prev, { ...reg, kind: 'previews' }))
          const keys = reg.previews.map((p) => (p && typeof p === 'object' && 'key' in p ? (p as { key?: string }).key : undefined)).filter((k): k is string => typeof k === 'string' && k.length > 0)
          if (keys.length) setPv((prev) => mergePreviews(keys, prev))
          const names: Record<string, string> = {}
          for (const p of reg.previews) {
            if (p && typeof p === 'object' && typeof (p as { key?: string }).key === 'string' && typeof (p as { name?: string }).name === 'string') {
              names[(p as { key: string }).key] = (p as { name: string }).name
            }
          }
          if (Object.keys(names).length) setPreviewNames(names)
        }
        if (alive && Array.isArray(reg.runtimeErrors)) {
          setRuntimeErrors(reg.runtimeErrors.filter((e): e is RuntimeErrorItem => !!e && typeof e === 'object' && typeof (e as RuntimeErrorItem).summary === 'string'))
        }
      } catch {
        /* chat links remain the fallback */
      }

      const after = lastTs.current
      es = new EventSource(
        `/api/agent-lab/conversations/${encodeURIComponent(projectId)}/live${after ? `?after=${encodeURIComponent(after)}` : ''}`,
      )
      es.onmessage = (ev) => {
        if (!alive) return
        try {
          const msg = JSON.parse(ev.data) as {
            type?: string
            status?: string
            items?: BuilderItem[]
            questions?: QuestionPending[]
          }
          if (msg.status) setStatus(msg.status)
          if (Array.isArray(msg.items) && msg.items.length) {
            setItems((prev) => {
              const merged = mergeBuilderItems(prev, msg.items!)
              setPv((p) => mergePreviews(p, previewsIn(merged)))
              return merged
            })
            const tail = msg.items[msg.items.length - 1]
            if (typeof tail?.at === 'string') lastTs.current = tail.at
          }
          if (Array.isArray(msg.questions)) setQuestions(msg.questions)
          if (msg.status && msg.status !== 'running' && msg.status !== 'starting') {
            void loadFiles(projectId)
            void changes.refresh()
          }
        } catch {
          /* ignore malformed frame */
        }
      }
      es.addEventListener('builder', (ev) => {
        if (!alive) return
        try {
          const d = JSON.parse((ev as MessageEvent<string>).data) as BuilderEvent
          setPreviewState((prev) => applyBuilderEvent(prev, d))
          if (d.kind === 'previews' && Array.isArray(d.previews)) {
            const keys = d.previews
              .map((p) => (p && typeof p === 'object' && 'key' in p ? (p as { key?: string }).key : undefined))
              .filter((k): k is string => typeof k === 'string' && k.length > 0)
            if (keys.length) setPv((prev) => mergePreviews(keys, prev))
          }
        } catch {
          /* ignore malformed builder frame */
        }
      })
      es.onerror = () => {
        /* EventSource auto-reconnects */
      }
    }

    void loadAndStream()
    return () => {
      alive = false
      if (es) es.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, loadFiles])

  // Sync title from projects list if present
  useEffect(() => {
    if (!projectId) return
    const match = projects.find((p) => p.id === projectId)
    if (match && (match.title || match.name)) {
      setTitle(match.title || match.name || 'Coding project')
    }
  }, [projectId, projects])

  // Auto-select first changed file in Changes tab when available
  useEffect(() => {
    if (selectedDiff) return
    if (latestChangeTurn && latestChangeTurn.files.length > 0) {
      setSelectedDiff({
        seq: latestChangeTurn.seq,
        index: 0,
        path: latestChangeTurn.files[0].display || latestChangeTurn.files[0].path,
      })
    }
  }, [latestChangeTurn, selectedDiff])

  // Code chat: hide the inline "Try it here" preview block the agent writes; the Preview tab shows the running app.
  useEffect(() => {
    const root = document.querySelector('[data-code-chat]')
    if (!root) return
    const hide = () => {
      root.querySelectorAll<HTMLElement>('.agent-md p').forEach((p) => {
        if (!/^try it here:?/i.test((p.textContent || '').trim()) || !p.querySelector('a')) return
        p.style.display = 'none'
        const next = p.nextElementSibling as HTMLElement | null
        if (next && next.tagName === 'PRE') next.style.display = 'none'
      })
    }
    hide()
    const mo = new MutationObserver(hide)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [visibleItems.length, projectId])

  // Auto-scroll chat on new items
  const chatScrollRef = useRef<HTMLDivElement>(null)
  // Keep the first visible line whole: if the top edge of the chat cuts through a line, nudge the scroll so that line shows fully below the header.
  const alignChatTop = useCallback(() => {
    const sc = chatScrollRef.current
    if (!sc || sc.scrollTop <= 0) return
    const top = sc.getBoundingClientRect().top
    const walker = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT)
    let node: Node | null
    let cut: number | null = null
    while ((node = walker.nextNode())) {
      if (!node.textContent || !node.textContent.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const r of Array.from(range.getClientRects())) {
        if (r.height <= 0) continue
        if (r.top < top - 0.5 && r.bottom > top + 0.5) cut = cut === null ? r.top : Math.min(cut, r.top)
      }
    }
    if (cut !== null) sc.scrollTop = Math.max(0, sc.scrollTop - (top - cut) - 6)
    // The top nudge can push the live one-line status under the Changes bar. If that line is only partly visible at the bottom, scroll it fully into view.
    const live = sc.querySelector<HTMLElement>('[data-testid="code-step-note"][data-live="true"]')
    if (live) {
      const box = sc.getBoundingClientRect()
      const line = live.getBoundingClientRect()
      if (line.top < box.bottom - 1 && line.bottom > box.bottom - 8) {
        sc.scrollTop += line.bottom - box.bottom + 12
      }
    }
  }, [])
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    const t1 = window.setTimeout(alignChatTop, 450)
    const t2 = window.setTimeout(alignChatTop, 1200)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [visibleItems.length, running, alignChatTop])
  useEffect(() => {
    const sc = chatScrollRef.current
    if (!sc) return
    let timer = 0
    const onScroll = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(alignChatTop, 160)
    }
    const ro = new ResizeObserver(() => onScroll())
    ro.observe(sc)
    sc.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
      sc.removeEventListener('scroll', onScroll)
    }
  }, [alignChatTop, projectId])

  const filteredProjects = useMemo(() => {
    const q = projectQuery.trim().toLowerCase()
    if (!q) return projects
    return projects.filter((p) => `${projectLabel(p)} ${p.title || ''} ${p.name || ''} ${p.id}`.toLowerCase().includes(q))
  }, [projects, projectQuery])

  const openProject = (id: string) => {
    setProjectsMenuOpen(false)
    setSelectedDiff(null)
    setRightOpen(true)
    router.push(`/app/agent-lab/code?p=${encodeURIComponent(id)}`)
  }

  const startNewProject = () => {
    setProjectsMenuOpen(false)
    setSelectedDiff(null)
    router.push('/app/agent-lab/code')
  }

  const submitPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim()
    if ((!text && !attachments.length) || sending) return
    setSending(true)
    setError(null)
    try {
      if (!projectId) {
        const form = new FormData()
        form.set('message', text || 'Start coding project')
        form.set('profile', 'builder')
        if (planFirst) form.set('plan', '1')
        form.set('timezone', browserTimeZone())
        for (const f of attachments) form.append('files', f)
        const created = await apiJson<{ id: string }>('/api/agent-lab/conversations', {
          method: 'POST',
          body: form,
        })
        setDraft('')
        setAttachments([])
        void loadProjects()
        router.push(`/app/agent-lab/code?p=${encodeURIComponent(created.id)}`)
        return
      }

      const form = new FormData()
      form.set('message', text)
      if (planFirst) form.set('plan', '1')
      form.set('timezone', browserTimeZone())
      for (const f of attachments) form.append('files', f)

      const endpoint = running
        ? `/api/agent-lab/conversations/${encodeURIComponent(projectId)}/queue`
        : `/api/agent-lab/conversations/${encodeURIComponent(projectId)}/messages`

      await apiJson(endpoint, { method: 'POST', body: form })
      if (text) {
        setPromptHistory((prev) => [text, ...prev.filter((p) => p !== text)].slice(0, 30))
        setHistoryIdx(-1)
      }
      if (running) {
        setSteeredNotice(true)
        window.setTimeout(() => setSteeredNotice(false), 3500)
      }
      setDraft('')
      setAttachments([])
      if (!running) setStatus('running')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSending(false)
    }
  }

  const stopRun = async () => {
    if (!projectId || stopping) return
    setStopping(true)
    try {
      await fetch(`/api/agent-lab/conversations/${encodeURIComponent(projectId)}/stop`, { method: 'POST' })
    } catch {
      /* best effort */
    } finally {
      setStopping(false)
    }
  }

  const sendRecording = async (audioFile: File) => {
    setTranscribing(true)
    try {
      const form = new FormData()
      form.append('file', audioFile, audioFile.name)
      const r = await apiJson<{ text?: string }>('/api/agent-lab/voice/transcribe', { method: 'POST', body: form })
      if (r.text?.trim()) setDraft((d) => (d ? `${d} ${r.text!.trim()}` : r.text!.trim()))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTranscribing(false)
    }
  }

  const runChangeOp = async (op: 'keep' | 'undo', seq: number, index?: number, hunk?: number) => {
    if (!projectId || diffBusy) return
    setDiffBusy(true)
    try {
      await codeAction(projectId, op, {
        seq,
        ...(index !== undefined ? { index } : {}),
        ...(hunk !== undefined ? { hunk } : {}),
      })
      await changes.refresh()
      await loadFiles(projectId)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setDiffBusy(false)
    }
  }

  const openFileInEditor = useCallback((path: string) => {
    setExternalOpenFile(path)
    setOpenFilePath(path)
    setMainView('files')
    setAgentOnlyView(false)
    if (isMobile) setMobileFocus((f) => (f === 'chat' ? 'both' : f))
    else setRightOpen(true)
  }, [isMobile])

  const exportConversation = useCallback(() => {
    const lines = [`# ${title}`, `Project: ${projectId || 'Draft'}`, '']
    for (const it of items) {
      const role = it.type === 'user' ? 'User' : it.type === 'assistant' ? 'Agent' : it.type
      const body = typeof it.text === 'string' ? it.text : ''
      if (body.trim()) lines.push(`## ${role}`, '', body, '')
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(title || 'code-session').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`
    a.click()
    URL.revokeObjectURL(url)
  }, [items, projectId, title])

  const toggleNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationsOn((v) => !v)
      return
    }
    if (notificationsOn) {
      setNotificationsOn(false)
      return
    }
    if (Notification.permission === 'granted') {
      setNotificationsOn(true)
    } else if (Notification.permission !== 'denied') {
      const res = await Notification.requestPermission()
      if (res === 'granted') setNotificationsOn(true)
    }
  }, [notificationsOn])

  const copyProjectDeepLink = useCallback(async () => {
    if (!projectId || typeof window === 'undefined') return
    const url = `${window.location.origin}/app/agent-lab/code?p=${encodeURIComponent(projectId)}${openFilePath ? `&file=${encodeURIComponent(openFilePath)}` : ''}`
    await copyText(url)
    setCopiedDeepLink(true)
    window.setTimeout(() => setCopiedDeepLink(false), 1800)
  }, [openFilePath, projectId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const target = e.target as HTMLElement | null
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
        return
      }
      if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setTerminalOpen((v) => !v)
        return
      }
      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setAgentOnlyView((v) => !v)
        return
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        setSplitOpen((v) => !v)
        return
      }
      if (mod && e.key.toLowerCase() === 'f' && !inInput) {
        e.preventDefault()
        setChatSearchOpen((v) => !v)
        return
      }
      if (e.key === '?' && !inInput && !mod) {
        e.preventDefault()
        setShortcutsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openPanelTab = (tab: RightTab) => {
    setRightTab(tab)
    if (tab === 'files') {
      setMainView('files')
      setCompanionView(null)
      setPreviewView(false)
      setAgentOnlyView(false)
    }
    if (tab === 'preview') {
      setCompanionView((curr) => (curr === 'preview' ? null : 'preview'))
      setPreviewView((curr) => !curr)
      setAgentOnlyView(false)
    }
    if (tab === 'browser') {
      setCompanionView((curr) => (curr === 'browser' ? null : 'browser'))
      setPreviewView(false)
      setAgentOnlyView(false)
    }
    if (tab === 'overview') {
      setCompanionView((curr) => (curr === 'overview' ? null : 'overview'))
      setPreviewView(false)
      setAgentOnlyView(false)
    }
    if (tab === 'changes') setChangesOpen((v) => (rightTab === 'changes' ? !v : true))
    if (tab === 'tasks') setTasksOpen((v) => (rightTab === 'tasks' ? !v : true))
    if (tab === 'github') setGithubOpen(true)
    if (isMobile && (tab === 'preview' || tab === 'browser' || tab === 'overview' || tab === 'files')) {
      setMobileFocus((f) => (f === 'chat' ? 'both' : f))
    } else if (!isMobile) {
      setRightOpen(true)
    }
  }

  const runSlashCommand = (cmd: string) => {
    setDraft('')
    if (cmd === '/clear') return
    if (cmd === '/terminal') {
      setTerminalOpen((v) => !v)
      if (isMobile) setMobileRightOpen(true)
      else setRightOpen(true)
      return
    }
    if (cmd === '/plan') {
      const next = !planFirst
      setPlanFirst(next)
      setAgentMode(next ? 'plan' : 'agent')
      return
    }
    if (cmd === '/skills' || cmd === '/connectors') {
      setHubTab('skills')
      setHubOpen(true)
      return
    }
    if (cmd === '/review') {
      setHubTab('review')
      setHubOpen(true)
      return
    }
    if (cmd === '/split') {
      setSplitOpen((v) => !v)
      return
    }
    if (cmd === '/search') {
      setChatSearchOpen((v) => !v)
      return
    }
    if (cmd === '/export') {
      exportConversation()
      return
    }
    if (cmd === '/shortcuts') {
      setShortcutsOpen(true)
      return
    }
    if (cmd === '/rewind') {
      if (visibleItems.length > 2) {
        setRewindCutoff(Math.max(1, visibleItems.length - 2))
      }
      setChangesOpen(true)
      return
    }
    if (cmd === '/theme') {
      const order: CodeThemeId[] = ['harbor-light', 'crisp-slate', 'midnight']
      setThemeId((curr) => order[(order.indexOf(curr) + 1) % order.length])
      return
    }
    const tab = cmd.slice(1) as RightTab
    openPanelTab(tab)
  }

  const showProjectFilter = projects.length > 6 || projectQuery.length > 0
  const projectsMenuLabel = 'Projects'

  const projectsMenuBody = (
    <div className="flex max-h-[min(28rem,70dvh)] min-h-0 flex-col" data-testid="code-projects-menu">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3 py-2 dark:border-border">
        <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-muted-foreground">Projects</span>
        <Button
          size="sm"
          variant="outline"
          onClick={startNewProject}
          className="h-7 gap-1 rounded-lg border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700 dark:border-border dark:bg-card dark:text-foreground"
        >
          <Plus className="size-3.5" /> New
        </Button>
      </div>
      {showProjectFilter ? (
        <div className="px-2.5 pt-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)}
              placeholder="Filter projects…"
              aria-label="Filter projects"
              className="h-8 rounded-xl border-slate-200/90 bg-slate-50/80 pl-8 text-xs shadow-none focus-visible:bg-white dark:border-border dark:bg-muted/40"
            />
          </div>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {loadingProjects ? (
          <div className="space-y-2 px-1 pt-1">
            <HarborShimmer className="h-7 w-full rounded-lg" />
            <HarborShimmer className="h-7 w-full rounded-lg" />
            <HarborShimmer className="h-7 w-full rounded-lg" />
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center dark:border-border">
            <FolderOpen className="mx-auto mb-2 size-5 text-slate-400" />
            <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">
              {projectQuery ? 'No matching projects' : projectsError ? 'Could not load projects' : 'No coding projects yet'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">{projectsError && !projectQuery ? 'The project list did not load. Try again in a moment.' : 'Send a coding prompt to create one.'}</p>
          </div>
        ) : (
          <div className="flex flex-col" role="listbox" aria-label="Projects">
            {filteredProjects.filter((p) => !archivedIds.includes(p.id)).map((p) => {
              const active = p.id === projectId
              const label = projectLabel(p)
              return (
                <Button
                  variant="ghost"
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => openProject(p.id)}
                  className={cn(
                    'group flex h-auto w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition',
                    active
                      ? 'bg-blue-50/90 text-blue-900 dark:bg-blue-500/15 dark:text-blue-100'
                      : 'text-slate-700 hover:bg-slate-100/80 dark:text-foreground/85 dark:hover:bg-muted/60',
                  )}
                >
                  <FolderGit2 className={cn('size-3.5 shrink-0', active ? 'text-blue-600' : 'text-slate-400')} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-xs font-medium">{label}</span>
                    <span className="truncate text-[10.5px] font-normal text-slate-500 dark:text-muted-foreground">{projectMeta(p)}</span>
                  </span>
                  {active ? <Check className="size-3.5 shrink-0 text-blue-600" /> : null}
                </Button>
              )
            })}
          </div>
        )}
      </div>
      <div className="border-t border-slate-200/80 p-2 dark:border-border">
        <Button
          variant="outline"
          type="button"
          onClick={() => {
            setProjectsMenuOpen(false)
            openPanelTab('github')
          }}
          className="flex w-full items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/70 px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-blue-200 hover:bg-blue-50/50 dark:border-border dark:bg-muted/40 dark:text-foreground"
        >
          <GitBranch className="size-3.5 shrink-0 text-blue-600" />
          <span className="min-w-0 flex-1 truncate">{ghUser ? `GitHub: @${ghUser}` : 'Connect GitHub'}</span>
          <Badge variant="secondary" className="h-4 rounded-full px-1.5 text-[10px]">
            {ghUser ? 'Linked' : 'Setup'}
          </Badge>
        </Button>
      </div>
    </div>
  )

  const companionShell = companionView ? (
<div className="flex h-full min-h-0 flex-col" data-testid="code-companion-shell">
                    <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-blue-100/90 bg-gradient-to-r from-[#eff5ff] via-[#f7faff] to-[#eef4ff] px-2.5 dark:border-border dark:bg-none dark:bg-card">
                      <Tabs value={companionView} onValueChange={(v) => setCompanionView(v as 'preview' | 'browser' | 'overview')} className="gap-0">
                        <TabsList className="h-7 rounded-full border border-blue-100/90 bg-[#e6effd]/70 p-0.5">
                          <TabsTrigger value="preview" className="h-6 gap-1 rounded-full px-2.5 text-[11px] font-medium data-[active]:bg-white data-[active]:text-blue-700 data-[active]:shadow-[0_1px_3px_rgba(37,99,235,0.16)]">
                            <Eye className="size-3 text-blue-600" /> Preview
                          </TabsTrigger>
                          <TabsTrigger value="browser" className="h-6 gap-1 rounded-full px-2.5 text-[11px] font-medium data-[active]:bg-white data-[active]:text-blue-700 data-[active]:shadow-[0_1px_3px_rgba(37,99,235,0.16)]">
                            <Globe className="size-3 text-blue-600" /> Browser
                          </TabsTrigger>
                          <TabsTrigger value="overview" className="h-6 gap-1 rounded-full px-2.5 text-[11px] font-medium data-[active]:bg-white data-[active]:text-blue-700 data-[active]:shadow-[0_1px_3px_rgba(37,99,235,0.16)]">
                            <LayoutDashboard className="size-3 text-blue-600" /> Overview
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="size-6 rounded-md text-slate-500 hover:text-slate-900"
                        aria-label="Close side panel"
                        title="Close side panel"
                        onClick={() => { setCompanionView(null); setPreviewView(false) }}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">
                      {companionView === 'preview' ? (
                        <CodePreview
                          previewKey={activePreviewKey}
                          entry={activePreviewEntry}
                          title={title}
                          running={running}
                          errors={runtimeErrors}
                          buildErrors={previewState.errors}
                          onAskAgent={(prompt) => setDraft(prompt)}
                        />
                      ) : companionView === 'browser' ? (
                        <CodeBuiltInBrowser defaultUrl={activePreviewUrl} />
                      ) : (
                        <CodeOverviewPanel
                          title={title}
                          fileCount={codeFiles?.length ?? 0}
                          pendingFiles={pending}
                          planSteps={planSteps}
                          activityCount={activity.length}
                          activePreviewUrl={activePreviewUrl}
                          ghBranch={ghBranch}
                          ghUser={ghUser}
                          onOpenFiles={() => setCompanionView(null)}
                          onOpenChanges={() => setChangesOpen(true)}
                          onOpenPreview={() => setCompanionView('preview')}
                          onOpenGitHub={() => setGithubOpen(true)}
                          onOpenHub={(t) => {
                            setHubTab(t)
                            setHubOpen(true)
                          }}
                        />
                      )}
                    </div>
                  </div>
  ) : undefined

  const rightPanelBody = (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-card">
      <div className="min-h-0 flex-1 overflow-hidden">
        {!projectId ? (
          <div className="flex h-full flex-col items-center justify-center p-5 text-center">
            <span className="mb-2.5 inline-flex size-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15">
              <Code2 className="size-5" />
            </span>
            <p className="text-sm font-semibold text-slate-800 dark:text-foreground">Select or start a project</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-muted-foreground">
              Open the Projects menu or send a coding prompt to inspect files, review diffs, preview the app, or push to GitHub.
            </p>
          </div>
        ) : (
          <div className="h-full min-h-0 [&_[data-builder=code-mode]]:min-w-0 [&_pre]:overflow-x-auto">
            <CodePanel
              explorer
              chat={projectId}
              files={codeFiles}
              running={running}
              live={live}
              changes={changes.state}
              refreshChanges={changes.refresh}
              onChanged={() => {
                void loadFiles(projectId)
                void changes.refresh()
              }}
              externalOpenFile={externalOpenFile}
              onOpenFileChange={(p) => setOpenFilePath(p)}
              onAskAgent={(prompt) => {
                setDraft((d) => (d ? `${d}\n${prompt}` : prompt))
              }}
              bottomDock={<>
        <div
          className={cn(
            'flex shrink-0 flex-col overflow-hidden border-t border-slate-200/80 dark:border-border',
            !terminalOpen ? 'hidden' : terminalMinimized ? 'h-9 min-h-0' : 'h-[38%] min-h-[150px] max-md:h-[40%] max-md:min-h-[104px]',
          )}
          data-testid="code-terminal-dock"
          hidden={!terminalOpen}
        >
          <CodeTerminal
            projectId={projectId}
            activityKey={`${terminalCommands.length}:${terminalCommands.at(-1)?.id ?? ''}:${items.length}`}
            minimized={terminalMinimized}
            onToggleMinimize={() => setTerminalMinimized((v) => !v)}
            onClose={() => setTerminalOpen(false)}
          />
        </div>
      
              <div
                className="flex h-6 shrink-0 items-center gap-2.5 overflow-hidden whitespace-nowrap border-t border-[#e6edf6] bg-[#fbfcfe] px-3 text-[11px] text-slate-600 md:px-3 dark:border-border dark:bg-none dark:bg-card dark:text-muted-foreground"
                data-testid="code-status-bar"
              >
                <span className="inline-flex items-center gap-1 font-medium text-[#0b1f33]" data-testid="code-status-branch"><GitBranch className="size-3 text-blue-600" /> {ghBranch || 'main'}</span>
                <span className="text-slate-500">{codeFiles?.length ?? 0} files</span>
                {pending.length > 0 ? (
                  <Button variant="link" size="xs" type="button" className="h-5 px-0 text-[11px]" onClick={() => openPanelTab('changes')}>
                    {pending.length} to review
                  </Button>
                ) : null}
                {activePreviewUrl ? (
                  <Button variant="link" size="xs" type="button" className="h-5 px-0 text-[11px] max-md:hidden" onClick={() => openPanelTab('preview')}>
                    Preview running
                  </Button>
                ) : null}
                <span className="ml-auto inline-flex items-center gap-2.5">
                  <span className="hidden items-center gap-1 text-[11px] text-blue-700 lg:inline-flex" title="All Transovo coding agents run in the cloud">
                    <Cloud className="size-3" /> Cloud
                  </span>
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button variant="ghost" size="xs" type="button" className="hidden h-5 gap-1 px-1.5 text-[11px] text-slate-600 sm:inline-flex" data-testid="code-context-usage" />
                      }
                    >
                      <Gauge className="size-3 text-blue-600" /> Context &amp; Usage
                    </PopoverTrigger>
                    <PopoverContent align="end" side="top" className="w-72 space-y-2.5 p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#0b1f33]">Context &amp; Usage</span>
                        <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-600">
                          <span>Messages in session</span>
                          <span className="font-medium">{items.length}</span>
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-600">
                          <span>Files in workspace</span>
                          <span className="font-medium">{codeFiles?.length ?? 0}</span>
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-600">
                          <span>Token meter &amp; session cost</span>
                          <span className="text-slate-400">Awaiting Rust API</span>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                  <Button variant="ghost" size="xs" type="button" className="hidden h-5 gap-1 px-1.5 text-[11px] text-slate-600 md:inline-flex" onClick={() => void toggleNotifications()} title="Toggle completion notifications">
                    {notificationsOn ? <Bell className="size-3 text-blue-600" /> : <BellOff className="size-3" />}
                  </Button>
                  <Button variant="ghost" size="xs" type="button" className="hidden h-5 gap-1 px-1.5 text-[11px] text-slate-600 md:inline-flex" onClick={() => setShortcutsOpen(true)} title="Keyboard shortcuts (?)">
                    <Keyboard className="size-3" />
                  </Button>
                  <Button variant="link" size="xs" type="button" className="h-5 gap-1 px-0 text-[11px]" onClick={() => openPanelTab('github')} data-testid="code-status-github">
                    <GitBranch className="size-3" /> {ghUser ? 'Push / pull request' : 'Connect GitHub'}
                  </Button>
                  <span className="inline-flex items-center gap-1">{running ? <><HarborPulseDot /> Working</> : 'Ready'}</span>
                </span>
              </div></>}
              sidePane={isMobile ? undefined : companionShell}
              explorerFooter={tasksOpen ? (
                <div className="flex h-[42%] min-h-[150px] shrink-0 flex-col border-t border-[#e6edf6] bg-[#fbfcfe] max-md:hidden dark:border-border dark:from-card dark:to-card" data-testid="code-plan-activity">
                  <div className="flex h-7 shrink-0 items-center justify-between gap-1 border-b border-[#e6edf6] bg-white px-2 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    <div className="flex items-center gap-0.5 rounded-lg border border-[#e1e9f4] bg-[#f3f7fc] p-0.5">
                      {(['plan', 'tasks', 'activity'] as const).map((t) => (
                        <Button
                          key={t}
                          type="button"
                          size="xs"
                          variant="ghost"
                          className={cn('h-5 rounded-md px-1.5 text-[10.5px] font-medium capitalize', explorerTab === t ? 'bg-white text-blue-700 shadow-[0_1px_2px_rgba(11,31,51,0.08)] hover:bg-white' : 'text-slate-500 hover:text-[#0b1f33]')}
                          onClick={() => setExplorerTab(t)}
                        >
                          {t}
                        </Button>
                      ))}
                    </div>
                    <Button variant="ghost" size="icon-xs" type="button" aria-label="Hide plan and activity" onClick={() => setTasksOpen(false)}><X className="size-3.5" /></Button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
          <ScrollArea className="h-full bg-[#fbfcfe] dark:bg-background" data-testid="code-tasks">
            <div className="mx-auto flex w-full max-w-3xl flex-col divide-y divide-[#e6edf6] text-sm" data-code-tasks-body>
              <Card className="gap-0 rounded-none border-0 bg-transparent py-0 shadow-none ring-0">
                <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 py-1.5">
                  <CardTitle className="flex items-center gap-1.5 text-xs font-semibold text-[#0b1f33] dark:text-foreground">
                    <ListChecks className="size-3.5 text-blue-600" /> Plan
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    {planSteps.length ? (
                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
                        {planSteps.filter((st) => st.status === 'done').length}/{planSteps.length}
                      </Badge>
                    ) : null}
                    <Button size="xs" variant="ghost" type="button" className="h-6 px-1.5 text-[10.5px] text-blue-600" onClick={() => setEditingPlan((v) => !v)} data-testid="code-edit-plan">
                      {editingPlan ? 'Done' : 'Edit'}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="px-3 py-2">
                  {planSteps.length ? (
                    <ol className="flex flex-col gap-2">
                      {planSteps.map((st, i) => (
                        <li key={`${i}-${st.text}`} className="flex items-start gap-2.5 text-[13px]">
                          {st.status === 'done' ? (
                            <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Check className="size-3" /></span>
                          ) : st.status === 'active' ? (
                            <span className="mt-1 inline-flex size-4 shrink-0 items-center justify-center"><HarborPulseDot /></span>
                          ) : (
                            <span className="mt-1 size-3.5 shrink-0 rounded-full border border-slate-300" />
                          )}
                          <span className={cn('min-w-0 flex-1 text-slate-700 dark:text-foreground', st.status === 'done' && 'text-slate-400 line-through')}>{st.text}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                    {customPlanSteps.length > 0 ? (
                      <ol className="flex flex-col gap-1.5">
                        {customPlanSteps.map((st) => (
                          <li key={st.id} className="flex items-center gap-2 text-xs">
                            <Button type="button" size="icon-xs" variant="ghost" className="size-4" onClick={() => setCustomPlanSteps((prev) => prev.map((x) => (x.id === st.id ? { ...x, done: !x.done } : x)))}>
                              <Check className={cn('size-3', st.done ? 'text-emerald-600' : 'text-slate-300')} />
                            </Button>
                            <span className={cn('min-w-0 flex-1 truncate', st.done && 'text-slate-400 line-through')}>{st.text}</span>
                            {editingPlan ? (
                              <Button type="button" size="icon-xs" variant="ghost" className="size-4 text-slate-400" onClick={() => setCustomPlanSteps((prev) => prev.filter((x) => x.id !== st.id))}>
                                <X className="size-2.5" />
                              </Button>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    {editingPlan ? (
                      <form
                        className="flex items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault()
                          if (!newPlanStep.trim()) return
                          setCustomPlanSteps((prev) => [...prev, { id: String(Date.now()), text: newPlanStep.trim(), done: false }])
                          setNewPlanStep('')
                        }}
                      >
                        <Input value={newPlanStep} onChange={(e) => setNewPlanStep(e.target.value)} placeholder="Add plan step…" className="h-7 flex-1 text-xs" />
                        <Button type="submit" size="xs" className="h-7">Add</Button>
                      </form>
                    ) : null}
                    <div className="flex flex-col gap-1.5">
                      <p className="text-[11px] leading-snug text-slate-600" data-testid="code-plan-empty"><span className="block font-semibold text-[#0b1f33]">No plan yet.</span><span className="block">Turn on planning and the agent plans here first.</span></p>
                      <Button size="xs" variant={planFirst ? 'secondary' : 'outline'} type="button" className={planFirst ? 'h-6 w-full justify-center whitespace-nowrap rounded-md px-2.5 text-[11px]' : 'h-6 w-full justify-center whitespace-nowrap rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-700 shadow-none hover:bg-blue-100'} title={planFirst ? 'Ask before edits is on' : 'Turn on Ask before edits'} onClick={() => setPlanFirst(true)} disabled={planFirst}>
                        <ListChecks className="size-3.5" /> {planFirst ? 'Planning is on' : 'Turn on planning'}
                      </Button>
                    </div>
                  </div>
                  )}
                </CardContent>
              </Card>

              {explorerTab === 'tasks' ? (
                <Card className="gap-0 rounded-none border-0 bg-transparent py-0 shadow-none ring-0" data-testid="code-task-list">
                  <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 py-1.5">
                    <CardTitle className="flex items-center gap-1.5 text-xs font-semibold text-[#0b1f33] dark:text-foreground">
                      <ListChecks className="size-4 text-primary" /> Task List
                    </CardTitle>
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{customTasks.filter((t) => !t.done).length} open</Badge>
                  </CardHeader>
                  <CardContent className="space-y-2 px-3 py-2.5">
                    <form
                      className="flex items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!newTaskText.trim()) return
                        setCustomTasks((prev) => [...prev, { id: String(Date.now()), text: newTaskText.trim(), done: false, kind: 'running' }])
                        setNewTaskText('')
                      }}
                    >
                      <Input value={newTaskText} onChange={(e) => setNewTaskText(e.target.value)} placeholder="Add task…" className="h-7 flex-1 text-xs" />
                      <Button type="submit" size="xs" className="h-7">Add</Button>
                    </form>
                    {customTasks.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Track local tasks or background jobs here.</p>
                    ) : (
                      <ul className="space-y-1">
                        {customTasks.map((tk) => (
                          <li key={tk.id} className="flex items-center gap-1.5 text-xs">
                            <Button type="button" size="icon-xs" variant="ghost" className="size-4" onClick={() => setCustomTasks((prev) => prev.map((x) => (x.id === tk.id ? { ...x, done: !x.done } : x)))}>
                              <Check className={cn('size-3', tk.done ? 'text-emerald-600' : 'text-slate-300')} />
                            </Button>
                            <span className={cn('min-w-0 flex-1 truncate', tk.done && 'text-slate-400 line-through')}>{tk.text}</span>
                            <Badge variant="outline" className="h-4 px-1 text-[9.5px]">{tk.kind}</Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ) : null}

              <Card className="gap-0 rounded-none border-0 bg-transparent py-0 shadow-none ring-0">
                <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 py-1.5">
                  <CardTitle className="flex items-center gap-1.5 text-xs font-semibold text-[#0b1f33] dark:text-foreground">
                    <History className="size-3.5 text-blue-600" /> Activity
                  </CardTitle>
                  {activity.length ? (
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">{activity.length} steps</Badge>
                  ) : null}
                </CardHeader>
                <CardContent className="px-2 py-1.5">
                  {activity.length ? (
                    <ol className="flex flex-col">
                      {activity.map((a) => {
                        const Icon = ACTIVITY_ICON[a.verb] || Sparkles
                        return (
                          <li key={a.id} className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-[13px] hover:bg-slate-50 dark:hover:bg-muted/40" title={a.verb + ': ' + a.label}>
                            <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-blue-50 text-primary dark:bg-blue-500/15">
                              <Icon className="size-3" />
                            </span>
                            <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-[11px] text-slate-400" data-code-step-no>{activity.indexOf(a) + 1}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-[10px] font-medium leading-tight text-slate-500" data-code-step-verb>{a.verb}</span>
                              <span className="line-clamp-2 break-words text-[12px] leading-snug text-slate-700 dark:text-foreground" data-code-step-label>{a.label}</span>
                            </span>
                          </li>
                        )
                      })}
                    </ol>
                  ) : (
                    <p className="px-1 py-1 text-xs leading-snug text-slate-500">The agent&apos;s commands and edits show up here as it works.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </ScrollArea>
                  </div>
                </div>
              ) : null}
            />
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div data-code-screen data-phone-companion={isMobile && companionView ? "1" : undefined} className="relative flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#f4f7fd_0%,#f7f9fd_100%)] dark:bg-background dark:bg-none">
      <style>{`
        [data-code-chat] [data-preview-id] { display: none; }
        /* Phone companion open: keep Agent Chat header and composer on screen, give the thread area room for Overview / Preview / Browser. */
        @media (max-width: 767px) {
          [data-code-screen][data-phone-companion="1"] [data-chat-thread] { min-height: 166px; }
          [data-code-screen][data-phone-companion="1"] [data-testid="code-changes-bar"] { padding-top: 4px; padding-bottom: 4px; }
          [data-code-screen][data-phone-companion="1"] [data-code-chat] textarea { min-height: 34px !important; max-height: 56px; padding-top: 7px; padding-bottom: 4px; }
          [data-code-screen][data-phone-companion="1"] [data-code-chat] button { min-height: 32px !important; min-width: 32px !important; }
          [data-code-screen][data-phone-companion="1"] [data-code-composer] .flex-wrap { flex-wrap: nowrap; }
          [data-code-screen][data-phone-companion="1"] [data-code-composer] { padding-top: 4px; padding-bottom: 8px; }
          [data-code-screen][data-phone-companion="1"] [data-code-chat] > .shrink-0.px-4.pt-3 { padding-top: 6px; }
          [data-code-screen][data-phone-companion="1"] [data-code-chat] > .shrink-0.px-4.pt-3 > div { padding-top: 4px; padding-bottom: 4px; }
          [data-code-screen][data-phone-companion="1"] [data-testid="code-workbench-pane"] { height: 42%; min-height: 230px; }
        }
        /* Transovo Luminous Light IDE finish — preserves light terminal and layered surface depth */
        [data-code-screen] [data-testid="code-workbench-pane"] [data-code-new-file] { min-height: 24px !important; min-width: 24px !important; }
        [data-code-screen] [data-testid="code-workbench-pane"] [data-builder="code-mode"] > div:nth-child(2) button { min-height: 24px !important; }
        [data-code-screen] [data-code-composer] > div > div:last-child { border-color: rgba(147, 197, 253, 0.8) !important; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04) !important; }
        /* Phone action row stays slim: the app shell asks for 44px phone buttons, but six 44px pills in two rows was the bulky layout John rejected. */
        @media (max-width: 767px) {
          [data-code-screen] [data-testid="code-phone-actions"] button { min-height: 24px !important; min-width: 0 !important; height: 24px !important; }
        }
        [data-code-screen] [data-testid="code-terminal"] .xterm-viewport,
        [data-code-screen] [data-testid="code-terminal"] .xterm { background: #fafcff !important; }
        [data-code-plan-activity] [data-code-tasks-body], [data-testid="code-plan-activity"] [data-code-tasks-body] { padding: 8px 10px; gap: 8px; }
        [data-testid="code-plan-activity"] [data-slot="card-header"] { padding: 8px 12px; }
        [data-testid="code-plan-activity"] [data-slot="card-content"] { padding: 8px 12px; }
        [data-testid="code-plan-activity"] [data-code-step-no] { display: none; }
        [data-testid="code-plan-activity"] li { gap: 6px; }
        [data-testid="code-plan-activity"] [data-code-step-verb] { width: auto; }
        [data-code-screen] [data-code-chat] .agent-bubble-agent {
          background: #ffffff;
          border-color: rgba(191, 219, 254, 0.75);
          border-radius: 16px;
          box-shadow: 0 2px 10px -4px rgba(37, 99, 235, 0.12);
        }
        [data-code-screen] [data-code-chat] .agent-bubble-user {
          background: linear-gradient(135deg, #eef4ff 0%, #e5efff 100%);
          color: #0b1f33;
          border: 1px solid rgba(147, 197, 253, 0.55);
          box-shadow: 0 2px 8px -4px rgba(37, 99, 235, 0.14);
        }
        [data-code-screen] [data-code-chat] .agent-md { color: #1d3148; }
        .dark [data-code-chat] .agent-bubble-user { background: rgba(22, 82, 240, 0.16); color: inherit; }
      `}</style>
      {/* Subtle Harbor Light top ambient radial mist */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.05),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.12),transparent_70%)]"
      />

      {/* Unified Harbor Light top bar */}
      <header className="relative z-20 mx-1.5 mt-1.5 flex h-10 shrink-0 items-center justify-between gap-2 rounded-lg border border-[#e1e8f2] bg-white/95 px-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-xl md:px-3 dark:border-border dark:bg-background/90">
        <div className="flex min-w-0 items-center gap-2">
          {isMobile ? (
            <Button size="icon" variant="ghost" className="size-8 shrink-0 rounded-lg" aria-label="Open menu" onClick={() => sidebar.setOpenMobile(true)}>
              <Menu className="size-5" />
            </Button>
          ) : (
            <SidebarTrigger className="size-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-muted" />
          )}

          <div className="hidden items-center gap-1.5 py-0.5 pr-1 pl-0.5 sm:inline-flex dark:border-border">
            <CodeBrandMark className="size-5 rounded-md" />
            <span className="whitespace-nowrap text-xs font-semibold tracking-tight text-slate-900 dark:text-foreground"><span className="hidden sm:inline">Transovo </span>Code</span>
          </div>

          <Popover open={projectsMenuOpen} onOpenChange={setProjectsMenuOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  data-testid="code-projects-dropdown"
                  aria-label="Projects"
                  aria-haspopup="listbox"
                  aria-expanded={projectsMenuOpen}
                  className="inline-flex h-7 max-w-[9.5rem] min-w-0 items-center gap-1.5 rounded-md border border-[#dbe5f3] bg-white px-2 text-xs font-medium text-slate-700 shadow-none hover:border-blue-300 hover:bg-[#f8fbff] sm:max-w-[14rem] dark:border-border dark:bg-card dark:text-foreground"
                />
              }
            >
              <FolderGit2 className="size-3.5 shrink-0 text-blue-600" />
              <span className="min-w-0 truncate">{projectsMenuLabel}</span>
              <ChevronDown className={cn('size-3.5 shrink-0 text-slate-400 transition-transform', projectsMenuOpen && 'rotate-180')} />
            </PopoverTrigger>
            <PopoverContent align="start" side="bottom" sideOffset={6} className="w-[min(20rem,calc(100vw-1.5rem))] gap-0 overflow-hidden p-0">
              {projectsMenuBody}
            </PopoverContent>
          </Popover>


          {projectId && running ? (
            <div className="hidden min-w-0 items-center gap-2 md:flex">
              {running ? (
                <Badge className="gap-1.5 rounded-full bg-blue-50 text-[11px] font-medium text-blue-700 hover:bg-blue-50 dark:bg-blue-500/20 dark:text-blue-300">
                  <HarborPulseDot /> Working
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Center: Clean Command Bar */}
        <div className="hidden min-w-0 flex-1 items-center justify-center px-2 lg:flex">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="code-command-palette-trigger"
            onClick={() => setPaletteOpen(true)}
            className="h-7 w-full max-w-[20rem] justify-between gap-2 rounded-md border-[#e1e8f2] bg-[#f8fafd] px-2.5 text-xs font-normal text-slate-500 shadow-none hover:border-blue-300 hover:bg-white hover:text-[#0b1f33]"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="size-3.5 text-blue-600" />
              <span>Search files &amp; commands…</span>
            </span>
            <Kbd>⌘K</Kbd>
          </Button>
        </div>

        {/* Right: Primary labeled actions + grouped View menu */}
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={companionView === 'preview' ? 'secondary' : 'ghost'}
            data-testid="code-preview-toggle"
            className="hidden h-7 gap-1.5 rounded-md border border-transparent px-2 text-xs hover:bg-[#f1f5fb] md:inline-flex"
            onClick={() => openPanelTab('preview')}
            title="Open live preview beside the code"
          >
            <Eye className="size-3.5 text-blue-600" />
            <span>Preview</span>
          </Button>
          <Button
            size="sm"
            variant={terminalOpen && projectId ? 'secondary' : 'ghost'}
            data-testid="code-terminal-toggle"
            aria-pressed={terminalOpen}
            disabled={!projectId}
            className="hidden h-7 gap-1.5 rounded-md px-2 text-xs md:inline-flex"
            onClick={() => {
              setTerminalOpen((v) => !v)
              setTerminalMinimized(false)
              setRightOpen(true)
            }}
          >
            <Terminal className="size-3.5 text-blue-600" />
            <span>Terminal</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="code-skills-tools-trigger"
            onClick={() => setHubOpen(true)}
            className="h-7 gap-1.5 rounded-md border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 shadow-none hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 dark:border-border dark:bg-blue-500/15 dark:text-blue-300"
          >
            <Wrench className="size-3.5 text-blue-600" />
            <span className="sm:hidden">Tools</span>
            <span className="hidden sm:inline">Skills &amp; Tools</span>
          </Button>
          {projectId ? (
            <Button size="sm" variant="outline" className="hidden h-7 gap-1.5 rounded-md border-[#dbe5f3] bg-white px-2 text-xs shadow-none md:inline-flex" type="button" onClick={() => setGithubOpen(true)} data-testid="code-top-github">
              <GitBranch className="size-3.5 text-blue-600" />
              <span>{ghUser ? 'Push / PR' : 'GitHub'}</span>
            </Button>
          ) : null}
          <Popover>
            <PopoverTrigger
              render={
                <Button size="sm" variant="outline" className="h-7 gap-1.5 rounded-md border-[#dbe5f3] bg-white px-2 text-xs text-slate-700 shadow-none hover:bg-slate-50" data-testid="code-view-menu-trigger" />
              }
            >
              <SlidersHorizontal className="size-3.5 text-blue-600" />
              <span>View</span>
              <ChevronDown className="size-3 text-slate-400" />
            </PopoverTrigger>
            <PopoverContent align="end" side="bottom" sideOffset={6} className="w-64 space-y-2.5 p-3 text-xs" data-testid="code-view-menu">
              <div className="space-y-1">
                <p className="px-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Panels Beside Code</p>
                <Button type="button" size="xs" variant={companionView === 'overview' ? 'secondary' : 'ghost'} className="h-7 w-full justify-start gap-2 text-xs" onClick={() => openPanelTab('overview')}>
                  <LayoutDashboard className="size-3.5 text-blue-600" /> Session Overview
                </Button>
                <Button type="button" size="xs" variant={companionView === 'preview' ? 'secondary' : 'ghost'} className="h-7 w-full justify-start gap-2 text-xs" onClick={() => openPanelTab('preview')}>
                  <Eye className="size-3.5 text-blue-600" /> Running Preview
                </Button>
                <Button type="button" size="xs" variant={companionView === 'browser' ? 'secondary' : 'ghost'} className="h-7 w-full justify-start gap-2 text-xs" onClick={() => openPanelTab('browser')}>
                  <Globe className="size-3.5 text-blue-600" /> Built-in Browser
                </Button>
                <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs md:hidden" onClick={() => setPaletteOpen(true)} data-testid="code-view-search">
                  <Search className="size-3.5 text-blue-600" /> Search files &amp; commands
                </Button>
                <Button type="button" size="xs" variant={terminalOpen ? 'secondary' : 'ghost'} className="h-7 w-full justify-start gap-2 text-xs md:hidden" disabled={!projectId} aria-pressed={terminalOpen} onClick={() => { setTerminalOpen((v) => !v); setTerminalMinimized(false); setMobileFocus('both') }} data-testid="code-view-terminal">
                  <Terminal className="size-3.5 text-blue-600" /> {terminalOpen ? 'Hide terminal' : 'Show terminal'}
                </Button>
                {projectId ? (
                  <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs md:hidden" onClick={() => setGithubOpen(true)} data-testid="code-view-github">
                    <GitBranch className="size-3.5 text-blue-600" /> GitHub
                  </Button>
                ) : null}
                <Button type="button" size="xs" variant={splitOpen ? 'secondary' : 'ghost'} className="hidden h-7 w-full justify-between gap-2 text-xs xl:flex" onClick={() => setSplitOpen((v) => !v)}>
                  <span className="inline-flex items-center gap-2"><Columns2 className="size-3.5 text-blue-600" /> Split Session</span>
                  <Kbd>⌘⇧S</Kbd>
                </Button>
                <Button type="button" size="xs" variant={agentOnlyView ? 'secondary' : 'ghost'} className="hidden h-7 w-full justify-between gap-2 text-xs md:flex" onClick={() => setAgentOnlyView((v) => !v)}>
                  <span className="inline-flex items-center gap-2"><MessageSquare className="size-3.5 text-blue-600" /> {agentOnlyView ? 'Back to IDE view' : 'Agent-only view'}</span>
                  <Kbd>⌘B</Kbd>
                </Button>
              </div>
              <Separator />
              <div className="space-y-1">
                <p className="px-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Theme &amp; Preferences</p>
                {CODE_THEMES.map((t) => (
                  <Button
                    key={t.id}
                    type="button"
                    variant={themeId === t.id ? 'secondary' : 'ghost'}
                    className="flex h-auto w-full items-center justify-start gap-2 rounded-lg px-2 py-1.5 text-left"
                    onClick={() => setThemeId(t.id)}
                  >
                    <span className={cn('size-3.5 shrink-0 rounded-full', t.swatch)} />
                    <span className="min-w-0 flex-1 text-xs font-medium">{t.label}</span>
                    {themeId === t.id ? <Check className="size-3.5 text-blue-600" /> : null}
                  </Button>
                ))}
                <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-between gap-2 text-xs" onClick={() => setShortcutsOpen(true)}>
                  <span className="inline-flex items-center gap-2"><Keyboard className="size-3.5 text-blue-600" /> Keyboard shortcuts</span>
                  <Kbd>?</Kbd>
                </Button>
                <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => void toggleNotifications()}>
                  {notificationsOn ? <Bell className="size-3.5 text-blue-600" /> : <BellOff className="size-3.5 text-slate-400" />}
                  {notificationsOn ? 'Notifications: On' : 'Enable notifications'}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </header>

      {/* Phone: one slim row of small controls so Search, Preview, Overview, Browser, Terminal, and GitHub stay visible (John: important actions must be easy to find). */}
      {isMobile ? (
        <nav aria-label="Code actions" data-testid="code-phone-actions" className="relative z-20 mx-1.5 mt-1 flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-[#e1e8f2] bg-white/95 px-1 dark:border-border dark:bg-background/90">
          {([
            ['search', 'Search', () => setPaletteOpen(true), false, false],
            ['preview', 'Preview', () => openPanelTab('preview'), companionView === 'preview', false],
            ['overview', 'Overview', () => openPanelTab('overview'), companionView === 'overview', false],
            ['browser', 'Browser', () => openPanelTab('browser'), companionView === 'browser', false],
            ['terminal', 'Terminal', () => { setTerminalOpen((v) => !v); setTerminalMinimized(false); setMobileFocus('both') }, Boolean(terminalOpen && projectId), !projectId],
            ['github', 'GitHub', () => setGithubOpen(true), false, !projectId],
          ] as const).map(([key, label, onClick, active, disabled]) => (
            <Button
              key={key}
              type="button"
              size="xs"
              variant="ghost"
              disabled={disabled}
              aria-pressed={key === 'preview' || key === 'overview' || key === 'browser' || key === 'terminal' ? active : undefined}
              onClick={onClick}
              data-testid={'code-phone-action-' + key}
              className={cn('h-6 min-w-0 flex-1 gap-0 rounded-md px-0 text-[10.5px] font-medium text-slate-600 shadow-none hover:bg-[#f1f5fb] hover:text-[#0b1f33]', active && 'bg-blue-50 text-blue-700 hover:bg-blue-50')}
            >
              <span className="whitespace-nowrap">{label}</span>
            </Button>
          ))}
        </nav>
      ) : null}

      {/* Main workspace: Desktop 3-pane IDE; Phone keeps Files + Editor + Terminal AND Chat visible together */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden p-1.5 md:flex-row">
        {/* Workbench: files, editor, companion pane, terminal. Larger than the chat on desktop; top half on phone. */}
        {((!isMobile && rightOpen && !agentOnlyView) || (isMobile && mobileFocus !== 'chat')) ? (
          <aside
            className={cn(
              'flex min-w-0 flex-col overflow-hidden rounded-lg border border-[#e1e8f2] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-border dark:bg-card',
              isMobile ? (mobileFocus === 'code' ? 'min-h-0 flex-1' : 'h-[47%] min-h-[260px] shrink-0') : 'min-h-0 flex-1',
            )}
            data-testid="code-workbench-pane"
          >
            {rightPanelBody}
          </aside>
        ) : null}
        {/* Optional Split View of a second session */}
        {!isMobile && splitOpen ? (
          <div className="hidden min-h-0 w-[22rem] shrink-0 flex-col overflow-hidden rounded-xl border border-[#e5edf5] bg-white shadow-xs xl:flex dark:border-border dark:bg-card">
            <CodeSplitSessionPane
              projects={projects.map((p) => ({ id: p.id, label: projectLabel(p) }))}
              currentProjectId={projectId}
              onFocusProject={(id) => {
                setSplitOpen(false)
                openProject(id)
              }}
              onClose={() => setSplitOpen(false)}
            />
          </div>
        ) : null}

        {/* Chat pane: smaller column on the right, like Cursor and Claude Code */}
        <section
          data-code-chat
          aria-label="Agent Chat"
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-[#e1e8f2] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-border dark:bg-card',
            isMobile && mobileFocus === 'code' && 'hidden',
            agentOnlyView
              ? 'md:mx-auto md:max-w-4xl md:flex-1'
              : chatMinimized
                ? 'md:w-12 md:flex-none md:shrink-0'
                : 'md:w-[clamp(26rem,35vw,33rem)] md:flex-none md:shrink-0',
          )}
        >
          {/* Clean Agent Chat header */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#e6edf6] bg-[#fbfcfe] px-3 dark:border-border dark:bg-none dark:bg-card" data-testid="code-chat-header">
            <span className="flex min-w-0 items-center gap-2">
              <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600 dark:bg-blue-500/15">
                <MessageSquare className="size-3" />
              </span>
              {renamingSession && projectId ? (
                <form
                  className="flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (sessionNameInput.trim()) setTitle(sessionNameInput.trim())
                    setRenamingSession(false)
                  }}
                >
                  <Input value={sessionNameInput} onChange={(e) => setSessionNameInput(e.target.value)} className="h-6 w-36 text-xs" autoFocus />
                  <Button type="submit" size="xs" className="h-6 px-1.5 text-[10.5px]">Save</Button>
                </form>
              ) : (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0 text-xs font-semibold text-[#0b1f33] dark:text-foreground">Agent Chat</span>
                  {projectId && title && title !== 'New coding project' ? (
                    <span className="truncate text-[11px] text-slate-500" data-testid="code-chat-title">· {title}</span>
                  ) : null}
                </span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {projectId ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e5edf5] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-border dark:bg-card dark:text-muted-foreground">
                  {running ? <HarborPulseDot /> : <span className="size-1.5 rounded-full bg-emerald-500" />}
                  {running ? 'Working' : 'Ready'}
                </span>
              ) : null}
              {isMobile ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10.5px] text-slate-600"
                  onClick={() => setMobileFocus((f) => (f === 'chat' ? 'both' : 'chat'))}
                >
                  {mobileFocus === 'chat' ? 'Split' : 'Expand'}
                </Button>
              ) : null}
              {projectId ? (
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button type="button" size="icon-xs" variant="ghost" className="size-6 rounded-md text-slate-500 hover:text-slate-900" aria-label="Chat options" title="Chat options" data-testid="code-chat-menu-trigger" />
                    }
                  >
                    <MoreHorizontal className="size-3.5" />
                  </PopoverTrigger>
                  <PopoverContent align="end" side="bottom" sideOffset={6} className="w-56 space-y-1.5 p-2 text-xs">
                    <div className="px-1.5 pt-0.5 pb-1">
                      <p className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Transcript View</p>
                      <div className="grid grid-cols-3 gap-1">
                        {(['normal', 'thinking', 'verbose'] as const).map((mode) => (
                          <Button
                            key={mode}
                            type="button"
                            size="xs"
                            variant={transcriptMode === mode ? 'secondary' : 'ghost'}
                            className="h-6 px-1.5 text-[10.5px] capitalize"
                            onClick={() => setTranscriptMode(mode)}
                          >
                            {mode}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <Separator />
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => setChatSearchOpen((v) => !v)}>
                      <Search className="size-3.5 text-blue-600" /> Find in chat (⌘F)
                    </Button>
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => { setSessionNameInput(title); setRenamingSession(true) }}>
                      <Pencil className="size-3.5 text-blue-600" /> Rename session
                    </Button>
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={exportConversation}>
                      <Download className="size-3.5 text-blue-600" /> Export as Markdown
                    </Button>
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => void copyProjectDeepLink()}>
                      {copiedDeepLink ? <Check className="size-3.5 text-emerald-600" /> : <Link2 className="size-3.5 text-blue-600" />}
                      {copiedDeepLink ? 'Deep link copied!' : 'Copy deep link'}
                    </Button>
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => { if (visibleItems.length > 2) setRewindCutoff(Math.max(1, visibleItems.length - 2)); setChangesOpen(true) }}>
                      <RotateCcw className="size-3.5 text-blue-600" /> Rewind conversation
                    </Button>
                    {rewindCutoff !== null ? (
                      <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs text-blue-700" onClick={() => setRewindCutoff(null)}>
                        <History className="size-3.5" /> Restore full transcript
                      </Button>
                    ) : null}
                    <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => { if (projectId) { setArchivedIds((prev) => Array.from(new Set([...prev, projectId]))); router.push('/app/agent-lab/code') } }}>
                      <Archive className="size-3.5 text-slate-500" /> Archive session
                    </Button>
                    {!isMobile ? (
                      <Button type="button" size="xs" variant="ghost" className="h-7 w-full justify-start gap-2 text-xs" onClick={() => setChatMinimized((v) => !v)}>
                        {chatMinimized ? <Maximize2 className="size-3.5 text-slate-500" /> : <Minimize2 className="size-3.5 text-slate-500" />}
                        {chatMinimized ? 'Expand chat pane' : 'Minimize chat pane'}
                      </Button>
                    ) : null}
                  </PopoverContent>
                </Popover>
              ) : null}
            </span>
          </div>
          {chatSearchOpen && projectId && !chatMinimized ? (
            <div className="flex shrink-0 items-center gap-2 border-b border-[#e5edf5] bg-white px-3 py-1.5" data-testid="code-chat-search">
              <Search className="size-3.5 text-slate-400" />
              <Input
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
                placeholder="Find in this conversation…"
                className="h-7 flex-1 text-xs"
                autoFocus
              />
              {chatSearchQuery.trim() ? (
                <Badge variant="secondary" className="h-5 text-[10px]">
                  {items.filter((it) => typeof it.text === 'string' && it.text.toLowerCase().includes(chatSearchQuery.toLowerCase())).length} matches
                </Badge>
              ) : null}
              <Button type="button" size="icon-xs" variant="ghost" onClick={() => { setChatSearchOpen(false); setChatSearchQuery('') }}>
                <X className="size-3" />
              </Button>
            </div>
          ) : null}
          {steeredNotice ? (
            <div className="flex shrink-0 items-center justify-between border-b border-blue-200 bg-blue-50/90 px-3 py-1.5 text-[11px] font-medium text-blue-800">
              <span>Steering queued — the agent will pick up your correction at its next step.</span>
              <Button type="button" size="icon-xs" variant="ghost" onClick={() => setSteeredNotice(false)}><X className="size-3" /></Button>
            </div>
          ) : null}
          {error ? (
            <div className="shrink-0 px-4 pt-3">
              <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 rounded-xl border border-[#f1d9d9] bg-[#fdf7f7] px-3 py-1.5 text-[11.5px] text-[#9a3b3b] shadow-[0_1px_2px_rgba(11,31,51,0.03)]" data-testid="code-chat-error">
                <span>{error}</span>
                <Button variant="link" size="xs" type="button" className="font-semibold" onClick={() => setError(null)}>
                  Dismiss
                </Button>
              </div>
            </div>
          ) : null}

          <div className="relative flex min-h-0 flex-1 flex-col" data-chat-thread>
          {/* Phone companion sits in the chat thread area only, so the Agent Chat header and composer stay visible. */}
          {isMobile && companionShell ? (
            <div className="absolute inset-0 z-30 flex min-h-0 flex-col overflow-hidden border-y border-[#e5edf5] bg-white dark:border-border dark:bg-card" data-testid="code-companion-pane">
              {companionShell}
            </div>
          ) : null}
          <div ref={chatScrollRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_90%_50%_at_50%_10%,rgba(37,99,235,0.08),transparent_70%),radial-gradient(ellipse_85%_45%_at_50%_100%,rgba(6,182,212,0.09),transparent_70%),linear-gradient(180deg,#ffffff_0%,#f7faff_100%)] pt-1 pb-4 dark:bg-none" data-testid="code-chat-scroll">
            {!projectId ? (
              /* Empty / New Coding Project Hero (matches Chat & Builder Harbor Light craft) */
              <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-6">
                <div className="mb-6 flex flex-col items-center text-center">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs dark:border-blue-500/30 dark:bg-card dark:text-foreground">
                    <span className="inline-flex size-4 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-500 text-white">
                      <Sparkles className="size-2.5" />
                    </span>
                    Files · Live Diffs · GitHub · Preview
                  </div>
                  <h1 className="text-3xl font-semibold tracking-[-0.03em] text-slate-900 sm:text-4xl dark:text-foreground">
                    What are we coding today?
                  </h1>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-500 dark:text-muted-foreground">
                    Inspect every file, review real before/after diffs with Keep or Roll back, preview your app live, and push straight to GitHub.
                  </p>
                </div>

                {/* Elevated Hero Composer */}
                <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_6px_28px_rgba(15,23,42,0.06)] focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100 dark:border-border dark:bg-card dark:focus-within:ring-blue-500/20">
                  {attachments.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-3 pt-2.5 pb-2 dark:border-border">
                      {attachments.map((f, idx) => (
                        <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 dark:bg-muted dark:text-foreground">
                          <Paperclip className="size-3" /> {f.name}
                          <Button variant="ghost" size="icon-xs" type="button" aria-label={`Remove ${f.name}`} className="size-4" onClick={() => setAttachments((a) => a.filter((_, i) => i !== idx))}>
                            <X className="size-3" />
                          </Button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void submitPrompt()
                      }
                    }}
                    rows={3}
                    placeholder="Describe the feature, app, API, or refactor you want to build…"
                    className="min-h-[88px] w-full resize-none border-0 bg-transparent px-4 pt-3.5 pb-2 text-sm text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0 dark:text-foreground"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-2 dark:border-border dark:bg-muted/30">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-8 gap-1.5 rounded-xl px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                      >
                        <Paperclip className="size-3.5" /> Attach
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        aria-pressed={planFirst}
                        onClick={() => setPlanFirst((v) => !v)}
                        className={cn(
                          'h-8 gap-1.5 rounded-xl px-2.5 text-xs font-medium transition',
                          planFirst
                            ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-500/20 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900',
                        )}
                      >
                        <ListChecks className="size-3.5" /> Ask before edits
                      </Button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button type="button" size="icon-xs" variant="ghost" className="hidden size-7 rounded-lg text-slate-500 hover:text-blue-600 sm:inline-flex" aria-label="Voice call with agent" title="Voice call with agent" />
                          }
                        >
                          <PhoneCall className="size-3.5" />
                        </PopoverTrigger>
                        <PopoverContent align="end" side="top" className="w-64 space-y-2 p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#0b1f33]">Live Voice Call</span>
                            <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                          </div>
                          <p className="text-[11px] text-slate-500">Use the mic button next to Send for voice dictation now. Full live two-way voice calls connect when the Rust voice stream is wired.</p>
                        </PopoverContent>
                      </Popover>
                      <VoiceButton
                        disabled={sending || transcribing}
                        busy={transcribing}
                        onRecorded={(f) => void sendRecording(f)}
                        onRecordingChange={setRecording}
                        stopRef={stopRecordingRef}
                      />
                      <Button
                        size="sm"
                        disabled={sending || (!draft.trim() && !attachments.length && !recording)}
                        onClick={() => (recording ? stopRecordingRef.current?.() : void submitPrompt())}
                        className="h-9 gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 text-xs font-semibold text-white shadow-xs hover:from-blue-700 hover:to-blue-600 disabled:opacity-40"
                      >
                        {sending ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowUp className="size-3.5" />}
                        Start coding
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Quick coding starter cards (matches Chat's 2x2 crisp starter grid) */}
                <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((s) => (
                    <Button
                      variant="outline"
                      key={s.label}
                      type="button"
                      disabled={sending}
                      onClick={() => void submitPrompt(s.prompt)}
                      className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-50 dark:border-border dark:bg-card"
                    >
                      <Badge variant="secondary" className="shrink-0 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                        {s.tag}
                      </Badge>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800 dark:text-foreground">
                        {s.label}
                      </span>
                      <ArrowRight className="size-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              /* Active Project Conversation Thread */
              <div
                className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-4 sm:px-5"
                onMouseUp={() => {
                  const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : ''
                  setChatQuote(sel.length >= 6 ? sel.slice(0, 400) : '')
                }}
                onClick={(e) => {
                  const target = e.target as HTMLElement | null
                  if (!target || !codeFiles?.length) return
                  const codeEl = target.closest('code')
                  const token = (codeEl?.textContent ?? '').trim().replace(/^@/, '')
                  if (!token || token.includes(' ') || !token.includes('.')) return
                  const hit = codeFiles.find((f) => f.path === token || f.path.endsWith('/' + token) || f.name === token)
                  if (hit) openFileInEditor(hit.path)
                }}
              >
                {rewindCutoff !== null ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs text-blue-900">
                    <span>Conversation rewound locally to {rewindCutoff} items.</span>
                    <Button type="button" size="xs" variant="link" className="h-auto px-0 text-xs" onClick={() => setRewindCutoff(null)}>Restore all</Button>
                  </div>
                ) : null}
                {loadingChat && visibleItems.length === 0 ? (
                  <div className="space-y-3 py-6">
                    <HarborShimmer className="h-14 w-3/4 rounded-2xl" />
                    <HarborShimmer className="ml-auto h-11 w-1/2 rounded-2xl" />
                    <HarborShimmer className="h-20 w-5/6 rounded-2xl" />
                  </div>
                ) : projectId && visibleItems.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center px-2 py-4 text-center max-md:hidden" data-testid="code-chat-empty">
                    <div className="flex w-full max-w-[19rem] flex-col items-center px-2 py-2 text-center">
                      <p className="text-[13px] font-semibold tracking-tight text-[#0b1f33] dark:text-foreground">What should we build?</p>
                      <p className="mt-1 max-w-[17rem] text-xs leading-relaxed text-slate-500">Describe a change, bug fix, or new file. The agent edits in this workspace and shows every step live.</p>
                      <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                        {['Explain project structure', 'Run tests', 'Add a new feature'].map((label) => (
                          <Button
                            key={label}
                            type="button"
                            size="xs"
                            variant="outline"
                            className="h-6 rounded-md border-[#e1e8f2] bg-white px-2 text-[11px] font-normal text-slate-600 shadow-none hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                            onClick={() => setDraft(label)}
                          >
                            {label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <CustomerThread
                    items={visibleItems}
                    live={running}
                    endedBadly={!running && ['stopped', 'failed', 'error'].includes(status)}
                    renderAction={(item) => {
                      const edit = inlineEditFromItem(item)
                      if (edit) return <InlineDiffBubble edit={edit} />
                      const line = statusLines.get(item.id)
                      if (line) return <StepNote line={line} />
                      if (transcriptMode === 'verbose' && item.type === 'action') {
                        return (
                          <div className="rounded-md border border-[#e5edf5] bg-[#f8fafd] px-2.5 py-1 font-mono text-[11px] text-slate-600">
                            {item.tool || 'tool'}: {item.detail || item.text || 'completed'}
                          </div>
                        )
                      }
                      return null
                    }}
                    renderHiddenMessage={(item) => {
                      const line = statusLines.get(item.id)
                      if (line) return <StepNote line={line} />
                      if ((transcriptMode === 'thinking' || transcriptMode === 'verbose') && item.text?.trim()) {
                        return (
                          <div className="rounded-lg border border-blue-100 bg-blue-50/40 px-3 py-1.5 text-xs text-slate-600">
                            <span className="mr-1.5 text-[10px] font-semibold tracking-wide text-blue-700 uppercase">Step</span>
                            {item.text.trim().slice(0, 240)}
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                )}

                {running && live.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-blue-200/80 bg-blue-50/60 px-3 py-2 text-xs text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
                    <HarborPulseDot />
                    <span className="font-medium">Editing:</span>
                    <span className="truncate font-mono text-[11px]">{live[live.length - 1].path}</span>
                  </div>
                ) : null}

                {questions.map((q) => (
                  <AgentQuestionCard key={q.key} chat={projectId} pending={q} />
                ))}

                <div ref={endRef} className="h-3 shrink-0" />
              </div>
            )}
          </div>
          {changesOpen ? <div className="absolute inset-0 z-20 bg-[#f6f9fc] dark:bg-background" data-testid="code-changes-backdrop" aria-hidden /> : null}
              {changesOpen ? (
                <div className="absolute inset-x-2 top-2 bottom-2 z-30 flex flex-col" data-testid="code-changes-popover">
                  <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#e5edf5] bg-white shadow-[0_1px_2px_rgba(11,31,51,0.05),0_18px_40px_-18px_rgba(11,31,51,0.35)] dark:border-border dark:bg-card" data-testid="code-changes-dock">
                  <div className="min-h-0 flex-1 overflow-hidden">
          <div className="flex h-full min-h-0 flex-col">
            {!latestChangeTurn || latestChangeTurn.files.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <span className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-muted">
                  <FileDiff className="size-5" />
                </span>
                <p className="text-sm font-semibold text-slate-800 dark:text-foreground">No changes to review yet</p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-muted-foreground">
                  When the coding agent edits files, real before/after diffs appear here with Keep and Roll back controls.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5edf5] bg-slate-50/70 px-3.5 py-2 dark:border-border dark:bg-muted/30">
                  <div className="flex items-center gap-2 text-xs">
                    <History className="size-3.5 text-blue-600" />
                    <span className="font-semibold text-slate-800 dark:text-foreground">
                      {latestChangeTurn.files.length} changed {latestChangeTurn.files.length === 1 ? 'file' : 'files'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={diffBusy}
                      onClick={() => void runChangeOp('undo', latestChangeTurn.seq)}
                      className="h-7 gap-1 rounded-lg border-slate-200 bg-white px-2 text-xs"
                    >
                      <Undo2 className="size-3" /> Roll back all
                    </Button>
                    <Button
                      size="sm"
                      disabled={diffBusy}
                      onClick={() => void runChangeOp('keep', latestChangeTurn.seq)}
                      className="h-7 gap-1 rounded-lg bg-blue-600 px-2.5 text-xs text-white hover:bg-blue-700"
                    >
                      <Check className="size-3" /> Keep all
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[#e5edf5] bg-[#fbfcfe] px-3 py-1.5 text-[11px] dark:border-border">
                  <div className="flex items-center gap-1">
                    {(['latest', 'all', 'uncommitted', 'branch'] as const).map((mode) => (
                      <Button
                        key={mode}
                        type="button"
                        size="xs"
                        variant={diffCompareMode === mode ? 'secondary' : 'ghost'}
                        className="h-5 px-1.5 text-[10.5px] capitalize"
                        onClick={() => setDiffCompareMode(mode)}
                      >
                        {mode === 'latest' ? 'Latest turn' : mode === 'all' ? 'All turns' : mode === 'uncommitted' ? 'Uncommitted' : 'Branch'}
                      </Button>
                    ))}
                  </div>
                  {(diffCompareMode === 'uncommitted' || diffCompareMode === 'branch') ? (
                    <span className="text-[10px] text-slate-400">Git compare awaits Rust backend</span>
                  ) : null}
                </div>
                <div className="flex max-h-32 shrink-0 flex-col gap-0.5 overflow-y-auto border-b border-[#e5edf5] px-2 py-1.5 dark:border-border">
                  {latestChangeTurn.files.map((f, idx) => {
                    const display = f.display || f.path
                    const active = selectedDiff?.seq === latestChangeTurn.seq && selectedDiff?.index === idx
                    return (
                      <Button
                        variant="ghost"
                        key={`${latestChangeTurn.seq}-${idx}`}
                        type="button"
                        onClick={() => setSelectedDiff({ seq: latestChangeTurn.seq, index: idx, path: display })}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                          active ? 'bg-blue-50 font-medium text-blue-900 dark:bg-blue-500/15 dark:text-blue-100' : 'hover:bg-slate-100 dark:hover:bg-muted',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{display}</span>
                        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                          {f.added ? <span className="text-emerald-600">+{f.added}</span> : null}
                          {f.deleted ? <span className="text-rose-600">-{f.deleted}</span> : null}
                        </span>
                      </Button>
                    )
                  })}
                </div>
                <div className="min-h-[120px] flex-1 overflow-auto px-3 py-2">
                  {selectedDiff ? (
                    <div className="space-y-2">
                      <DiffView
                        readable
                        chat={projectId}
                        seq={selectedDiff.seq}
                        index={selectedDiff.index}
                        state={changes.state}
                        busy={diffBusy}
                        onHunk={(op, hunk) => void runChangeOp(op, selectedDiff.seq, selectedDiff.index, hunk)}
                      />
                      <form
                        className="flex items-center gap-1.5 border-t border-[#e5edf5] pt-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          if (!diffCommentText.trim()) return
                          setDraft((d) => (d ? d + "\n" : "") + "Comment on diff @" + selectedDiff.path + ": " + diffCommentText.trim())
                          setDiffCommentText("")
                          setChangesOpen(false)
                        }}
                      >
                        <Input
                          value={diffCommentText}
                          onChange={(e) => setDiffCommentText(e.target.value)}
                          placeholder={"Comment on " + selectedDiff.path + " for the agent…"}
                          className="h-7 flex-1 text-xs"
                        />
                        <Button type="submit" size="xs" variant="secondary" className="h-7">Comment</Button>
                      </form>
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
                  </div>
                </div>
                </div>
              ) : null}
          </div>

          {/* Floating Quote selection action */}
          {projectId && chatQuote ? (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-blue-200/80 bg-blue-50/70 px-3 py-1 text-xs">
              <span className="truncate text-blue-900">Selected: &ldquo;{chatQuote.slice(0, 60)}{chatQuote.length > 60 ? "…" : ""}&rdquo;</span>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  className="h-6 gap-1 px-2 text-[11px]"
                  onClick={() => {
                    setDraft((d) => (d ? d + "\n" : "") + "> " + chatQuote + "\n\n")
                    setChatQuote("")
                  }}
                >
                  <Quote className="size-3" /> Quote
                </Button>
                <Button type="button" size="icon-xs" variant="ghost" className="size-5" aria-label="Dismiss quote" onClick={() => setChatQuote("")}>
                  <X className="size-3" />
                </Button>
              </div>
            </div>
          ) : null}
          {/* Contextual Suggested Next Prompt chips (AI prediction awaits Rust backend) */}
          {projectId && visibleItems.length > 0 && !running && !draft.trim() && !changesOpen ? (
            <div className="hidden shrink-0 items-center gap-1.5 overflow-x-auto border-t border-blue-100/80 bg-gradient-to-r from-[#f6f9ff] to-[#fafcff] px-3 py-1.5 sm:flex dark:border-border dark:bg-card" data-testid="code-suggested-prompts">
              <Sparkles className="size-3 shrink-0 text-blue-500" />
              {(pending.length > 0
                ? ["Review pending changes", "Run build & verify", "Summarize what changed"]
                : activePreviewUrl
                  ? ["Verify live preview", "Improve visual polish", "Check mobile layout"]
                  : ["Explain project structure", "Run tests", "Add a new feature"]
              ).map((label) => (
                <Button
                  key={label}
                  type="button"
                  size="xs"
                  variant="outline"
                  className="h-6 shrink-0 rounded-full border-[#dbe5f3] bg-white px-2.5 text-[11px] font-normal text-slate-600 hover:border-blue-300 hover:text-blue-700"
                  onClick={() => setDraft(label)}
                >
                  {label}
                </Button>
              ))}
            </div>
          ) : null}
          {/* Changes: compact bar above the composer; expands upward over the chat. */}
          {projectId ? (
            <div className="relative z-40 shrink-0 border-t border-[#e6edf6] bg-white px-3 pt-1.5 pb-0.5 dark:border-border dark:bg-background/90" data-testid="code-changes-bar">
              <Button
                type="button"
                variant="ghost"
                aria-expanded={changesOpen}
                aria-label={changesOpen ? 'Collapse changes' : 'Expand changes'}
                data-testid="code-changes-toggle"
                onClick={() => setChangesOpen((v) => !v)}
                className="flex h-7 w-full items-center justify-between gap-2 rounded-md border border-[#e1e8f2] bg-[#fbfcfe] px-2.5 text-xs font-medium text-[#0b1f33] shadow-none hover:border-blue-300 hover:bg-white dark:border-border dark:bg-card dark:text-foreground"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <FileDiff className="size-3.5 text-primary" />
                  <span>Changes</span>
                  <span className="text-slate-400">·</span>
                  <span className={cn('truncate', pending.length > 0 ? 'font-semibold text-blue-700 dark:text-blue-300' : 'text-slate-500')} data-testid="code-changes-count">
                    {pending.length > 0 ? `${pending.length} to review` : 'Nothing to review'}
                  </span>
                </span>
                <ChevronDown className={cn('size-3.5 shrink-0 text-slate-500 transition-transform', !changesOpen && 'rotate-180')} />
              </Button>
            </div>
          ) : null}

          {/* Active project composer + ChangedFilesBar */}
          {projectId ? (
            <div data-code-composer className="shrink-0 bg-white px-3 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-3.5 dark:border-border dark:bg-none dark:bg-background/90">
              <div className="mx-auto w-full max-w-3xl space-y-2">


                {projectId && draft.startsWith('/') ? (
                  <div className="overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-md" role="listbox" aria-label="Slash commands" data-testid="code-slash-menu">
                    {SLASH_COMMANDS.filter((c) => c.cmd.startsWith(draft.trim().split(' ')[0].toLowerCase())).map((c) => (
                      <Button
                        key={c.cmd}
                        type="button"
                        variant="ghost"
                        role="option"
                        className="h-8 w-full justify-start gap-2 px-2 text-xs font-normal"
                        onClick={() => runSlashCommand(c.cmd)}
                      >
                        <Kbd>{c.cmd}</Kbd>
                        <span className="truncate text-slate-600 dark:text-muted-foreground">{c.hint}</span>
                      </Button>
                    ))}
                  </div>
                ) : null}
                {sideQuestionOpen ? (
                  <div className="rounded-xl border border-[#dbe5f3] bg-gradient-to-b from-white to-[#f7faff] p-2.5 text-xs shadow-[0_1px_2px_rgba(11,31,51,0.04)]" data-testid="code-side-question">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#0b1f33]"><MessageCircleQuestion className="size-3.5 shrink-0 text-blue-600" /> Side question</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10.5px] text-slate-400">Saved here only · connects later</span>
                        <Button type="button" size="icon-xs" variant="ghost" className="size-5" onClick={() => setSideQuestionOpen(false)}><X className="size-3" /></Button>
                      </div>
                    </div>
                    <form
                      className="flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!sideQuestionDraft.trim()) return
                        setSideNotes((prev) => [{ q: sideQuestionDraft.trim(), at: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }, ...prev].slice(0, 5))
                        setSideQuestionDraft('')
                      }}
                    >
                      <Input value={sideQuestionDraft} onChange={(e) => setSideQuestionDraft(e.target.value)} placeholder="Ask a side question…" className="h-7 flex-1 bg-white text-xs" />
                      <Button type="submit" size="xs" className="h-7">Save note</Button>
                    </form>
                    {sideNotes.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {sideNotes.map((n, i) => (
                          <li key={i} className="flex items-center justify-between rounded-md bg-white/80 px-2 py-1 text-[11px] text-slate-700">
                            <span className="truncate">{n.q}</span>
                            <span className="shrink-0 text-[10px] text-slate-400">{n.at}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                {mentionOpen ? (
                  <div className="overflow-hidden rounded-xl border border-[#dbe5f3] bg-white p-2 shadow-md" data-testid="code-mention-menu">
                    <div className="mb-1.5 flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-slate-600">Add Context (@ mention)</span>
                      <Button type="button" size="icon-xs" variant="ghost" className="size-5" onClick={() => setMentionOpen(false)}><X className="size-3" /></Button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pb-1.5">
                      {[
                        { label: '@terminal', insert: '@terminal ' },
                        { label: '@git-diff', insert: '@git-diff ' },
                        { label: '@past-chat', insert: '@past-chat ' },
                        ...(openFilePath ? [{ label: `@${openFilePath.replace(/^out\//, '')}`, insert: `@${openFilePath.replace(/^out\//, '')} ` }] : []),
                      ].map((m) => (
                        <Button
                          key={m.label}
                          type="button"
                          size="xs"
                          variant="outline"
                          className="h-6 rounded-full text-[11px]"
                          onClick={() => {
                            setDraft((d) => (d.endsWith('@') ? d.slice(0, -1) + m.insert : d + (d && !d.endsWith(' ') ? ' ' : '') + m.insert))
                            setMentionOpen(false)
                          }}
                        >
                          {m.label}
                        </Button>
                      ))}
                    </div>
                    {codeFiles && codeFiles.length > 0 ? (
                      <div className="max-h-28 space-y-0.5 overflow-y-auto border-t border-[#e5edf5] pt-1">
                        {codeFiles.slice(0, 10).map((f) => (
                          <Button
                            key={f.path}
                            type="button"
                            size="xs"
                            variant="ghost"
                            className="h-6 w-full justify-start gap-1.5 px-1.5 font-mono text-[11px]"
                            onClick={() => {
                              const tag = `@${f.path.replace(/^out\//, '')} `
                              setDraft((d) => (d.endsWith('@') ? d.slice(0, -1) + tag : d + (d && !d.endsWith(' ') ? ' ' : '') + tag))
                              setMentionOpen(false)
                            }}
                          >
                            <FileCode2 className="size-3 text-blue-600" />
                            <span className="truncate">{f.path.replace(/^out\//, '')}</span>
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const dropped = Array.from(e.dataTransfer.files ?? [])
                    if (dropped.length) setAttachments((a) => [...a, ...dropped].slice(0, 20))
                  }}
                  onPaste={(e) => {
                    const pastedFiles = Array.from(e.clipboardData?.files ?? [])
                    if (pastedFiles.length) setAttachments((a) => [...a, ...pastedFiles].slice(0, 20))
                  }}
                  className="overflow-hidden rounded-xl border border-[#dbe5f3] bg-white shadow-[0_1px_2px_rgba(11,31,51,0.04),0_12px_30px_-18px_rgba(11,31,51,0.28)] focus-within:border-[#b9cdf7] focus-within:ring-4 focus-within:ring-[#1652f0]/10 dark:border-border dark:bg-card"
                >
                  {attachments.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-3 pt-2 pb-1.5 dark:border-border">
                      {attachments.map((f, idx) => (
                        <span key={`${f.name}-${idx}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 dark:bg-muted dark:text-foreground">
                          <Paperclip className="size-3" /> {f.name}
                          <Button variant="ghost" size="icon-xs" type="button" aria-label={`Remove ${f.name}`} className="size-4" onClick={() => setAttachments((a) => a.filter((_, i) => i !== idx))}>
                            <X className="size-3" />
                          </Button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <Textarea
                    value={draft}
                    onChange={(e) => {
                      const val = e.target.value
                      setDraft(val)
                      if (val.endsWith('@')) setMentionOpen(true)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void submitPrompt()
                        return
                      }
                      if (e.key === 'ArrowUp' && !draft.trim() && promptHistory.length > 0) {
                        e.preventDefault()
                        const next = Math.min(historyIdx + 1, promptHistory.length - 1)
                        setHistoryIdx(next)
                        setDraft(promptHistory[next])
                        return
                      }
                      if (e.key === 'ArrowDown' && historyIdx >= 0) {
                        e.preventDefault()
                        const next = historyIdx - 1
                        setHistoryIdx(next)
                        setDraft(next >= 0 ? promptHistory[next] : '')
                      }
                    }}
                    rows={2}
                    placeholder={running ? 'Queue a follow-up edit…' : 'Ask for a change, bug fix, or new file…'}
                    className="min-h-[52px] max-h-36 w-full resize-none border-0 bg-transparent px-3.5 pt-2.5 pb-1.5 text-sm shadow-none placeholder:text-slate-400 focus-visible:ring-0"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#eef3fa] bg-[#f8fbff] px-2.5 py-1.5 dark:border-border dark:bg-muted/30">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        aria-label="Slash commands"
                        data-testid="code-slash-button"
                        onClick={() => setDraft((d) => (d.startsWith('/') ? '' : '/'))}
                        className="h-8 gap-1 px-2 text-xs font-medium text-slate-600"
                      >
                        <Slash className="size-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-8 gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-200/60"
                      >
                        <Paperclip className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant={mentionOpen ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => setMentionOpen((v) => !v)}
                        data-testid="code-mention-trigger"
                        className="h-7 gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                        title="Mention files, terminal output, diffs, or past chats (@)"
                      >
                        <AtSign className="size-3.5" />
                        <span className="hidden sm:inline">Context</span>
                      </Button>
                      <CodeModesPopover
                        selectedModel={selectedModel}
                        onModelChange={setSelectedModel}
                        agentMode={agentMode}
                        onAgentModeChange={(m) => {
                          setAgentMode(m)
                          setPlanFirst(m === 'plan')
                        }}
                        permissionMode={permissionMode}
                        onPermissionModeChange={(p) => {
                          setPermissionMode(p)
                          setPlanFirst(p === 'ask')
                        }}
                        effortLevel={effortLevel}
                        onEffortLevelChange={setEffortLevel}
                        outputStyle={outputStyle}
                        onOutputStyleChange={setOutputStyle}
                        plannerExecutor={plannerExecutor}
                        onPlannerExecutorChange={setPlannerExecutor}
                        deepReasoning={deepReasoning}
                        onDeepReasoningChange={setDeepReasoning}
                        liveModelName={modelName}
                      />
                      <Button
                        type="button"
                        variant={sideQuestionOpen ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => { setMentionOpen(false); setSideQuestionOpen((v) => !v) }}
                        className="hidden h-7 gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:text-slate-900 sm:inline-flex"
                        title="Ask a side question without interrupting the main chat"
                      >
                        <span>Side Q</span>
                      </Button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button type="button" size="icon-xs" variant="ghost" className="size-7 rounded-lg text-slate-500 hover:text-blue-600" aria-label="Voice call with agent" title="Voice call with agent" />
                          }
                        >
                          <PhoneCall className="size-3.5" />
                        </PopoverTrigger>
                        <PopoverContent align="end" side="top" className="w-64 space-y-2 p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#0b1f33]">Live Voice Call</span>
                            <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                          </div>
                          <p className="text-[11px] text-slate-500">Use the mic button next to Send for voice dictation now. Full live two-way voice calls connect when the Rust voice stream is wired.</p>
                        </PopoverContent>
                      </Popover>
                      <VoiceButton
                        disabled={sending || transcribing}
                        busy={transcribing}
                        onRecorded={(f) => void sendRecording(f)}
                        onRecordingChange={setRecording}
                        stopRef={stopRecordingRef}
                      />
                      {running && !draft.trim() && !attachments.length && !recording ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={stopping}
                          onClick={() => void stopRun()}
                          className="h-8 gap-1.5 rounded-xl border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          {stopping ? <Loader2 className="size-3.5 animate-spin" /> : <Square className="size-3 fill-current" />}
                          Stop
                        </Button>
                      ) : (
                        <Button
                          size="icon"
                          disabled={sending || (!draft.trim() && !attachments.length && !recording)}
                          onClick={() => (recording ? stopRecordingRef.current?.() : void submitPrompt())}
                          aria-label="Send"
                          className="size-8 rounded-full bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#4F46E5] text-white shadow-[0_4px_14px_-2px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] hover:from-[#1D4ED8] hover:to-[#4338CA] disabled:opacity-45"
                        >
                          {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </section>

      </div>

      {/* Shared hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? [])
          if (picked.length) setAttachments((a) => [...a, ...picked].slice(0, 20))
          e.target.value = ''
        }}
      />

      <Dialog open={githubOpen} onOpenChange={setGithubOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl" data-testid="code-github-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <GitBranch className="size-4 text-primary" /> Source Control &amp; GitHub · branch {ghBranch || 'main'}
            </DialogTitle>
          </DialogHeader>
          <Tabs value={githubTab} onValueChange={(v) => setGithubTab(v as 'push' | 'prs' | 'ai')} className="space-y-3">
            <TabsList className="grid h-8 w-full grid-cols-3">
              <TabsTrigger value="push" className="text-xs">Push &amp; Commits</TabsTrigger>
              <TabsTrigger value="prs" className="text-xs">PRs &amp; CI Status</TabsTrigger>
              <TabsTrigger value="ai" className="text-xs">AI Commit &amp; Conflicts</TabsTrigger>
            </TabsList>
            <div className={githubTab === 'push' ? 'block' : 'hidden'}>
              <GitHubExportPanel
                chat={projectId}
                app={activeAppName}
                fileCount={codeFiles?.length ?? 0}
                projectTitle={title}
              />
            </div>
            {githubTab === 'prs' ? (
              <div className="space-y-2.5 text-xs">
                <Card className="gap-1.5 rounded-xl border-[#e5edf5] py-3 shadow-none">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xs font-semibold">Pull Request &amp; CI Checks</CardTitle>
                      <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 px-4 py-0 pt-1 text-slate-600">
                    <p>Open PR creation, live CI check status, auto-fix failing checks, and GitHub PR review will sync here once the Rust GitHub integration is wired.</p>
                    <Button size="xs" variant="outline" onClick={() => { setDraft('Draft a pull request title and summary for the current changes.'); setGithubOpen(false) }}>
                      Draft PR summary in chat
                    </Button>
                  </CardContent>
                </Card>
              </div>
            ) : null}
            {githubTab === 'ai' ? (
              <div className="space-y-2.5 text-xs">
                <Card className="gap-1.5 rounded-xl border-[#e5edf5] py-3 shadow-none">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xs font-semibold">AI Commit Message &amp; Merge Conflicts</CardTitle>
                      <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2 px-4 py-0 pt-1">
                    <Button size="xs" variant="outline" onClick={() => { setDraft('Write a concise conventional commit message for all changes in this session.'); setGithubOpen(false) }}>
                      Generate commit message in chat
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => { setDraft('Check for any git merge conflicts in the project and help resolve them.'); setGithubOpen(false) }}>
                      Resolve merge conflicts in chat
                    </Button>
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Unified Command Palette (⌘K) */}
      <CodeCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        files={(codeFiles ?? []).map((f) => ({ path: f.path, name: f.name }))}
        projects={projects.filter((p) => !archivedIds.includes(p.id)).map((p) => ({ id: p.id, label: projectLabel(p), meta: projectMeta(p) }))}
        onOpenFile={openFileInEditor}
        onOpenProject={openProject}
        actions={[
          { id: 'files', label: 'Files & Editor', hint: 'Open project file tree and editor', group: 'Views', icon: PALETTE_ICONS.FileCode2, onSelect: () => openPanelTab('files') },
          { id: 'preview', label: 'Running Preview', hint: 'Inspect the live running app', group: 'Views', icon: PALETTE_ICONS.Eye, onSelect: () => openPanelTab('preview') },
          { id: 'browser', label: 'Built-in Browser', hint: 'Browse docs or external sites beside chat', group: 'Views', icon: PALETTE_ICONS.Globe, onSelect: () => openPanelTab('browser') },
          { id: 'overview', label: 'Session Overview', hint: 'Changes, artifacts, plan progress, and PRs', group: 'Views', icon: PALETTE_ICONS.LayoutDashboard, onSelect: () => openPanelTab('overview') },
          { id: 'changes', label: 'Toggle Changes Drawer', hint: 'Expand or collapse diffs above composer', group: 'Workspace', icon: PALETTE_ICONS.FileDiff, onSelect: () => setChangesOpen((v) => !v) },
          { id: 'terminal', label: 'Toggle Terminal', hint: 'Show or hide interactive terminal under editor', group: 'Workspace', shortcut: '⌘J', icon: PALETTE_ICONS.Terminal, onSelect: () => setTerminalOpen((v) => !v) },
          { id: 'split', label: 'Split View of Two Sessions', hint: 'Compare another project side by side', group: 'Workspace', shortcut: '⌘⇧S', icon: PALETTE_ICONS.Columns2, onSelect: () => setSplitOpen((v) => !v) },
          { id: 'agent-view', label: 'Toggle Agent-Only / IDE View', hint: 'Focus on chat or full 3-pane IDE', group: 'Workspace', shortcut: '⌘B', icon: PALETTE_ICONS.MessageSquare, onSelect: () => setAgentOnlyView((v) => !v) },
          { id: 'skills', label: 'Skills & MCP Connectors', hint: 'Open Skills, Connectors, Plugins & Hooks', group: 'Tools & Hub', icon: PALETTE_ICONS.Wrench, onSelect: () => { setHubTab('skills'); setHubOpen(true) } },
          { id: 'agents', label: 'Agents & Workflows', hint: 'Subagents, swarms, automations & cloud agents', group: 'Tools & Hub', icon: PALETTE_ICONS.Bot, onSelect: () => { setHubTab('agents'); setHubOpen(true) } },
          { id: 'review', label: 'Code Review & Security', hint: 'Run code/security review & session goal', group: 'Tools & Hub', icon: PALETTE_ICONS.ShieldCheck, onSelect: () => { setHubTab('review'); setHubOpen(true) } },
          { id: 'github', label: 'GitHub & Source Control', hint: 'Push, commit history, PRs & CI status', group: 'Tools & Hub', icon: PALETTE_ICONS.GitBranch, onSelect: () => setGithubOpen(true) },
          { id: 'find', label: 'Find in Conversation', hint: 'Search messages in the open chat', group: 'Session', shortcut: '⌘F', icon: PALETTE_ICONS.Search, onSelect: () => setChatSearchOpen(true) },
          { id: 'export', label: 'Export Conversation', hint: 'Download this chat as Markdown', group: 'Session', icon: PALETTE_ICONS.Download, onSelect: exportConversation },
          { id: 'shortcuts', label: 'Keyboard Shortcuts', hint: 'View all keyboard shortcuts', group: 'Session', shortcut: '?', icon: PALETTE_ICONS.Keyboard, onSelect: () => setShortcutsOpen(true) },
        ]}
      />

      {/* Keyboard Shortcuts Dialog */}
      <CodeShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

      {/* Skills, Connectors, Agents, Review, Rules & Publish Hub */}
      <CodeWorkspaceHub
        open={hubOpen}
        onOpenChange={setHubOpen}
        tab={hubTab}
        onTabChange={setHubTab}
        projectId={projectId}
        openFilePath={openFilePath}
        activePreviewUrl={activePreviewUrl}
        onAskAgent={(prompt) => setDraft(prompt)}
        projectGoal={projectGoal}
        onProjectGoalChange={setProjectGoal}
        projectNotes={projectNotes}
        onProjectNotesChange={setProjectNotes}
        ignoreRules={ignoreRules}
        onIgnoreRulesChange={setIgnoreRules}
      />

      {/* Mobile sheets for Projects and Right Inspector */}
      <BottomSheet open={mobileRightOpen && isMobile} onClose={() => setMobileRightOpen(false)} hideHeader height="85dvh" bodyClassName="flex flex-col" testId="code-inspector-sheet">
        {rightPanelBody}
      </BottomSheet>
    </div>
  )
}
