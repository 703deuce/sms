'use client'

/**
 * Transovo Builder V1 (BLD-UX-001..016 + Wave 1 BLD-FEAT-001..009).
 * Harbor light craft · Unified two-bar chrome · Auto-collapsed 56px global rail ·
 * Draggable split-pane · Floating non-squeezing Design/Visual Inspector ·
 * Zero polling (SSE EventSource only) · Zero bare spinners · Zero window.confirm ·
 * 100% mobile responsive (390x844 & 375x812, >=44px touch targets, 0px overflow).
 */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Box,
  Check,
  Command,
  ExternalLink,
  ListChecks,
  ListPlus,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  MoreHorizontal,
  Palette,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Type,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import { CustomerThread, VoiceButton } from '@/components/agent-lab/agent-lab-chat'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { useSidebar } from '@/components/ui/sidebar'
import { useIsMobile } from '@/hooks/use-mobile'
import { ProgressDock } from '@/components/agent-lab/agent-lab-progress'
import { deriveProgress } from '@/lib/agent-lab/progress'
import { BuilderPreviewStatusContext, previewBase, type BuilderPreviewStatusMap } from '@/components/agent-lab/agent-lab-preview-card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  EMPTY_PREVIEW_STATE,
  applyBuilderEvent,
  applyVerify,
  headerStatus,
  mergeBuilderItems,
  mergePreviews,
  previewSaved,
  type BuilderPubPanelState,
  previewServingAddress,
  previewVersion,
  previewsIn,
  rejectedIds,
  versionsIn,
  verifyLine,
  visibleBuilderItems,
  type BuilderEvent,
  type BuilderItem,
  type Device,
  type PreviewState,
  type SeoReport,
  type VerifyState,
} from '@/lib/agent-lab/builder'
import {
  WORKSPACE_QUICK_CHIPS,
  normalizeBuildStage,
  parsePanelParam,
  type BuildStage,
  type RuntimeErrorItem,
  type WakeStage,
  type WorkspacePanel,
} from '@/lib/agent-lab/builder-ux'
import type { SecurityResult } from '@/lib/server/agent-lab-harness'
import { liveEdits, pendingFiles, type ChangesState } from '@/lib/agent-lab/builder-code'
import { cellText, changedValues, insertValues, rowKey, type CellText } from '@/lib/agent-lab/builder-data'
import { codeAction, useChanges } from './code-mode/api'
import { useRedo } from './code-mode/redo'
import { ChangedFilesBar } from './code-mode/changed-files-bar'
import { CodePanel, type CodeFile } from './code-mode/code-panel'
import { DesignPanel } from './code-mode/design-panel'
import {
  SelectedChips,
  SelectToggle,
  VisualEditBar,
  postToPreview,
  useVisualEdits,
  type PreviewStatus,
} from './code-mode/visual-edit'
import type { BuilderContext } from '@/lib/agent-lab/preview-bridge'
import { SecurityPanel } from './code-mode/security-panel'
import { SeoPane } from './seo-pane'
import { readApprovedPlan, type ApprovedPlan } from './plan-card'
import { FormsPane, formsTotal, type FormApp } from './forms-pane'
import { SelfCheckShots, SelfCheckToggle, useSelfCheckSetting } from './self-check'
import { QueuedStrip, settleQueued, type QueuedMessage } from './queued-strip'
import { BuilderHome } from './builder-home'
import { PublishSheet } from './publish-sheet'
import { HistoryPane } from './history-pane'
import { PreviewPane } from './preview-pane'
import { BuilderBrandMark, HarborConfirmModal, HarborPulseDot, HarborShimmer } from './harbor-ui'
import { StagePill } from './panels/stage-bar'
import { MobileMoreSheet, UnifiedNavPill, type PanelBadges } from './panels/more-menu'
import { BuilderCommandPalette } from './panels/command-palette'
import { VaultPanel } from './panels/vault-panel'
import { AppDbPanel } from './panels/appdb-panel'
import { AuthPanel } from './panels/auth-panel'
import { GitHubExportPanel } from './panels/github-export-panel'
import { DomainsHostingPanel } from './panels/domains-hosting-panel'
import { Input } from '@/components/ui/input'

const RUNNING = new Set(['running', 'queued', 'starting'])

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
  } catch {
    return undefined
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init })
  const text = await r.text()
  let d: unknown = null
  try {
    d = text ? JSON.parse(text) : null
  } catch {
    d = null
  }
  if (!r.ok) {
    const msg = (d && typeof d === 'object' && 'error' in d && typeof (d as { error: unknown }).error === 'string' && (d as { error: string }).error) || text || `Request failed (${r.status})`
    throw new Error(msg)
  }
  return d as T
}

/**
 * Customer-safe text for a failed composer send. Server replies already carry plain-English errors; browser runtime
 * failures (TypeError and friends, e.g. "x is not a function") and network failures become one plain sentence instead
 * of raw technical text above the composer.
 */
export function customerSafeSendError(e: unknown): string {
  const fallback = 'Could not send that message. Please try again.'
  if (!(e instanceof Error)) return fallback
  const technical = e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError || e instanceof SyntaxError || e.name === 'AbortError'
  const msg = e.message.trim()
  if (technical || !msg || msg === 'Failed to fetch' || msg === 'Load failed' || msg === 'NetworkError when attempting to fetch resource.') return fallback
  return msg
}

type PublishRecord = { version: number; at: number; slug: string }
const publishKey = (chat: string) => `builder-published-${chat}`
export function readPublishRecord(chat: string): PublishRecord | null {
  try {
    const raw = localStorage.getItem(publishKey(chat))
    if (!raw) return null
    const d = JSON.parse(raw) as Partial<PublishRecord>
    if (typeof d.version !== 'number' || typeof d.slug !== 'string' || !d.slug) return null
    return { version: d.version, at: typeof d.at === 'number' ? d.at : Date.now(), slug: d.slug }
  } catch {
    return null
  }
}
function writePublishRecord(chat: string, rec: PublishRecord) {
  try {
    localStorage.setItem(publishKey(chat), JSON.stringify(rec))
  } catch {
    // optional
  }
}
function clearPublishRecord(chat: string) {
  try {
    localStorage.removeItem(publishKey(chat))
  } catch {
    // optional
  }
}

function publishState(
  entry: {
    key?: string
    url?: string | null
    status?: string | null
    version?: number | null
    published?: { slug: string | null; version: number | null; at: string | null } | null
  } | null,
  local: PublishRecord | null,
  displayVersion: number,
): { state: BuilderPubPanelState; slug: string | null; version: number | null } {
  const pub = entry?.published
  const serving = previewServingAddress(entry)
  const slug = pub?.slug || local?.slug || serving?.slug || null
  const ver = pub?.version ?? local?.version ?? (typeof entry?.version === 'number' ? entry.version : null)
  if (!slug) return { state: 'unpublished', slug: null, version: null }
  if (ver !== null && displayVersion > ver) return { state: 'stale', slug, version: ver }
  return { state: 'serving', slug, version: ver }
}

const planFirstKey = (chat: string) => `builder-plan-first-${chat}`
export function readPlanFirst(chat: string): boolean {
  try {
    return localStorage.getItem(planFirstKey(chat)) === '1'
  } catch {
    return false
  }
}
export function writePlanFirst(chat: string, on: boolean) {
  try {
    if (on) localStorage.setItem(planFirstKey(chat), '1')
    else localStorage.removeItem(planFirstKey(chat))
  } catch {
    // optional
  }
}

export function BuilderPage() {
  const searchParams = useSearchParams()
  const project = searchParams.get('p')
  const { startProject } = useSender()

  if (!project) {
    return <BuilderHome onCreateProject={startProject} writePlanFirst={writePlanFirst} />
  }
  return <BuilderWorkspace key={project} id={project} />
}

/** Multipart body for starting a Builder project (LND-BLD-001). */
export function buildBuilderProjectForm({ text, files, plan, timezone }: { text: string; files: File[]; plan: boolean; timezone?: string }): FormData {
  const form = new FormData()
  form.set('message', text.trim())
  form.set('profile', 'builder')
  if (plan) form.set('plan', '1')
  if (timezone) form.set('timezone', timezone)
  for (const f of files) form.append('files', f)
  return form
}

function useSender() {
  const router = useRouter()
  const startProject = useCallback(
    async (text: string, files: File[] = [], plan = false) => {
      if (!text.trim() && !files.length) return
      // LND-BLD-001: POST /api/agent-lab/conversations starts the project from the customer's message and
      // answers 400 "Message is required" when the body has none. Send the prompt, attachments, profile,
      // plan-first choice and timezone together in this one request (the same multipart shape the route
      // reads), so the project is created and the build starts exactly once.
      const created = await api<{ id: string }>('/api/agent-lab/conversations', {
        method: 'POST',
        body: buildBuilderProjectForm({ text, files, plan, timezone: browserTimeZone() }),
      })
      writePlanFirst(created.id, plan)
      try {
        sessionStorage.setItem(`builder-first-${created.id}`, text)
      } catch {
        // optional
      }
      router.push(`/app/agent-lab/builder?p=${encodeURIComponent(created.id)}`)
    },
    [router],
  )
  return { startProject }
}

type QOption = { label: string; description?: string }
type QItem = { id: string; question: string; header?: string; options?: QOption[]; multiSelect?: boolean; detail?: string }
type QPending = { key: string; questions: QItem[]; createdAt: string }

function useBuilderChat(id: string) {
  const titleCacheKey = `builder-project-title-${id}`
  const [items, setItems] = useState<BuilderItem[]>([])
  const [status, setStatus] = useState('loading')
  const [title, setTitle] = useState(() => {
    try {
      return sessionStorage.getItem(titleCacheKey) || 'New project'
    } catch {
      return 'New project'
    }
  })
  const projectTitleRef = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastTs = useRef<string | null>(null)
  const [pv, setPv] = useState<PreviewState>(EMPTY_PREVIEW_STATE)
  const [builderEv, setBuilderEv] = useState<BuilderEvent | null>(null)
  const [wakeStage, setWakeStage] = useState<WakeStage>('waking_sandbox')
  const [queued, setQueued] = useState<QueuedMessage[]>([])
  const [questions, setQuestions] = useState<QPending[]>([])
  const [newBuild, setNewBuild] = useState(false)
  const [verify, setVerify] = useState<VerifyState | null>(null)
  const [sentBack, setSentBack] = useState<number[]>([])
  const statusRef = useRef(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(() => {
    try {
      const first = sessionStorage.getItem(`builder-first-${id}`)
      if (first) {
        setItems([{ id: 'local-first', ts: new Date().toISOString(), type: 'message', role: 'user', text: first, pending: true, accepted: true }])
        setStatus((s) => (s === 'loading' ? 'queued' : s))
      }
    } catch {
      // optional
    }
  }, [id])

  const load = useCallback(async () => {
    const d = await api<{ items: BuilderItem[]; status: string; title: string; lastTs: string | null; queued?: { id: string; text: string }[] }>(
      `/api/agent-lab/conversations/${encodeURIComponent(id)}`,
    )
    lastTs.current = d.lastTs
    if (d.queued) setQueued(d.queued.map((q) => ({ id: q.id, text: q.text, at: Date.now() })))
    setStatus(d.status)
    if (projectTitleRef.current) {
      setTitle(projectTitleRef.current)
      try {
        sessionStorage.setItem(titleCacheKey, projectTitleRef.current)
      } catch {
        // optional
      }
    } else if (d.title && d.title !== 'New conversation') {
      setTitle(d.title)
      try {
        sessionStorage.setItem(titleCacheKey, d.title)
      } catch {
        // optional
      }
    }
    setItems((prev) => mergeBuilderItems(prev, d.items))
    return d.status
  }, [id])

  const loadPreviews = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/previews?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = (await r.json()) as Omit<BuilderEvent, 'kind'>
      setPv((prev) => applyBuilderEvent(prev, { ...d, kind: 'previews' }))
    } catch {
      // reconnect catches up
    }
  }, [id])

  // Pure SSE EventSource live stream — zero polling!
  useEffect(() => {
    let stopped = false
    let es: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let backoff = 1_000
    let silent: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      clearTimeout(silent)
      silent = setTimeout(() => {
        if (es) reconnect()
      }, 45_000)
    }
    const open = () => {
      if (stopped) return
      const after = lastTs.current
      es = new EventSource(`/api/agent-lab/conversations/${encodeURIComponent(id)}/live${after ? `?after=${encodeURIComponent(after)}` : ''}`)
      arm()
      const alive = () => {
        arm()
        backoff = 1_000
      }
      es.addEventListener('open', () => {
        alive()
        setError(null)
      })
      es.addEventListener('ping', alive)
      es.addEventListener('status', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { status: string }
        if (RUNNING.has(d.status) && !RUNNING.has(statusRef.current)) setVerify(null)
        setStatus(d.status)
      })
      es.addEventListener('items', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { items: BuilderItem[]; lastTs: string | null }
        if (d.lastTs && (!lastTs.current || d.lastTs > lastTs.current)) lastTs.current = d.lastTs
        setItems((prev) => mergeBuilderItems(prev, d.items))
      })
      es.addEventListener('builder', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as BuilderEvent
        setPv((prev) => applyBuilderEvent(prev, d))
        setBuilderEv(d)
        if (d.kind === 'waking_sandbox' || d.kind === 'hydrating_preview' || d.kind === 'preview_ready' || d.kind === 'error_safe') {
          setWakeStage(d.kind as WakeStage)
        }
        if (d.kind === 'verify') {
          setVerify((prev) => applyVerify(prev, d))
          if (Array.isArray(d.rejected)) {
            setSentBack((prev) => [...new Set([...prev, ...(d.rejected as unknown[]).filter((n): n is number => Number.isInteger(n))])])
          }
        }
      })
      es.addEventListener('build', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { id?: string }
        const mine = process.env.NEXT_PUBLIC_BUILD_ID ?? ''
        setNewBuild(Boolean(d.id && mine && d.id !== mine))
      })
      es.addEventListener('questions', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { questions?: QPending[] }
        setQuestions(d.questions ?? [])
      })
      es.addEventListener('gone', () => {
        es?.close()
        es = null
        stopped = true
      })
      es.addEventListener('error', () => {
        reconnect()
      })
    }
    const reconnect = () => {
      if (stopped) return
      es?.close()
      es = null
      clearTimeout(timer)
      clearTimeout(silent)
      timer = setTimeout(() => {
        void loadPreviews()
        void load().catch(() => undefined).finally(open)
      }, backoff)
      backoff = Math.min(backoff * 2, 30_000)
    }
    void loadPreviews()
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e))).finally(open)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !es) reconnect()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      es?.close()
      clearTimeout(timer)
      clearTimeout(silent)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [id, load, loadPreviews])

  const send = useCallback(
    async (text: string, files: File[] = [], context: BuilderContext | null = null, plan = false) => {
      const message = text.trim()
      if (!message && !files.length) return
      const local: BuilderItem = { id: `local-${crypto.randomUUID()}`, ts: new Date().toISOString(), type: 'message', role: 'user', text: message, pending: true }
      setItems((prev) => [...prev, local])
      if (!RUNNING.has(statusRef.current)) setVerify(null)
      try {
        const form = new FormData()
        form.set('message', message)
        if (context) form.set('context', JSON.stringify(context))
        if (plan) form.set('plan', '1')
        for (const f of files) form.append('files', f)
        await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/messages`, {
          method: 'POST',
          body: form,
          headers: { 'x-request-id': local.id },
        })
        setItems((prev) => prev.map((i) => (i.id === local.id ? { ...i, accepted: true } : i)))
        setStatus((s) => (RUNNING.has(s) ? s : 'running'))
      } catch (e) {
        setItems((prev) => prev.filter((i) => i.id !== local.id))
        setError(e instanceof Error ? e.message : String(e))
        throw e
      }
    },
    [id],
  )

  useEffect(() => {
    setQueued((q) => (q.length ? settleQueued(q, items.filter((i) => i.type === 'message' && i.role === 'user' && !i.pending)) : q))
  }, [items])

  const sendLater = useCallback(
    async (text: string) => {
      const message = text.trim()
      if (!message) return
      const rid = `local-${crypto.randomUUID()}`
      const form = new FormData()
      form.set('message', message)
      form.set('later', '1')
      await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: form,
        headers: { 'x-request-id': rid },
      })
      setQueued((q) => [...q, { id: rid, text: message, at: Date.now() }])
    },
    [id],
  )

  const queueAct = useCallback(
    async (rid: string, action: 'edit' | 'remove' | 'steer', text?: string) => {
      await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/queue`, {
        method: 'POST',
        body: JSON.stringify({ requestId: rid, action, text }),
        headers: { 'content-type': 'application/json' },
      })
      setQueued((q) => (action === 'edit' && text ? q.map((x) => (x.id === rid ? { ...x, text: text.trim() } : x)) : q.filter((x) => x.id !== rid)))
      if (action === 'steer') {
        const sent = queued.find((x) => x.id === rid)
        if (sent) setItems((prev) => [...prev, { id: rid, ts: new Date().toISOString(), type: 'message', role: 'user', text: sent.text, pending: true, accepted: true } as BuilderItem])
      }
    },
    [id, queued],
  )

  return {
    items,
    status,
    title,
    setTitle,
    projectTitleRef,
    error,
    send,
    reload: load,
    loadPreviews,
    pv,
    questions,
    builderEv,
    wakeStage,
    queued,
    sendLater,
    queueAct,
    newBuild,
    verify,
    sentBack,
  }
}

function BuilderWorkspace({ id }: { id: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isMobile = useIsMobile()
  const { setOpen: setSidebarOpen } = useSidebar()

  // BLD-UX-002: Auto-collapse global sidebar to 56px icon-only rail when workspace opens on desktop
  useEffect(() => {
    if (!isMobile) setSidebarOpen(false)
  }, [isMobile, setSidebarOpen])

  const {
    items: allItems,
    status,
    title,
    setTitle,
    projectTitleRef,
    error,
    send,
    loadPreviews,
    pv,
    questions,
    builderEv,
    wakeStage,
    queued,
    sendLater,
    queueAct,
    newBuild,
    verify,
    sentBack,
  } = useBuilderChat(id)

  // Hydrate real project title from /api/agent-lab/builder/projects (persists on reload)
  useEffect(() => {
    let live = true
    fetch('/api/agent-lab/builder/projects', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { projects?: { id: string; title?: string }[] } | null) => {
        if (!live || !d?.projects) return
        const found = d.projects.find((p) => p.id === id)
        if (found?.title && found.title !== 'New conversation') {
          projectTitleRef.current = found.title
          setTitle(found.title)
        }
      })
      .catch(() => null)
    return () => {
      live = false
    }
  }, [id, projectTitleRef, setTitle])

  // Inline title rename
  const [renamingTitle, setRenamingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(title)
  const commitTitleRename = async () => {
    const next = titleDraft.trim()
    setRenamingTitle(false)
    if (!next || next === title) return
    projectTitleRef.current = next
    setTitle(next)
    await fetch('/api/agent-lab/builder/projects', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, title: next }),
    }).catch(() => null)
  }

  // BLD-FEAT-001: 3-Stage Build Workflow (persisted via BE route + localStorage fallback)
  const [stage, setStage] = useState<BuildStage>(1)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`builder-stage-${id}`)
      if (saved) setStage(normalizeBuildStage(saved))
    } catch {
      // optional
    }
  }, [id])
  const [stageSaving, setStageSaving] = useState(false)
  const [previewAsSignedIn, setPreviewAsSignedIn] = useState(true)

  useEffect(() => {
    let live = true
    fetch(`/api/agent-lab/builder/projects/${encodeURIComponent(id)}/stage`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { buildStage?: unknown; stage?: unknown } | null) => {
        if (!live || !d) return
        const s = normalizeBuildStage(d.buildStage ?? d.stage)
        setStage(s)
        try { localStorage.setItem(`builder-stage-${id}`, String(s)) } catch { /* optional */ }
      })
      .catch(() => null)
    return () => {
      live = false
    }
  }, [id])

  const advanceStage = useCallback(
    async (next: BuildStage) => {
      setStage(next)
      try { localStorage.setItem(`builder-stage-${id}`, String(next)) } catch { /* optional */ }
      setStageSaving(true)
      try {
        await fetch(`/api/agent-lab/builder/projects/${encodeURIComponent(id)}/stage`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ buildStage: next }),
        }).catch(() => null)
      } finally {
        setStageSaving(false)
      }
    },
    [id],
  )

  // BLD-FEAT-009: Unified panel navigation with ?panel=<slug> deep-link sync
  const [pane, setPaneState] = useState<WorkspacePanel>(() => parsePanelParam(searchParams.get('panel')))
  const setPane = useCallback((next: WorkspacePanel) => {
    setPaneState(next)
    try {
      const url = new URL(window.location.href)
      if (next === 'preview') url.searchParams.delete('panel')
      else url.searchParams.set('panel', next)
      window.history.replaceState(null, '', url.toString())
    } catch {
      // ignore
    }
  }, [])

  const running = RUNNING.has(status)
  const hidden = useMemo(() => rejectedIds(sentBack), [sentBack])
  const { items, held } = useMemo(
    () => visibleBuilderItems(allItems, { running: running && verify?.phase !== 'complete', hidden }),
    [allItems, running, verify, hidden],
  )
  const checkingLine = verifyLine(verify, running, held)
  const dock = useMemo(() => deriveProgress(items as never, running, {}), [items, running])

  const [paneData, setPaneData] = useState<{
    forms: FormApp[] | null
    security: SecurityResult[] | null
    dbTables: number | null
    seo: SeoReport | null
    vaultCount: number | null
  }>({ forms: null, security: null, dbTables: null, seo: null, vaultCount: null })

  const [localRec, setLocalRec] = useState<PublishRecord | null>(null)
  useEffect(() => setLocalRec(readPublishRecord(id)), [id])

  const lastAskAt = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].type === 'message' && items[i].role === 'user') return Date.parse(items[i].ts) || 0
    }
    return 0
  }, [items])

  const registered = useMemo(() => pv.previews.map((p) => p.key), [pv.previews])
  const fromChat = useMemo(() => previewsIn(items), [items])
  const previews = useMemo(() => mergePreviews(registered, fromChat), [registered, fromChat])
  const versions = useMemo(() => versionsIn(items), [items])
  const [picked, setPicked] = useState<string | null>(null)
  const current = picked && previews.includes(picked) ? picked : previews[previews.length - 1] ?? null
  const curEntry = (current && pv.previews.find((p) => p.key === current)) || null
  const currentApp = curEntry?.name || null
  const displayVersion = previewSaved(pv, current) ?? previewVersion(pv, current) ?? versions.length
  const pubState = publishState(curEntry, localRec, displayVersion)
  const base = current ? previewBase(current) : null
  // Preview kind/name/status for the pane and the chat preview cards, derived from the preview registry (loaded once via
  // GET /api/agent-lab/builder/previews and kept current by `builder` frames on the live SSE stream). This replaces the
  // separate preview readiness requests that used to land seconds after load.
  const paneStatus = useMemo<PreviewStatus | null>(() => {
    if (!current) return null
    if (curEntry?.status === 'missing' || curEntry?.status === 'expired') return null
    return {
      name: curEntry?.name || current,
      kind: curEntry?.kind || 'static',
      ...(typeof curEntry?.version === 'number' ? { version: curEntry.version } : {}),
    }
  }, [current, curEntry])
  const cardStatuses = useMemo<BuilderPreviewStatusMap>(() => {
    const map: BuilderPreviewStatusMap = {}
    for (const p of pv.previews) {
      map[p.key] = {
        ...(p.kind ? { kind: p.kind } : {}),
        ...(p.status ? { status: p.status } : {}),
      }
    }
    return map
  }, [pv.previews])

  const [mobileTab, setMobileTab] = useState<'chat' | 'preview'>('chat')
  const [moreOpen, setMoreOpen] = useState(false)
  const [mobileQuickEditOpen, setMobileQuickEditOpen] = useState(false)
  const [device, setDevice] = useState<Device>('desktop')
  const [previewRoute, setPreviewRoute] = useState('/')
  const [frameKey, setFrameKey] = useState(0)
  const [publishOpen, setPublishOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [designOpen, setDesignOpen] = useState(false)
  const [previewExpanded, setPreviewExpanded] = useState(false)
  const [previewingVersion, setPreviewingVersion] = useState<{ version: number; commit?: string; app?: string; summary: string } | null>(null)
  const [historyRev, setHistoryRev] = useState(0)

  // BLD-UX-003: Draggable split-pane width (300px..540px, double-click resets to 34% / 400px)
  const [chatWidth, setChatWidth] = useState<number>(400)
  const [draggingSplit, setDraggingSplit] = useState(false)
  const splitStart = useRef<{ x: number; w: number } | null>(null)

  useEffect(() => {
    if (!draggingSplit) return
    const onMove = (e: PointerEvent) => {
      if (!splitStart.current) return
      const next = Math.max(300, Math.min(540, splitStart.current.w + (e.clientX - splitStart.current.x)))
      setChatWidth(next)
    }
    const onUp = () => {
      setDraggingSplit(false)
      splitStart.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [draggingSplit])

  // BLD-UX-014: Cmd+K / Ctrl+K command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // BLD-FEAT-008: Runtime & build error auto-fix banner
  const [iframeErrors, setIframeErrors] = useState<RuntimeErrorItem[]>([])
  const [errorsDismissedAt, setErrorsDismissedAt] = useState(0)

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!base) return
      try {
        const expectedOrigin = new URL(base).origin
        if (ev.origin !== expectedOrigin && ev.origin !== window.location.origin) return
      } catch {
        return
      }
      const d = ev.data as { type?: string; message?: string; stack?: string; filename?: string; lineno?: number } | null
      if (!d || typeof d !== 'object') return
      if (d.type === 'builder-runtime-error' || d.type === 'preview-error') {
        const msg = String(d.message || 'A component failed to render').slice(0, 200)
        setIframeErrors((cur) => [
          {
            id: `rt-${Date.now()}`,
            source: 'runtime',
            summary: msg,
            detail: String(d.stack || d.message || ''),
            file: d.filename,
            line: d.lineno,
            route: previewRoute,
            at: Date.now(),
          },
          ...cur.slice(0, 4),
        ])
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [base, previewRoute])

  const allRuntimeErrors = useMemo<RuntimeErrorItem[]>(() => {
    const fromPv: RuntimeErrorItem[] = Object.entries(pv.errors ?? {}).map(([k, msg]) => ({
      id: `pv-${k}`,
      source: 'build',
      summary: String(msg).split('\n')[0].slice(0, 140) || 'Build error detected',
      detail: String(msg),
      file: k,
      at: Date.now(),
    }))
    return [...fromPv, ...iframeErrors].filter((e) => e.at > errorsDismissedAt)
  }, [pv.errors, iframeErrors, errorsDismissedAt])

  // Clear runtime errors when a clean turn completes
  const wasRunningRef = useRef(running)
  useEffect(() => {
    if (wasRunningRef.current && !running) {
      setFrameKey((k) => k + 1)
      setIframeErrors([])
    }
    wasRunningRef.current = running
  }, [running])

  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sendErr, setSendErr] = useState<string | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const [recording, setRecording] = useState(false)
  const stopRecordingRef = useRef<(() => void) | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [pStatus, setPStatus] = useState<PreviewStatus | null>(null)
  const [codeFiles, setCodeFiles] = useState<CodeFile[] | null>(null)
  const [selfCheck, setSelfCheck] = useSelfCheckSetting()
  const changes = useChanges(id, running, pane === 'code')
  const live = useMemo(() => liveEdits(items), [items])

  const [planNext, setPlanNextState] = useState(false)
  useEffect(() => setPlanNextState(readPlanFirst(id)), [id])
  const setPlanNext = useCallback(
    (v: boolean | ((o: boolean) => boolean)) => {
      setPlanNextState((o) => {
        const n = typeof v === 'function' ? v(o) : v
        writePlanFirst(id, n)
        return n
      })
    },
    [id],
  )

  const [approved, setApproved] = useState<ApprovedPlan | null>(null)
  useEffect(() => {
    setApproved(running ? readApprovedPlan(id) : null)
  }, [id, running])

  const [formsSignal, setFormsSignal] = useState(0)
  useEffect(() => {
    if (builderEv?.kind === 'forms') setFormsSignal((n) => n + 1)
  }, [builderEv])

  // Load pane badge counts once after each finished turn (zero polling!)
  useEffect(() => {
    if (running) return
    let liveReq = true
    const get = async (u: string) => {
      try {
        const r = await fetch(u, { cache: 'no-store' })
        return r.ok ? ((await r.json().catch(() => null)) as Record<string, unknown> | null) : null
      } catch {
        return null
      }
    }
    void (async () => {
      const [f, s, d] = await Promise.all([
        get(`/api/agent-lab/builder/forms?chat=${encodeURIComponent(id)}`),
        get(`/api/agent-lab/builder/security?chat=${encodeURIComponent(id)}`),
        get(`/api/agent-lab/builder/db?chat=${encodeURIComponent(id)}`),
      ])
      if (!liveReq) return
      setPaneData((p) => ({
        ...p,
        forms: Array.isArray(f?.apps) ? (f.apps as FormApp[]) : p.forms,
        security: Array.isArray(s?.apps) ? (s.apps as SecurityResult[]) : p.security,
        dbTables: Array.isArray(d?.dbs)
          ? (d.dbs as { tables?: unknown[] }[]).reduce((n, db) => n + (db.tables?.length ?? 0), 0)
          : p.dbTables,
      }))
    })()
    return () => {
      liveReq = false
    }
  }, [id, running])

  // Load code files when Code or GitHub panel opens
  const loadCodeFiles = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/files?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = (await r.json().catch(() => ({}))) as { files?: CodeFile[] }
      if (Array.isArray(d.files)) setCodeFiles(d.files)
    } catch {
      // ignore
    }
  }, [id])

  useEffect(() => {
    if (pane === 'code' || pane === 'github') void loadCodeFiles()
  }, [pane, loadCodeFiles])

  const onCodeChanged = useCallback(() => {
    setHistoryRev((n) => n + 1)
    void loadCodeFiles()
    void changes.refresh()
  }, [loadCodeFiles, changes])

  const visual = useVisualEdits({
    chat: id,
    base,
    status: pStatus,
    frameRef,
    onSaved: () => {
      onCodeChanged()
      setFrameKey((k) => k + 1)
    },
    onAskAgent: useCallback((t: string) => setDraft(t), []),
    running,
  })
  // Undo/redo for the visual-edit bar and the Design inspector, over the same edit history the save paths
  // produce (the changes/review state): Undo reverse-applies the newest unsettled change set through op 'undo'
  // with its {seq, index, hunk} refs, wrapped in useRedo.track so Redo re-applies exactly what was undone via
  // op 'redo' ({since: heads, keys}). (The old wiring posted {app} to both ops — a payload neither contract
  // accepts — and swallowed every error, so the buttons were inert and silent.)
  const veRedo = useRedo(id, () => {
    onCodeChanged()
    setFrameKey((k) => k + 1)
  })
  const visualSetError = visual.setError
  useEffect(() => {
    if (veRedo.err) visualSetError(veRedo.err)
  }, [veRedo.err, visualSetError])
  const undoLastChange = async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/changes?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      const st = (await r.json().catch(() => null)) as (ChangesState & { error?: string }) | null
      if (!r.ok || !st) throw new Error(st?.error || `Request failed (${r.status})`)
      const files = pendingFiles(st)
      if (!files.length) {
        visualSetError('Nothing to undo — the last change is already settled.')
        return
      }
      await veRedo.track(
        `Undid ${files.length} file${files.length === 1 ? '' : 's'}.`,
        files.flatMap((f) => f.refs.map((x) => ({ seq: x.seq, index: x.index, hunk: null }))),
        async () => {
          for (const f of files) for (const x of f.refs) await codeAction(id, 'undo', { seq: x.seq, index: x.index, hunk: null })
        },
        files.map((f) => (f.display.startsWith('out/') ? f.display : `out/${f.display}`)),
      )
      onCodeChanged()
      setFrameKey((k) => k + 1)
    } catch (e) {
      visualSetError(e instanceof Error ? e.message : String(e))
    }
  }
  // While Design & Edit is open the preview overlay is in select mode, so clicking any element in the preview selects it
  // for the Inspector and Layout & Nudge. Closing the panel (or turning on text editing) hands the mode back.
  const visualSelecting = visual.selecting
  const visualEditing = visual.editing
  const setVisualSelecting = visual.setSelecting
  const designSelectRef = useRef(false)
  const prevDesignOpenRef = useRef(false)
  const prevVisualEditingRef = useRef(visualEditing)
  const visualSelectingRef = useRef(visualSelecting)
  visualSelectingRef.current = visualSelecting
  useEffect(() => {
    const opened = designOpen && !prevDesignOpenRef.current
    const editingEnded = prevVisualEditingRef.current && !visualEditing
    prevDesignOpenRef.current = designOpen
    prevVisualEditingRef.current = visualEditing
    // Enter select mode only when Design & Edit opens (or text editing ends while it is open), so the
    // "Select an element in the preview" toggle can still turn select mode off while the panel stays open.
    if (designOpen && !visualEditing) {
      if ((opened || editingEnded) && !visualSelectingRef.current) {
        designSelectRef.current = true
        setVisualSelecting(true)
      }
    } else if (designSelectRef.current) {
      designSelectRef.current = false
      if (visualSelectingRef.current) setVisualSelecting(false)
    }
  }, [designOpen, visualEditing, setVisualSelecting])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [items.length])

  const waitingPlan = Boolean(running && items.some((i) => i.type === 'message' && i.role === 'agent' && String(i.text).includes('Approve plan')))
  const waitingQuestion = questions.length > 0
  const activelyBuilding = running && !waitingPlan && !waitingQuestion

  const ask = useCallback(
    async (text: string, extraFiles: File[] = []) => {
      setSendErr(null)
      try {
        // Select-and-ask context (picked preview elements + preview problems since the last message) rides with the message.
        const ctx = visual.contextFor({ pane, device, mobileTab })
        await send(text, extraFiles, ctx, planNext)
        visual.clearContext()
      } catch (e) {
        // Never surface a raw technical error to the customer.
        setSendErr(customerSafeSendError(e))
      }
    },
    [send, visual, planNext, pane, device, mobileTab],
  )

  const submit = async () => {
    const t = draft.trim()
    if (!t && !files.length) return
    const f = files
    setDraft('')
    setFiles([])
    setMobileQuickEditOpen(false)
    await ask(t, f)
  }

  const queueNext = async () => {
    const t = draft.trim()
    if (!t) return
    setDraft('')
    setMobileQuickEditOpen(false)
    await sendLater(t).catch((e) => setSendErr(customerSafeSendError(e)))
  }

  const stopRun = async () => {
    await fetch(`/api/agent-lab/conversations/${encodeURIComponent(id)}/stop`, { method: 'POST' }).catch(() => null)
  }

  const transcribeInto = async (file: File) => {
    setTranscribing(true)
    setSendErr(null)
    try {
      const res = await fetch('/api/agent-lab/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'audio/webm' },
        body: file,
      })
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not turn recording into text')
      const words = String(data.text ?? '').trim()
      if (words) setDraft((d) => (d.trim() ? `${d} ${words}` : words))
    } catch (e) {
      setSendErr(customerSafeSendError(e))
    } finally {
      setTranscribing(false)
    }
  }

  const secFindings = (paneData.security ?? []).reduce((n, r) => n + (r.findings?.length ?? 0), 0)
  const formCount = formsTotal(paneData.forms)
  const badges: PanelBadges = {
    database: paneData.dbTables ? { text: `${paneData.dbTables} tables`, tone: 'green' } : undefined,
    forms: formCount > 0 ? { text: String(formCount), tone: 'blue' } : undefined,
    vault: paneData.vaultCount ? { text: String(paneData.vaultCount), tone: 'neutral' } : undefined,
    security: secFindings > 0 ? { text: `${secFindings} alert`, tone: 'amber' } : undefined,
    domains: pubState.state === 'live' ? { text: 'Live', tone: 'green' } : undefined,
  }

  // Harbor-styled Workspace Chat Pane (BLD-UX-004)
  const chatPane = (
    <div
      data-builder="chat"
      className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-x-hidden bg-white [&_.bg-primary]:bg-[#EFF6FF] [&_.bg-primary]:text-slate-900 [&_.bg-primary]:ring-1 [&_.bg-primary]:ring-[#BFDBFE] [&_.text-primary-foreground]:text-slate-900"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3.5 py-4">
        {items.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs text-slate-600">
            <BuilderBrandMark />
            <div>
              <div className="font-semibold text-slate-900">Transovo Builder</div>
              <p className="mt-0.5 leading-relaxed">
                Ask for layout tweaks, colors, sections, or new pages in plain English — changes stream live to your preview.
              </p>
            </div>
          </div>
        ) : (
          <BuilderPreviewStatusContext.Provider value={cardStatuses}>
            <CustomerThread items={items as never} live={running} />
          </BuilderPreviewStatusContext.Provider>
        )}
        <QuestionCards id={id} open={questions} />
        <SelfCheckShots chat={id} running={running} since={lastAskAt} />
        <div ref={endRef} />
      </div>

      {/* Single-row horizontally scrollable Design-First quick-action chip rail (BLD-UX-004) */}
      {!running && (
        <div className="relative w-full min-w-0 max-w-full border-t border-slate-100 bg-slate-50/50 px-3 py-2">
          <div
            data-builder="next-steps"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {WORKSPACE_QUICK_CHIPS.map((chip) => (
              <Button variant="outline" size="sm"
                key={chip.id}
                type="button"
                onClick={() => void ask(chip.ask)}
                className={cn(
                  'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors max-md:min-h-11',
                  chip.is3d
                    ? 'border-blue-200 bg-blue-50/80 text-blue-800 hover:border-blue-300 hover:bg-blue-100/80'
                    : 'border-slate-200/90 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800',
                )}
              >
                {chip.is3d && <Box className="size-3 text-blue-600" />}
                <span>{chip.label}</span>
              </Button>
            ))}
          </div>
        </div>
      )}

      {activelyBuilding && approved ? <ApprovedPlanStrip plan={approved} /> : null}
      <ProgressDock items={items as never} live={activelyBuilding} line={waitingPlan ? null : checkingLine} />
      {pane === 'code' ? (
        <ChangedFilesBar chat={id} state={changes.state} running={running} refresh={changes.refresh} onChanged={onCodeChanged} />
      ) : null}
      <QueuedStrip queued={queued} running={running} act={queueAct} />

      {(error || sendErr) && <p className="px-3.5 pb-1 text-xs font-medium text-red-600">{sendErr || error}</p>}
      {newBuild && (
        <div className="mx-3 mb-2 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <span className="flex-1">A newer version of Builder is ready.</span>
          <Button size="sm" className="h-7 bg-blue-600 text-xs text-white" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      )}

      {/* Two-Row Floating Harbor Composer (BLD-UX-004: textarea >=92% width, auto-growing) */}
      <div className="border-t border-slate-200/80 bg-slate-50/40 p-2.5">
        <SelectedChips ve={visual} />
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100">
          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-3 pt-2 pb-1.5">
              {files.map((f, i) => (
                <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                  {f.name}
                  <Button variant="ghost" className="h-auto" type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}>
                    <X className="size-3" />
                  </Button>
                </span>
              ))}
            </div>
          )}

          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void (running ? queueNext() : submit())
              }
            }}
            rows={2}
            placeholder={running ? 'Queue a follow-up change…' : 'Ask for a change or describe a new section…'}
            className="min-h-[56px] max-h-32 w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1.5 text-sm text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0"
            data-builder-input="workspace"
          />

          <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 bg-slate-50/50 px-2 py-1.5">
            <div className="flex items-center gap-1">
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? [])
                  if (picked.length) setFiles((l) => [...l, ...picked])
                  e.target.value = ''
                }}
              />
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => fileInput.current?.click()}
                aria-label="Attach file"
                title="Attach reference image or file"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 max-md:min-h-11 max-md:min-w-11"
              >
                <Paperclip className="size-3.5" />
                <span className="hidden sm:inline">Attach</span>
              </Button>

              {base && (
                <SelectToggle ve={visual} disabled={running} />
              )}

              <Button variant="ghost" size="sm"
                type="button"
                aria-pressed={planNext}
                aria-label="Plan first"
                title="Review a plan before building the next change"
                onClick={() => setPlanNext((v) => !v)}
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors max-md:min-h-11',
                  planNext ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' : 'text-slate-600 hover:bg-slate-200/60',
                )}
              >
                <ListChecks className="size-3.5" />
                <span>Plan first</span>
              </Button>

              <VoiceButton
                recording={recording}
                transcribing={transcribing}
                onStart={() => setRecording(true)}
                onStop={() => setRecording(false)}
                onReady={(file) => void transcribeInto(file)}
                stopRef={stopRecordingRef}
              />
            </div>

            <div className="flex items-center gap-1">
              {running && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Stop build"
                  onClick={() => void stopRun()}
                  className="size-8 rounded-lg text-red-600 hover:bg-red-50 max-md:min-h-11 max-md:min-w-11"
                >
                  <Square className="size-3.5 fill-current" />
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={!draft.trim() && files.length === 0}
                onClick={() => void (running ? queueNext() : submit())}
                aria-label={running ? 'Queue change' : 'Send message'}
                className="h-8 gap-1 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 max-md:min-h-11"
              >
                {running ? <ListPlus className="size-3.5" /> : <Send className="size-3.5" />}
                <span>{running ? 'Queue' : 'Send'}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  // Right Workspace Panel Content
  const activePanelContent =
    pane === 'preview' ? (
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Desktop Bar 2 (40px — combined with Bar 1 48px = 88px <= 96px, BLD-UX-002) */}
        <div
          data-testid="builder-preview-toolbar"
          className="hidden h-10 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 md:flex"
        >
          <div className="flex items-center gap-1">
            {previewExpanded && (
              <Button variant="ghost" size="sm"
                type="button"
                data-testid="show-chat-pill"
                onClick={() => setPreviewExpanded(false)}
                className="mr-1.5 inline-flex h-7 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
              >
                <MessageSquare className="size-3.5" />
                Show chat
              </Button>
            )}
            {(
              [
                ['desktop', Monitor, 'Desktop (100%)'],
                ['tablet', Tablet, 'Tablet (768px)'],
                ['mobile', Smartphone, 'Mobile (390px)'],
              ] as const
            ).map(([d, Icon, label]) => (
              <Button variant="ghost" size="icon-xs"
                key={d}
                type="button"
                aria-label={label}
                title={label}
                data-device-btn={d}
                onClick={() => setDevice(d)}
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-lg transition-colors',
                  device === d ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                )}
              >
                <Icon className="size-3.5" />
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {base && (
              <>
                <Button variant="outline" size="sm"
                  type="button"
                  data-testid="toggle-edit-text"
                  aria-label="Edit text in the preview"
                  aria-pressed={visual.editing}
                  disabled={running || !visual.supported}
                  onClick={() => {
                    const next = !visual.editing
                    if (next) setDesignOpen(false)
                    visual.setEditing(next)
                  }}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                    visual.editing
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Type className="size-3.5" />
                  <span>Edit text</span>
                </Button>
                <Button variant="outline" size="sm"
                  type="button"
                  data-testid="toggle-design-inspector"
                  onClick={() => {
                    const next = !designOpen
                    if (next && visual.editing) visual.setEditing(false)
                    setDesignOpen(next)
                  }}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                    designOpen
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <Palette className="size-3.5" />
                  <span>Design & Edit</span>
                </Button>
              </>
            )}

            <Button variant="ghost" size="icon-xs"
              type="button"
              onClick={() => setFrameKey((k) => k + 1)}
              aria-label="Refresh preview"
              title="Refresh preview"
              className="inline-flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <RefreshCw className="size-3.5" />
            </Button>

            <Button variant="ghost" size="icon-xs"
              type="button"
              data-testid="toggle-expand-preview"
              onClick={() => setPreviewExpanded((v) => !v)}
              aria-label={previewExpanded ? 'Exit full preview' : 'Expand preview'}
              title={previewExpanded ? 'Show chat' : 'Expand preview'}
              className="inline-flex size-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              {previewExpanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </Button>
          </div>
        </div>

        {/* Mobile Docked 44px Slim Bar ABOVE iframe (BLD-UX-005 — ZERO overlap on site header! All targets >=44px!) */}
        <div
          data-testid="mobile-preview-docked-bar"
          className="flex h-11 shrink-0 items-center justify-between gap-1 border-b border-slate-200 bg-white px-2 md:hidden"
        >
          <span className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
            {base ? base.replace('https://', '').replace('http://', '') : 'Preview'}
          </span>
          <Button variant="ghost"
            type="button"
            onClick={() => setFrameKey((k) => k + 1)}
            aria-label="Refresh preview"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100"
          >
            <RefreshCw className="size-4" />
          </Button>
          {base && (
            <>
              <Button variant="ghost"
                type="button"
                data-testid="mobile-toggle-edit-text"
                aria-pressed={visual.editing}
                disabled={running || !visual.supported}
                onClick={() => {
                  const next = !visual.editing
                  if (next) setDesignOpen(false)
                  visual.setEditing(next)
                }}
                aria-label="Edit text in the preview"
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg active:bg-slate-100',
                  visual.editing ? 'bg-blue-50 text-blue-700' : 'text-slate-600',
                )}
              >
                <Type className="size-4" />
              </Button>
              <Button variant="ghost"
                type="button"
                onClick={() => {
                  if (visual.editing) visual.setEditing(false)
                  setDesignOpen(true)
                }}
                aria-label="Design and visual edit"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100"
              >
                <Palette className="size-4" />
              </Button>
            </>
          )}
          {base && (
            <a
              href={base}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open in a new tab"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100"
            >
              <ExternalLink className="size-4" />
            </a>
          )}
        </div>

        <VisualEditBar
          ve={visual}
          running={running}
          onDiscard={() => visual.setPending([])}
          onUndo={() => void undoLastChange()}
          onRedo={veRedo.offer ? () => void veRedo.redo() : undefined}
        />

        <div className="relative flex min-h-0 flex-1 flex-col">
          <PreviewPane
            base={base}
            route={previewRoute}
            device={isMobile ? 'desktop' : device}
            frameKey={frameKey}
            running={running}
            waitingPlan={waitingPlan}
            waitingQuestion={waitingQuestion}
            buildSteps={dock.steps}
            checkingLine={checkingLine}
            frameRef={frameRef}
            wakeStage={wakeStage}
            stage={stage}
            previewAsSignedIn={previewAsSignedIn}
            runtimeErrors={allRuntimeErrors}
            onFixErrors={(errs) => {
              const summary = errs.map((e) => `[${e.source}] ${e.summary}: ${e.detail.slice(0, 260)}`).join('\n')
              void ask(`Fix the detected preview error(s) cleanly and verify the page renders with zero runtime or build errors:\n${summary}`)
              setErrorsDismissedAt(Date.now())
            }}
            onDismissErrors={() => setErrorsDismissedAt(Date.now())}
            previewingVersion={previewingVersion}
            onReturnLatest={() => {
              setPreviewingVersion(null)
              setFrameKey((k) => k + 1)
            }}
            onRestorePreviewVersion={() => {
              if (previewingVersion?.commit && previewingVersion.app) {
                void codeAction(id, 'restore-commit', { app: previewingVersion.app, commit: previewingVersion.commit })
                  .then(() => {
                    setPreviewingVersion(null)
                    onCodeChanged()
                    setFrameKey((k) => k + 1)
                  })
                  .catch((e) => {
                    setError(e instanceof Error ? e.message : 'Could not restore this version.')
                  })
              }
            }}
            onReload={() => setFrameKey((k) => k + 1)}
            mobileFullscreen={isMobile}
            query={visual.frameQuery}
            onStatus={setPStatus}
            previewStatus={paneStatus}
          />

          {/* Transparent pointer-event overlay during split-pane drag so iframe never steals mousemove (BLD-UX-003) */}
          {draggingSplit && <div className="absolute inset-0 z-40 cursor-col-resize" />}

          {/* Floating Non-Squeezing Design & Visual Inspector Overlay on Desktop (BLD-UX-010) */}
          {!isMobile && designOpen && base && (
            <div
              data-testid="floating-design-inspector"
              className="absolute right-3 top-3 bottom-3 z-30 flex w-[288px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Palette className="size-3.5 text-blue-600" />
                  <span>Design & Inspector</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon-xs"
                    type="button"
                    onClick={() => void undoLastChange()}
                    aria-label="Undo style edit"
                    title="Undo"
                    className="inline-flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/60"
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                  <Button variant="ghost"
                    type="button"
                    onClick={() => setDesignOpen(false)}
                    className="rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 h-auto"
                  >
                    Done
                  </Button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <DesignPanel
                  chat={id}
                  app={currentApp ?? pStatus?.name ?? null}
                  running={running}
                  selected={visual.selected}
                  viewport={device}
                  onLive={(name, value) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'css-var', name, value }, visual.bridge)}
                  onDirectImageSwap={(selector, url, alt) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'swap-image', selector, url, alt }, visual.bridge)}
                  onVisualLayoutEdit={(patch) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'visual-layout-edit', patch }, visual.bridge)}
                  onAskAgent={(prompt) => void ask(prompt)}
                  onEditText={() => {
                    setDesignOpen(false)
                    visual.setEditing(true)
                  }}
                  onSaved={() => {
                    onCodeChanged()
                    setFrameKey((k) => k + 1)
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    ) : pane === 'code' ? (
      <CodePanel
        chat={id}
        files={codeFiles}
        running={running}
        live={live}
        changes={changes.state}
        refreshChanges={changes.refresh}
        onChanged={onCodeChanged}
        onAskAgent={(prompt) => void ask(prompt)}
      />
    ) : pane === 'database' ? (
      <AppDbPanel stage={stage} onAdvanceStage={(s) => void advanceStage(s)} onAskAgent={(p) => void ask(p)}>
        <DatabasePane id={id} running={running} onData={(n) => setPaneData((p) => ({ ...p, dbTables: n }))} />
      </AppDbPanel>
    ) : pane === 'auth' ? (
      <AuthPanel
        chat={id}
        stage={stage}
        previewAsSignedIn={previewAsSignedIn}
        onTogglePreviewAsSignedIn={(next) => {
          setPreviewAsSignedIn(next)
          setFrameKey((k) => k + 1)
        }}
        onAdvanceStage={(s) => void advanceStage(s)}
        onAskAgent={(p) => void ask(p)}
      />
    ) : pane === 'vault' ? (
      <VaultPanel
        chat={id}
        app={currentApp ?? pStatus?.name ?? current}
        running={running}
        onData={(count) => setPaneData((p) => ({ ...p, vaultCount: count }))}
      />
    ) : pane === 'domains' ? (
      <DomainsHostingPanel
        chat={id}
        app={currentApp ?? pStatus?.name ?? current}
        entry={curEntry}
        projectTitle={title}
        pubState={pubState}
        onOpenPublish={() => setPublishOpen(true)}
        onUnpublished={() => {
          clearPublishRecord(id)
          setLocalRec(null)
          void loadPreviews()
        }}
        onRolledBack={() => {
          void loadPreviews()
          setFrameKey((k) => k + 1)
        }}
      />
    ) : pane === 'github' ? (
      <GitHubExportPanel
        chat={id}
        app={currentApp ?? pStatus?.name ?? current}
        fileCount={codeFiles?.length ?? 0}
        projectTitle={title}
      />
    ) : pane === 'seo' ? (
      <SeoPane
        chat={id}
        app={currentApp ?? pStatus?.name ?? current}
        version={displayVersion}
        running={running}
        onFix={(text) => {
          setPane('preview')
          void ask(text)
        }}
        onReport={(r) => setPaneData((p) => ({ ...p, seo: r }))}
      />
    ) : pane === 'forms' ? (
      <FormsPane chat={id} signal={formsSignal} onData={(apps) => setPaneData((p) => ({ ...p, forms: apps }))} />
    ) : pane === 'history' ? (
      <HistoryPane
        id={id}
        versions={versions}
        publishedVersion={pubState.version}
        rev={historyRev}
        running={running}
        onPreviewVersion={(v) => {
          setPreviewingVersion(v)
          setPane('preview')
        }}
        onRestore={(msg) => {
          setPane('preview')
          void ask(msg)
        }}
        onRestored={() => {
          onCodeChanged()
          setFrameKey((k) => k + 1)
        }}
      />
    ) : (
      <div data-testid="panel-security" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
        <div className="mx-auto max-w-3xl">
          <SecurityPanel
            chat={id}
            running={running}
            signal={builderEv}
            onAsk={(text) => {
              setPane('preview')
              void ask(text)
            }}
          />
        </div>
      </div>
    )

  return (
    <div
      data-builder="workspace"
      data-project={id}
      className="flex h-dvh min-h-0 flex-1 flex-col overflow-hidden bg-white"
    >
      {/* Unified Bar 1 (48px Desktop / 48px Mobile — BLD-UX-002 + BLD-FEAT-009 + FE-18 >=44px mobile targets) */}
      <header
        data-testid="builder-workspace-header"
        className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-2.5 backdrop-blur md:px-3.5"
      >
        {/* Left: Back + Project Title + 3-Stage Pill */}
        <div className="flex min-w-0 items-center gap-1.5 md:gap-2">
          <Link
            href="/app/agent-lab/builder"
            aria-label="Back to Builder projects"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 max-md:min-h-11 max-md:min-w-11"
          >
            <ArrowLeft className="size-4" />
          </Link>

          {renamingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void commitTitleRename()
              }}
              className="min-w-0"
            >
              <Input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => void commitTitleRename()}
                autoFocus
                className="h-8 w-44 rounded-lg border border-blue-300 bg-white px-2 text-sm font-semibold text-slate-900 outline-none"
              />
            </form>
          ) : (
            <Button variant="ghost"
              type="button"
              onClick={() => {
                setTitleDraft(title)
                setRenamingTitle(true)
              }}
              title="Click to rename project"
              className="group flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 text-left hover:bg-slate-100 max-md:min-h-11 whitespace-normal"
            >
              <span data-testid="workspace-project-title" className="max-w-[140px] truncate text-sm font-semibold text-slate-900 sm:max-w-[200px]">
                {title}
              </span>
              <Pencil className="hidden size-3 shrink-0 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 md:inline" />
            </Button>
          )}

          <div className="hidden lg:block">
            <StagePill
              stage={stage}
              saving={stageSaving}
              previewAsSignedIn={previewAsSignedIn}
              onTogglePreviewAsSignedIn={(next) => {
                setPreviewAsSignedIn(next)
                setFrameKey((k) => k + 1)
              }}
              onAdvanceStage={(s) => void advanceStage(s)}
              onOpenPanel={(p) => setPane(p)}
            />
          </div>
        </div>

        {/* Center: Unified Preview | Code | More ▾ Pill (Desktop) */}
        <div className="hidden md:flex">
          <UnifiedNavPill
            active={pane}
            onSelect={setPane}
            badges={badges}
            hasAlert={secFindings > 0 || allRuntimeErrors.length > 0}
          />
        </div>

        {/* Right: Stage-3 indicator, Cmd+K, SelfCheck, More (Mobile), Publish */}
        <div className="relative flex shrink-0 items-center gap-1.5">
          {stage === 3 && (
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => {
                setPreviewAsSignedIn((v) => !v)
                setFrameKey((k) => k + 1)
              }}
              title="Switch preview identity (dev-only)"
              className="hidden h-7 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 xl:inline-flex"
            >
              <UserCheck className="size-3" />
              <span>{previewAsSignedIn ? 'Viewing as Signed-In' : 'Viewing as Visitor'}</span>
            </Button>
          )}

          <Button variant="ghost" size="sm"
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="Open command palette"
            title="Command palette (⌘K)"
            className="hidden h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:inline-flex"
          >
            <Command className="size-3" />
            <span>K</span>
          </Button>

          <SelfCheckToggle on={selfCheck} set={setSelfCheck} />

          <Button variant="ghost"
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Open workspace tools"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 md:hidden"
          >
            <MoreHorizontal className="size-5" />
          </Button>

          <Button
            type="button"
            size="sm"
            data-testid="builder-publish-btn"
            onClick={() => setPublishOpen((v) => !v)}
            className="h-8 gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white shadow-2xs hover:bg-blue-700 max-md:min-h-11"
          >
            <Rocket className="size-3.5" />
            <span>{pubState.state === 'live' ? 'Live' : 'Publish'}</span>
          </Button>

          {publishOpen && !isMobile && (
            <PublishSheet
              chat={id}
              app={currentApp ?? pStatus?.name ?? current}
              entry={curEntry}
              projectTitle={title}
              version={displayVersion}
              pubState={pubState}
              onClose={() => setPublishOpen(false)}
              onAsk={(t) => {
                setPublishOpen(false)
                void ask(t)
              }}
              onPublished={(rec) => {
                writePublishRecord(id, rec)
                setLocalRec(rec)
                void loadPreviews()
              }}
              onUnpublished={() => {
                clearPublishRecord(id)
                setLocalRec(null)
                void loadPreviews()
              }}
              goPane={(p) => {
                setPane(p)
                setPublishOpen(false)
              }}
            />
          )}
        </div>
      </header>

      {/* Main Split-Pane Workspace (Desktop) / Single-Pane Tabbed Workspace (Mobile) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {!isMobile && !previewExpanded && (
          <>
            <div style={{ width: chatWidth }} className="flex min-h-0 shrink-0 flex-col border-r border-slate-200/80">
              {chatPane}
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize chat and preview panes"
              title="Drag to resize · Double-click to reset"
              data-testid="split-pane-resizer"
              onPointerDown={(e) => {
                splitStart.current = { x: e.clientX, w: chatWidth }
                setDraggingSplit(true)
              }}
              onDoubleClick={() => setChatWidth(400)}
              className={cn(
                'group relative z-20 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-slate-100/80 transition-colors hover:bg-blue-200/80',
                draggingSplit && 'bg-blue-400/70',
              )}
            >
              <span className="h-8 w-0.5 rounded-full bg-slate-300 group-hover:bg-blue-600" />
            </div>
          </>
        )}

        {isMobile && mobileTab === 'chat' && <div className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-x-hidden">{chatPane}</div>}

        {(!isMobile || mobileTab === 'preview') && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{activePanelContent}</div>
        )}
      </div>

      {/* Mobile Collapsible Quick-Edit Pill (BLD-UX-005 — collapsed by default, >=600px unobstructed preview!) */}
      {isMobile && mobileTab === 'preview' && pane === 'preview' && (
        <div className="shrink-0 border-t border-slate-200/80 bg-white px-2.5 py-1.5">
          {!mobileQuickEditOpen ? (
            <Button variant="ghost" size="sm"
              type="button"
              data-testid="mobile-quick-edit-pill"
              onClick={() => setMobileQuickEditOpen(true)}
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 text-left text-xs text-slate-500 active:bg-slate-100 whitespace-normal"
            >
              <span className="truncate">{running ? 'Building… tap to queue a change' : 'Ask for a change…'}</span>
              <Sparkles className="size-3.5 shrink-0 text-blue-600" />
            </Button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void (running ? queueNext() : submit())
              }}
              className="flex items-center gap-1.5"
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                autoFocus
                placeholder={running ? 'Queue a change…' : 'Ask for a change…'}
                className="min-h-11 min-w-0 flex-1 rounded-full border border-blue-300 bg-white px-4 text-sm text-slate-900 outline-none"
              />
              <Button type="submit" size="icon" disabled={!draft.trim()} aria-label="Send change" className="min-h-11 min-w-11 shrink-0 rounded-full bg-blue-600 text-white">
                <Send className="size-4" />
              </Button>
              <Button variant="ghost"
                type="button"
                onClick={() => setMobileQuickEditOpen(false)}
                aria-label="Collapse quick edit"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-slate-100"
              >
                <X className="size-4" />
              </Button>
            </form>
          )}
        </div>
      )}

      {/* Mobile Bottom Chat | Preview Switch Bar (48px, >=44px targets) */}
      {isMobile && (
        <nav
          data-testid="mobile-bottom-nav"
          aria-label="Workspace view"
          className="grid h-12 shrink-0 grid-cols-2 border-t border-slate-200 bg-white"
        >
          {(
            [
              ['chat', 'Chat', MessageSquare],
              ['preview', pane === 'preview' ? 'Preview' : 'Workspace', Monitor],
            ] as const
          ).map(([t, label, Icon]) => (
            <Button variant="ghost" size="sm"
              key={t}
              type="button"
              data-mobile-tab={t}
              onClick={() => setMobileTab(t)}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1.5 text-xs font-semibold transition-colors',
                mobileTab === t ? 'text-blue-600' : 'text-slate-500',
              )}
            >
              <Icon className="size-4" />
              <span>{label}</span>
            </Button>
          ))}
        </nav>
      )}

      {/* Mobile Sheets: More Tools, Publish, Design Inspector */}
      <MobileMoreSheet
        open={moreOpen}
        active={pane}
        badges={badges}
        stageSlot={
          <StagePill
            stage={stage}
            saving={stageSaving}
            previewAsSignedIn={previewAsSignedIn}
            onTogglePreviewAsSignedIn={(next) => {
              setPreviewAsSignedIn(next)
              setFrameKey((k) => k + 1)
            }}
            onAdvanceStage={(s) => void advanceStage(s)}
            onOpenPanel={(p) => {
              setPane(p)
              setMobileTab('preview')
              setMoreOpen(false)
            }}
            compact
          />
        }
        onSelect={(p) => {
          setPane(p)
          setMobileTab('preview')
        }}
        onClose={() => setMoreOpen(false)}
      />

      {isMobile && publishOpen && (
        <BottomSheet open={publishOpen} onClose={() => setPublishOpen(false)} title="Publish">
          <PublishSheet
            inline
            chat={id}
            app={currentApp ?? pStatus?.name ?? current}
            entry={curEntry}
            projectTitle={title}
            version={displayVersion}
            pubState={pubState}
            onClose={() => setPublishOpen(false)}
            onAsk={(t) => {
              setPublishOpen(false)
              setMobileTab('chat')
              void ask(t)
            }}
            onPublished={(rec) => {
              writePublishRecord(id, rec)
              setLocalRec(rec)
              void loadPreviews()
            }}
            onUnpublished={() => {
              clearPublishRecord(id)
              setLocalRec(null)
              void loadPreviews()
            }}
            goPane={(p) => {
              setPane(p)
              setMobileTab('preview')
              setPublishOpen(false)
            }}
          />
        </BottomSheet>
      )}

      {isMobile && designOpen && base && (
        <BottomSheet open={designOpen} onClose={() => setDesignOpen(false)} title="Design & Visual Edit">
          <DesignPanel
                  chat={id}
                  app={currentApp ?? pStatus?.name ?? null}
                  running={running}
                  selected={visual.selected}
                  viewport={device}
                  onLive={(name, value) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'css-var', name, value }, visual.bridge)}
                  onDirectImageSwap={(selector, url, alt) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'swap-image', selector, url, alt }, visual.bridge)}
                  onVisualLayoutEdit={(patch) => postToPreview(frameRef.current, base ? new URL(base).origin : null, { type: 'visual-layout-edit', patch }, visual.bridge)}
                  onAskAgent={(prompt) => void ask(prompt)}
                  onEditText={() => {
                    setDesignOpen(false)
                    visual.setEditing(true)
                  }}
                  onSaved={() => {
                    onCodeChanged()
                    setFrameKey((k) => k + 1)
                  }}
                />
        </BottomSheet>
      )}

      <BuilderCommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onSelectPanel={(p) => {
          setPane(p)
          setMobileTab('preview')
        }}
        onSetDevice={setDevice}
        onToggleEditText={() => {
          setPane('preview')
          setMobileTab('preview')
          const next = !visual.editing
          if (next) setDesignOpen(false)
          visual.setEditing(next)
        }}
        onToggleVisualEdit={() => {
          setPane('preview')
          setMobileTab('preview')
          const next = !designOpen
          if (next && visual.editing) visual.setEditing(false)
          setDesignOpen(next)
        }}
        onToggleExpandPreview={() => setPreviewExpanded((v) => !v)}
        onOpenPublish={() => setPublishOpen(true)}
        onRefreshPreview={() => setFrameKey((k) => k + 1)}
        onNewProject={() => router.push('/app/agent-lab/builder')}
      />
    </div>
  )
}

function ApprovedPlanStrip({ plan }: { plan: ApprovedPlan }) {
  return (
    <div className="mx-3 mb-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-950">
      <div className="flex items-center gap-1.5 font-semibold">
        <HarborPulseDot />
        <span>Building your approved plan</span>
      </div>
      {plan.steps?.length ? (
        <p className="mt-0.5 truncate text-[11px] text-blue-800/80">{plan.steps.slice(0, 3).join(' · ')}</p>
      ) : null}
    </div>
  )
}

function QuestionCards({ id, open }: { id: string; open: QPending[] }) {
  if (!open.length) return null
  return (
    <div className="space-y-2.5">
      {open.map((p) => (
        <QuestionCard key={p.key} chat={id} pending={p} />
      ))}
    </div>
  )
}

function QuestionCard({ chat, pending }: { chat: string; pending: QPending }) {
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const submitAnswer = async () => {
    setBusy(true)
    try {
      await fetch('/api/agent-lab/builder/questions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, key: pending.key, answers }),
      })
      setDone(true)
    } finally {
      setBusy(false)
    }
  }

  if (done) return null
  return (
    <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5 shadow-2xs">
      {pending.questions.map((q) => (
        <div key={q.id} className="mb-3 last:mb-0">
          <div className="text-xs font-semibold text-slate-900">{q.question}</div>
          {q.options && q.options.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {q.options.map((opt) => {
                const picked = answers[q.id] === opt.label
                return (
                  <Button variant="outline" size="sm"
                    key={opt.label}
                    type="button"
                    onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt.label }))}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors max-md:min-h-11',
                      picked ? 'border-blue-500 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                    )}
                  >
                    {opt.label}
                  </Button>
                )
              })}
            </div>
          ) : (
            <Input
              type="text"
              value={answers[q.id] ?? ''}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
              placeholder="Type your answer…"
              className="mt-2 h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-blue-400 max-md:min-h-11"
            />
          )}
        </div>
      ))}
      <div className="mt-3 flex justify-end">
        <Button type="button" size="sm" disabled={busy} onClick={() => void submitAnswer()} className="gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11">
          {busy ? <HarborPulseDot /> : <Send className="size-3.5" />} Send answer
        </Button>
      </div>
    </div>
  )
}

type DbTable = { name: string; count: number; columns: string[]; rows: Array<Record<string, unknown>>; pk?: string[]; error?: string }
type Db = { name: string; app: string; tables: DbTable[] }

function DatabasePane({ id, running, onData }: { id: string; running: boolean; onData?: (tables: number) => void }) {
  const [dbs, setDbs] = useState<Db[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<{ pk: string; values: Record<string, string> } | null>(null)
  const [adding, setAdding] = useState<Record<string, string> | null>(null)
  const [deleteRowTarget, setDeleteRowTarget] = useState<{ table: DbTable; pk: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/db?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      if (!r.ok) {
        setDbs([])
        return
      }
      const d = (await r.json().catch(() => ({}))) as { dbs?: Db[] }
      const list = Array.isArray(d.dbs) ? d.dbs : []
      setDbs(list)
      onData?.(list.reduce((n, db) => n + db.tables.length, 0))
    } catch {
      setDbs([])
    }
  }, [id, onData])

  useEffect(() => {
    if (!running) void load()
  }, [load, running])

  const editRow = async (db: Db, table: DbTable, op: 'insert' | 'update' | 'delete', key?: string, values?: Record<string, unknown>) => {
    setSaving(true)
    try {
      await fetch('/api/agent-lab/builder/db', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat: id, app: db.app, db: db.name, table: table.name, op, key, values }),
      })
      setEditing(null)
      setAdding(null)
      setDeleteRowTarget(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  if (dbs === null) {
    return (
      <div className="space-y-2 p-4" data-builder="database">
        <HarborShimmer className="h-8 w-48" />
        <HarborShimmer className="h-28 w-full rounded-xl" />
      </div>
    )
  }

  const allTables = dbs.flatMap((db) => db.tables.map((t) => ({ db, table: t })))
  if (allTables.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-slate-500" data-builder="database">
        No built-in appdb tables created yet. Describe a table above or ask Builder in chat to persist your app’s data.
      </div>
    )
  }

  const active = allTables.find((x) => `${x.db.name}.${x.table.name}` === selected) ?? allTables[0]
  const { db, table } = active

  return (
    <div className="flex flex-col" data-builder="database">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
        <div className="flex flex-wrap gap-1.5">
          {allTables.map(({ db: d, table: t }) => {
            const k = `${d.name}.${t.name}`
            const isCur = k === `${db.name}.${table.name}`
            return (
              <Button variant="ghost" size="sm"
                key={k}
                type="button"
                onClick={() => setSelected(k)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors max-md:min-h-11',
                  isCur ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50',
                )}
              >
                {t.name} <span className="opacity-70">({t.count})</span>
              </Button>
            )
          })}
        </div>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setAdding(Object.fromEntries(table.columns.map((c) => [c, ''])))} className="gap-1 text-xs max-md:min-h-11">
          <Plus className="size-3.5" /> Add row
        </Button>
      </div>

      {adding && (
        <div className="border-b border-slate-100 bg-blue-50/40 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {table.columns.map((col) => (
              <Input key={col} type="text" value={adding[col] ?? ''} onChange={(e) => setAdding((a) => ({ ...(a ?? {}), [col]: e.target.value }))} placeholder={col} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-blue-400 max-md:min-h-11" />
            ))}
          </div>
          <div className="mt-2 flex justify-end gap-1.5">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(null)} className="max-md:min-h-11">Cancel</Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void editRow(db, table, 'insert', undefined, insertValues(table.columns, adding))} className="bg-blue-600 text-xs text-white max-md:min-h-11">Save row</Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-semibold text-slate-500">
            <tr>
              {table.columns.map((c) => <th key={c} className="px-3 py-2 font-mono">{c}</th>)}
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {table.rows.map((row, idx) => {
              const pk = rowKey(row, table.pk)
              const isEdit = editing && pk && editing.pk === pk
              return (
                <tr key={pk || idx} className="hover:bg-slate-50/60">
                  {table.columns.map((col) => {
                    const ct: CellText = cellText(row[col])
                    return (
                      <td key={col} className="max-w-[200px] truncate px-3 py-2 font-mono text-slate-700">
                        {isEdit ? (
                          <Input type="text" value={editing.values[col] ?? ''} onChange={(e) => setEditing((ed) => (ed ? { ...ed, values: { ...ed.values, [col]: e.target.value } } : null))} className="h-8 w-full rounded border border-blue-300 bg-white px-2 text-xs" />
                        ) : (
                          ct.text
                        )}
                      </td>
                    )
                  })}
                  <td className="px-3 py-2 text-right">
                    {isEdit ? (
                      <div className="inline-flex gap-1">
                        <Button type="button" size="sm" disabled={saving} onClick={() => void editRow(db, table, 'update', pk!, changedValues(row, table.columns, editing.values))} className="h-7 bg-blue-600 px-2 text-xs text-white max-md:min-h-11"><Check className="size-3" /></Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)} className="h-7 px-2 max-md:min-h-11"><X className="size-3" /></Button>
                      </div>
                    ) : (
                      <div className="inline-flex gap-1">
                        <Button type="button" variant="ghost" size="icon" aria-label="Edit row" disabled={!pk || saving} onClick={() => pk && setEditing({ pk, values: Object.fromEntries(table.columns.map((c) => [c, cellText(row[c]).text])) })} className="size-7 max-md:min-h-11 max-md:min-w-11"><Pencil className="size-3.5" /></Button>
                        <Button type="button" variant="ghost" size="icon" aria-label="Delete row" disabled={!pk || saving} onClick={() => pk && setDeleteRowTarget({ table, pk })} className="size-7 text-slate-400 hover:text-red-600 max-md:min-h-11 max-md:min-w-11"><Trash2 className="size-3.5" /></Button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <HarborConfirmModal
        open={Boolean(deleteRowTarget)}
        title="Delete row from built-in database?"
        description="This permanently removes the selected row from your project's appdb table."
        confirmLabel="Delete Row"
        destructive
        busy={saving}
        onConfirm={() => { if (deleteRowTarget) void editRow(db, deleteRowTarget.table, 'delete', deleteRowTarget.pk) }}
        onCancel={() => setDeleteRowTarget(null)}
      />
    </div>
  )
}
