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
  ArrowRight,
  ArrowUp,
  Check,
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
import { ProgressDock } from '@/components/agent-lab/agent-lab-progress'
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

type RightTab = 'files' | 'changes' | 'preview' | 'tasks' | 'github'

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
        'inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 via-blue-500 to-indigo-500 text-white shadow-xs ring-1 ring-blue-600/20',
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
  { cmd: '/changes', hint: 'Review changes with diffs' },
  { cmd: '/preview', hint: 'Show the running app preview' },
  { cmd: '/tasks', hint: 'Show the plan and activity trail' },
  { cmd: '/terminal', hint: 'Show or hide the terminal' },
  { cmd: '/github', hint: 'GitHub connect, push, and pull request' },
  { cmd: '/plan', hint: 'Ask before edits: plan first' },
] as const

const ACTIVITY_ICON: Record<string, typeof Terminal> = {
  Run: Terminal,
  Edit: Pencil,
  Write: FilePlus2,
  Read: FileText,
  Look: Eye,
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
  const [mobileRightOpen, setMobileRightOpen] = useState(false)
  const [selectedDiff, setSelectedDiff] = useState<{ seq: number; index: number; path: string } | null>(null)
  const [diffBusy, setDiffBusy] = useState(false)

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
    const verbs: Record<string, string> = { bash: 'Run', edit: 'Edit', write: 'Write', read: 'Read', read_image: 'Look', skill: 'Skill' }
    const out: { id: string; verb: string; label: string }[] = []
    for (const item of items) {
      if (item.type !== 'action') continue
      const tool = typeof item.tool === 'string' ? item.tool : ''
      const step = item.step && typeof item.step === 'object' ? (item.step as { label?: string; quiet?: boolean }) : null
      if (step?.quiet) continue
      const label = (typeof item.title === 'string' && item.title !== tool ? item.title : '') || step?.label || (typeof item.text === 'string' ? item.text.split('\n')[0] : '') || tool
      out.push({ id: item.id, verb: verbs[tool] || tool || 'Step', label })
    }
    return out.slice(-60).reverse()
  }, [items])
  const planSteps = useMemo(() => deriveProgress(items as never, running).plan, [items, running])
  const changes = useChanges(projectId, running, Boolean(projectId))
  const live = useMemo(() => liveEdits(items), [items])
  const visibleItems = useMemo(() => visibleBuilderItems(items, { running, hidden: new Set<string>() }).items, [items, running])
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

  // Auto-scroll chat on new items
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [visibleItems.length, running])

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

  const runSlashCommand = (cmd: string) => {
    setDraft('')
    if (cmd === '/terminal') {
      setTerminalOpen((v) => !v)
      if (isMobile) setMobileRightOpen(true)
      else setRightOpen(true)
      return
    }
    if (cmd === '/plan') {
      setPlanFirst((v) => !v)
      return
    }
    const tab = cmd.slice(1) as RightTab
    openPanelTab(tab)
  }

  const openPanelTab = (tab: RightTab) => {
    setRightTab(tab)
    if (isMobile) setMobileRightOpen(true)
    else setRightOpen(true)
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
            {filteredProjects.map((p) => {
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

  const rightPanelBody = (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-card">
      <div className="min-h-0 flex-1 overflow-hidden">
        {!projectId ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <span className="mb-3 inline-flex size-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15">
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
              onAskAgent={(prompt) => {
                setDraft(prompt)
              }}
              bottomDock={<>
        <div
          className={cn(
            'flex shrink-0 flex-col border-t border-slate-200/80 dark:border-border',
            terminalOpen ? 'h-[38%] min-h-[150px]' : 'hidden',
          )}
          data-testid="code-terminal-dock"
          hidden={!terminalOpen}
        >
          <CodeTerminal
            projectId={projectId}
            activityKey={`${terminalCommands.length}:${terminalCommands.at(-1)?.id ?? ''}:${items.length}`}
            onClose={() => setTerminalOpen(false)}
          />
        </div>
      
              <div
                className="flex h-6 shrink-0 items-center gap-3 border-t border-[#e5edf5] bg-white px-3 text-[11px] text-slate-600 dark:border-border dark:bg-card dark:text-muted-foreground"
                data-testid="code-status-bar"
              >
                <span className="inline-flex items-center gap-1"><GitBranch className="size-3" /> {ghBranch || 'main'}</span>
                <span>{codeFiles?.length ?? 0} files</span>
                {pending.length > 0 ? (
                  <Button variant="link" size="xs" type="button" className="h-5 px-0 text-[11px]" onClick={() => openPanelTab('changes')}>
                    {pending.length} to review
                  </Button>
                ) : null}
                {activePreviewUrl ? (
                  <Button variant="link" size="xs" type="button" className="h-5 px-0 text-[11px]" onClick={() => openPanelTab('preview')}>
                    Preview running
                  </Button>
                ) : null}
                <span className="ml-auto inline-flex items-center gap-1">
                  {running ? <><HarborPulseDot /> Working</> : 'Ready'}
                </span>
              </div></>}
              mainOverride={
                rightTab === 'files'
                  ? undefined
                  :
          rightTab === 'changes' ? (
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
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-border dark:bg-muted/30">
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
                <div className="flex max-h-40 flex-col gap-1 overflow-y-auto border-b border-slate-200/80 p-2 dark:border-border">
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
                <div className="min-h-0 flex-1 overflow-auto p-2">
                  {selectedDiff ? (
                    <DiffView
                      readable
                      chat={projectId}
                      seq={selectedDiff.seq}
                      index={selectedDiff.index}
                      state={changes.state}
                      busy={diffBusy}
                      onHunk={(op, hunk) => void runChangeOp(op, selectedDiff.seq, selectedDiff.index, hunk)}
                    />
                  ) : null}
                </div>
              </>
            )}
          </div>
        ) : rightTab === 'preview' ? (
          <CodePreview
            previewKey={activePreviewKey}
            entry={activePreviewEntry}
            title={title}
            running={running}
            errors={runtimeErrors}
            buildErrors={previewState.errors}
          />
        ) : rightTab === 'tasks' ? (
          <ScrollArea className="h-full bg-[#fbfcfe] dark:bg-background" data-testid="code-tasks">
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 text-sm">
              <Card className="gap-0 rounded-lg border-[#e5edf5] py-0 shadow-[0_1px_2px_rgba(11,31,51,0.04)]">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#e5edf5] px-4 py-2.5">
                  <CardTitle className="flex items-center gap-2 text-[13px] font-semibold text-[#0b1f33] dark:text-foreground">
                    <ListChecks className="size-4 text-primary" /> Plan
                  </CardTitle>
                  {planSteps.length ? (
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium">
                      {planSteps.filter((st) => st.status === 'done').length} of {planSteps.length} done
                    </Badge>
                  ) : null}
                </CardHeader>
                <CardContent className="px-4 py-3">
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
                    <p className="text-[13px] leading-relaxed text-slate-500">No plan yet. Turn on <span className="font-medium text-slate-700">Ask before edits</span> in the chat and the agent writes a plan before changing files.</p>
                  )}
                </CardContent>
              </Card>

              <Card className="gap-0 rounded-lg border-[#e5edf5] py-0 shadow-[0_1px_2px_rgba(11,31,51,0.04)]">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[#e5edf5] px-4 py-2.5">
                  <CardTitle className="flex items-center gap-2 text-[13px] font-semibold text-[#0b1f33] dark:text-foreground">
                    <History className="size-4 text-primary" /> Activity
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
                          <li key={a.id} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] hover:bg-slate-50 dark:hover:bg-muted/40">
                            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-blue-50 text-primary dark:bg-blue-500/15">
                              <Icon className="size-3.5" />
                            </span>
                            <span className="w-12 shrink-0 text-xs font-medium text-slate-500">{a.verb}</span>
                            <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-foreground" title={a.label}>{a.label}</span>
                          </li>
                        )
                      })}
                    </ol>
                  ) : (
                    <p className="px-2 py-2 text-[13px] text-slate-500">The agent&apos;s commands and edits show up here as it works.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </ScrollArea>
        ) : (
          <div className="h-full overflow-y-auto p-3">
            <GitHubExportPanel
              chat={projectId}
              app={activeAppName}
              fileCount={codeFiles?.length ?? 0}
              projectTitle={title}
            />
          </div>
        )}
            />
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div data-code-screen className="relative flex h-full min-h-0 flex-col bg-[#f6f9fc] dark:bg-background">
      <style>{`
        [data-code-chat] [data-preview-id] { display: none; }
        /* Harbor finish: pale blue-grey panels, soft navy-tinted depth, accent used sparingly */
        [data-code-screen] header {
          background: rgba(255,255,255,0.92);
          border-bottom-color: #e5edf5;
          box-shadow: 0 1px 0 rgba(11,31,51,0.02), 0 6px 18px -12px rgba(11,31,51,0.18);
        }
        [data-code-screen] aside { background: #ffffff; }
        [data-code-screen] [data-builder="code-mode"] > div:first-child {
          background: #f6f9fc;
          border-right-color: #e5edf5;
        }
        [data-code-screen] [data-builder="code-mode"] > div:nth-child(2) {
          background: #ffffff;
          box-shadow: inset 1px 0 0 #eef3f8;
        }
        [data-code-screen] [data-code-editor],
        [data-code-screen] [data-code-viewer] { background: #ffffff; }
        [data-code-screen] [data-testid="code-terminal"] {
          background: #f8fafd;
          box-shadow: inset 0 1px 0 #ffffff, 0 -8px 20px -18px rgba(11,31,51,0.35);
        }
        [data-code-screen] [data-testid="code-terminal"] .xterm-viewport,
        [data-code-screen] [data-testid="code-terminal"] .xterm { background: #f8fafd !important; }
        [data-code-screen] [data-testid="code-status-bar"] {
          background: #f6f9fc;
          border-top-color: #e5edf5;
          color: #4a5d73;
        }
        [data-code-screen] [data-code-chat] {
          background: linear-gradient(180deg, #f8fafd 0%, #f6f9fc 100%);
          border-left-color: #e5edf5;
          box-shadow: -10px 0 24px -22px rgba(11,31,51,0.35);
        }
        [data-code-screen] [data-code-chat] .agent-bubble-agent {
          background: #ffffff;
          border-color: #e5edf5;
          box-shadow: 0 1px 2px rgba(11,31,51,0.04), 0 6px 16px -12px rgba(11,31,51,0.18);
        }
        [data-code-chat] [data-role="agent"] > :first-child:not(:only-child) { display: none; }
        [data-code-chat] .agent-bubble-user {
          background: #eef3fb;
          color: #0b1f33;
          border: 1px solid #e5edf5;
          box-shadow: none;
        }
        .dark [data-code-chat] .agent-bubble-user { background: rgba(22, 82, 240, 0.16); color: inherit; }
      `}</style>
      {/* Subtle Harbor Light top ambient radial mist */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.08),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.12),transparent_70%)]"
      />

      {/* Unified Harbor Light top bar */}
      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur-md md:px-4 dark:border-border dark:bg-background/90">
        <div className="flex min-w-0 items-center gap-2">
          {isMobile ? (
            <Button size="icon" variant="ghost" className="size-9 shrink-0 rounded-xl" aria-label="Open menu" onClick={() => sidebar.setOpenMobile(true)}>
              <Menu className="size-5" />
            </Button>
          ) : (
            <SidebarTrigger className="size-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-muted" />
          )}

          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white py-1 pr-3 pl-1 shadow-2xs dark:border-border dark:bg-card">
            <CodeBrandMark className="size-6 rounded-full" />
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
                  className="inline-flex h-8 max-w-[9.5rem] min-w-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50 sm:max-w-[14rem] dark:border-border dark:bg-card dark:text-foreground"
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

        <div className="flex shrink-0 items-center gap-1.5">
          <Tabs
            value={rightTab}
            onValueChange={(v) => openPanelTab(v as RightTab)}
            className="gap-0"
          >
            <TabsList aria-label="Code views" className="h-8">
              <TabsTrigger value="files" aria-label="Files" className="gap-1.5 px-2 text-xs">
                <FileCode2 className="size-3.5" />
                <span className="hidden md:inline">Files</span>
              </TabsTrigger>
              <TabsTrigger value="changes" aria-label="Changes" className="gap-1.5 px-2 text-xs">
                <FileDiff className="size-3.5" />
                <span className="hidden md:inline">Changes</span>
                {pending.length > 0 ? (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-semibold text-primary">
                    {pending.length}
                  </Badge>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="preview" aria-label="Preview" className="gap-1.5 px-2 text-xs">
                <Eye className="size-3.5" />
                <span className="hidden lg:inline">Preview</span>
              </TabsTrigger>
              <TabsTrigger value="tasks" aria-label="Tasks" className="gap-1.5 px-2 text-xs">
                <ListChecks className="size-3.5" />
                <span className="hidden lg:inline">Tasks</span>
              </TabsTrigger>
              <TabsTrigger value="github" aria-label="Github" className="gap-1.5 px-2 text-xs">
                <GitBranch className="size-3.5" />
                <span className="hidden xl:inline">GitHub</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Separator orientation="vertical" className="mx-0.5 hidden h-5 sm:block" />
          <Button
            size="sm"
            variant={terminalOpen && projectId ? 'secondary' : 'ghost'}
            data-testid="code-terminal-toggle"
            aria-pressed={terminalOpen}
            disabled={!projectId}
            onClick={() => {
              setTerminalOpen((v) => !v)
              if (isMobile) setMobileRightOpen(true)
              else setRightOpen(true)
            }}
          >
            <Terminal className="size-3.5" />
            <span className="hidden md:inline">Terminal</span>
          </Button>
        </div>
      </header>

      {/* Main 3-pane workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {/* Workbench: files, editor, diffs, preview, terminal. Larger than the chat. */}
        {!isMobile && rightOpen ? (
          <aside className="hidden min-w-0 flex-1 flex-col border-l border-slate-200/80 bg-white md:flex dark:border-border dark:bg-card">
            {rightPanelBody}
          </aside>
        ) : null}
        {/* Chat pane: smaller column on the right, like Cursor and Claude Code */}
        <section data-code-chat className="flex min-h-0 min-w-0 flex-1 flex-col border-l border-slate-200/80 md:w-[clamp(26rem,36vw,34rem)] md:flex-none md:shrink-0 dark:border-border">
          {error ? (
            <div className="shrink-0 px-4 pt-3">
              <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                <span>{error}</span>
                <Button variant="link" size="xs" type="button" className="font-semibold" onClick={() => setError(null)}>
                  Dismiss
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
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
                <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_6px_28px_rgba(15,23,42,0.06)] focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100 dark:border-border dark:bg-card dark:focus-within:ring-blue-500/20">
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
              <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5 sm:px-6">
                {loadingChat && visibleItems.length === 0 ? (
                  <div className="space-y-3 py-6">
                    <HarborShimmer className="h-14 w-3/4 rounded-2xl" />
                    <HarborShimmer className="ml-auto h-11 w-1/2 rounded-2xl" />
                    <HarborShimmer className="h-20 w-5/6 rounded-2xl" />
                  </div>
                ) : (
                  <CustomerThread items={visibleItems} live={running} endedBadly={!running && ['stopped', 'failed', 'error'].includes(status)} />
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

                <div ref={endRef} />
              </div>
            )}
          </div>

          {/* Active project composer + ChangedFilesBar */}
          {projectId ? (
            <div className="shrink-0 border-t border-slate-200/70 bg-white/80 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-4 dark:border-border dark:bg-background/90">
              <div className="mx-auto w-full max-w-3xl space-y-2">
                <ProgressDock items={visibleItems} live={running || sending} stats={false} />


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
                <div className="overflow-hidden rounded-2xl border border-[#e5edf5] bg-white shadow-[0_1px_2px_rgba(11,31,51,0.04),0_10px_28px_-16px_rgba(11,31,51,0.22)] focus-within:border-[#b9cdf7] focus-within:ring-4 focus-within:ring-[#1652f0]/10 dark:border-border dark:bg-card">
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
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void submitPrompt()
                      }
                    }}
                    rows={2}
                    placeholder={running ? 'Queue a follow-up edit…' : 'Ask for a change, bug fix, or new file…'}
                    className="min-h-[52px] max-h-36 w-full resize-none border-0 bg-transparent px-3.5 pt-2.5 pb-1.5 text-sm shadow-none placeholder:text-slate-400 focus-visible:ring-0"
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-2.5 py-1.5 dark:border-border dark:bg-muted/30">
                    <div className="flex items-center gap-1">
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
                        <span className="hidden sm:inline">Attach</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        aria-pressed={planFirst}
                        onClick={() => setPlanFirst((v) => !v)}
                        className={cn(
                          'h-8 gap-1 rounded-lg px-2 text-xs font-medium',
                          planFirst ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' : 'text-slate-600 hover:bg-slate-200/60',
                        )}
                      >
                        <ListChecks className="size-3.5" />
                        <span className="hidden sm:inline">Ask before edits</span>
                      </Button>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                          className="size-8 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-xs hover:from-blue-700 hover:to-blue-600 disabled:opacity-40"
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

      {/* Mobile sheets for Projects and Right Inspector */}
      <BottomSheet open={mobileRightOpen && isMobile} onClose={() => setMobileRightOpen(false)} hideHeader height="85dvh" bodyClassName="flex flex-col" testId="code-inspector-sheet">
        {rightPanelBody}
      </BottomSheet>
    </div>
  )
}
