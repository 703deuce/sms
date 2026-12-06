'use client'

/**
 * AgentLab Builder (Tony t2378u-t2380u, Dec 5 2026). A Lovable / Base44 / Replit-style builder on the SAME Agent Lab plumbing:
 * the chat is a normal harness chat started with the launcher profile "builder" (its AGENTS.md specializes the agent), the
 * messages go through the normal chat routes, and the right pane shows the newest live link (`preview` / `host-site`) from the
 * agent's replies. Home = prompt + starters + recent projects; project = chat left, preview/code/history right (phone: tabs).
 */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react'
import {
  ArrowLeft, Code2, Database, Download, ExternalLink, GitBranch, Globe, History, Inbox, ListChecks, ListPlus, KeyRound, Loader2, Monitor, MousePointerClick, Palette, Paperclip, Pencil,
  Plus, RefreshCw, RotateCcw, Rocket, Search, Send, Smartphone, Sparkles, Tablet, Trash2, X,
} from 'lucide-react'
import { CustomerThread } from '@/components/agent-lab/agent-lab-chat'
import { ProgressDock } from '@/components/agent-lab/agent-lab-progress'
import { previewBase } from '@/components/agent-lab/agent-lab-preview-card'
import { GradientIcon, HeroBand } from '@/components/agent-lab/ops/agent-hero'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  DEVICE_WIDTH, NEXT_STEPS, PUBLISH_ASKS, STARTERS, mergeBuilderItems, mergePreviews, previewsIn, EMPTY_PREVIEW_STATE, applyBuilderEvent, applyVerify, rejectedIds, visibleBuilderItems, verifyLine, type VerifyState, previewVersion, type BuilderEvent, type PreviewState,
  restoreMessage, versionsIn, headerStatus, type AppVersion, type BuilderItem, type Device,
} from '@/lib/agent-lab/builder'
import { liveEdits } from '@/lib/agent-lab/builder-code'
import { cellText, changedValues, insertValues, rowKey, type CellText } from '@/lib/agent-lab/builder-data'
import { codeAction, useChanges, useCodeModeSetting } from './code-mode/api'
import { ChangedFilesBar } from './code-mode/changed-files-bar'
import { CodePanel, RestoreFiles, type CodeFile } from './code-mode/code-panel'
import { RedoNote, useRedo } from './code-mode/redo'
import { DesignPanel } from './code-mode/design-panel'
import { postToPreview, SelectedChips, SelectToggle, useVisualEdits, VisualEditBar, type PreviewStatus } from './code-mode/visual-edit'
import type { BuilderContext } from '@/lib/agent-lab/preview-bridge'
import { StepsPanel } from './code-mode/steps-panel'
import { SecurityPanel } from './code-mode/security-panel'
import { ProjectMemory } from './code-mode/project-memory'
import { QuickEditButton, QuickEditResult, useQuickEdit } from './code-mode/quick-edit'
import { SecretsPane } from './secrets-pane'
import { SeoPane } from './seo-pane'
import { PlanCard, readApprovedPlan, type ApprovedPlan } from './plan-card'
import { FormsPane } from './forms-pane'
import { SelfCheckShots, SelfCheckToggle, useSelfCheckSetting } from './self-check'
import { QueuedStrip, settleQueued, type QueuedMessage } from './queued-strip'

type Project = { id: string; title: string; status: string; createdAt: string | null; updatedAt: string | null }
const RUNNING = new Set(['running', 'queued', 'starting'])

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

function when(ts: string | null | undefined): string {
  if (!ts) return ''
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function BuilderPage() {
  const search = useSearchParams()
  const project = search?.get('p') ?? null
  return project ? <BuilderWorkspace key={project} id={project} /> : <BuilderHome />
}

/* ---------------------------------------------------------------- home ---------------------------------------------------------------- */

function useSender() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const start = useCallback(async (message: string, files: File[] = [], plan = false) => {
    if (!message.trim() && !files.length) return
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.set('message', message.trim())
      form.set('profile', 'builder')
      if (plan) form.set('plan', '1')
      const tz = browserTimeZone()
      if (tz) form.set('timezone', tz)
      for (const f of files) form.append('files', f)
      const { id } = await api<{ id: string }>('/api/agent-lab/conversations', { method: 'POST', body: form })
      try {
        sessionStorage.setItem(`builder-first-${id}`, message.trim())
        if (plan) writePlanFirst(id, true)   // LC13: Plan first stays on for this project until the customer turns it off
      } catch {
        /* optional */
      }
      router.push(`/app/agent-lab/builder?p=${encodeURIComponent(id)}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }, [router])
  return { start, busy, error }
}

function BuilderHome() {
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<File[]>([])
  // Plan first: the agent writes a plan and waits for the customer's approval card before it builds (stock plan mode).
  const [planFirst, setPlanFirst] = useState(false)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const { start, busy, error } = useSender()
  useEffect(() => {
    let live = true
    api<{ projects: Project[] }>('/api/agent-lab/builder/projects')
      .then((d) => live && setProjects(d.projects))
      .catch(() => live && setProjects([]))
    return () => {
      live = false
    }
  }, [])
  const submit = () => void start(draft, files, planFirst)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-builder="home">
      <div className="relative isolate overflow-hidden">
        {/* REA study: the Harbor band cut across the top right (the page's one signature moment), fading into the page */}
        <HeroBand className="-z-10" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-background/60 to-background" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-grid-fade" />
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-10 pt-14 text-center md:pt-24">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card/80 py-1 pr-3 pl-1 text-xs font-medium text-primary shadow-xs backdrop-blur">
            <GradientIcon icon={Sparkles} size="sm" className="size-6 rounded-full" /> AgentLab Builder
          </span>
          <h1 className="text-4xl font-light tracking-[-0.03em] text-foreground md:text-[3.5rem] md:leading-[1.05]">What do you want to build?</h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground md:text-base">
            Websites, web apps and SaaS with logins and a database, phone apps, 3D sites and online stores. Describe it and watch it come to life.
          </p>
          <div className="mt-9 w-full rounded-xl border border-border bg-card p-3 text-left shadow-md transition-shadow duration-300 focus-within:shadow-glow">
            <Textarea
              ref={area}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submit()
                }
              }}
              placeholder="Describe your website or app…"
              className="min-h-[110px] resize-none border-0 bg-transparent p-1 text-base shadow-none focus-visible:ring-0"
              data-builder-input="home"
            />
            {files.length ? (
              <div className="flex flex-wrap gap-1.5 px-1 pb-2">
                {files.map((f, i) => (
                  <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                    {f.name}
                    <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}>
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => setFiles((l) => [...l, ...Array.from(e.target.files ?? [])].slice(0, 8))} />
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()} title="Attach a screenshot, logo or file">
                  <Paperclip className="size-4" /> Attach
                </Button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={planFirst}
                  onClick={() => setPlanFirst((v) => !v)}
                  title="See and approve a plan before anything is built"
                  className={cn('rounded-full border px-3 py-1 text-xs transition-colors duration-300 max-md:min-h-9', planFirst ? 'border-primary bg-accent text-accent-foreground' : 'border-border text-muted-foreground hover:bg-muted')}
                  data-builder-plan-first={planFirst ? 'on' : 'off'}
                >
                  Plan first
                </button>
              </div>
              <Button type="button" onClick={submit} disabled={busy || (!draft.trim() && !files.length)} data-builder-send="home">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Build it
              </Button>
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {STARTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                data-starter={s.id}
                onClick={() => {
                  setDraft(s.prompt)
                  requestAnimationFrame(() => {
                    area.current?.focus()
                    area.current?.setSelectionRange(s.prompt.length, s.prompt.length)
                  })
                }}
                className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-muted-foreground shadow-xs transition-[color,border-color,transform] duration-300 hover:-translate-y-px hover:border-primary/30 hover:text-foreground max-md:min-h-11"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl px-4 pb-16">
        <div className="mb-4 flex items-center justify-between border-t border-border pt-8">
          <h2 className="text-section-title font-semibold">Your projects</h2>
          {projects?.length ? <span className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground tabular-nums">{projects.length}</span> : null}
        </div>
        {projects === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</div>
        ) : projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects yet. Describe one above to start.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                href={`/app/agent-lab/builder?p=${encodeURIComponent(p.id)}`}
                className="group flex items-center gap-3.5 rounded-xl border border-border bg-card p-4 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-px hover:border-primary/25 hover:shadow-md"
                data-project={p.id}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition-colors duration-300 group-hover:bg-brand-gradient group-hover:text-white">
                  <Globe className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{p.title}</span>
                    {RUNNING.has(p.status) ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" /> : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{when(p.updatedAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------- workspace ------------------------------------------------------------- */

function useBuilderChat(id: string) {
  const [items, setItems] = useState<BuilderItem[]>([])
  // 'loading' until the server answers; 'queued' only for a project this page just started (its first message is waiting).
  const [status, setStatus] = useState('loading')
  const [title, setTitle] = useState('New project')
  const [error, setError] = useState<string | null>(null)
  const lastTs = useRef<string | null>(null)
  // Preview state and open question cards are PUSHED on the live stream (`builder` / `questions` frames); the preview state is
  // fetched once on load and on every reconnect to catch up. No intervals (Tony, Dec 5 2026: no polling).
  const [pv, setPv] = useState<PreviewState>(EMPTY_PREVIEW_STATE)
  const [builderEv, setBuilderEv] = useState<BuilderEvent | null>(null)
  const [queued, setQueued] = useState<QueuedMessage[]>([])
  const [questions, setQuestions] = useState<QPending[]>([])
  // LC9 (item 8): the server's build id arrives on every stream (re)connect; after a deploy it differs from this page's own.
  const [newBuild, setNewBuild] = useState(false)
  // LC11: the platform's completion state for the current run (pushed `verify` frames) and every reply it sent back.
  const [verify, setVerify] = useState<VerifyState | null>(null)
  const [sentBack, setSentBack] = useState<number[]>([])
  const statusRef = useRef(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  // The first message is shown at once (the chat is still starting on the server).
  useEffect(() => {
    try {
      const first = sessionStorage.getItem(`builder-first-${id}`)
      if (first) setItems([{ id: `local-first`, ts: new Date().toISOString(), type: 'message', role: 'user', text: first, pending: true, accepted: true }])
      if (first) setStatus((s) => (s === 'loading' ? 'queued' : s))
    } catch {
      /* optional */
    }
  }, [id])

  const load = useCallback(async () => {
    const d = await api<{ items: BuilderItem[]; status: string; title: string; lastTs: string | null; queued?: { id: string; text: string }[] }>(`/api/agent-lab/conversations/${encodeURIComponent(id)}`)
    lastTs.current = d.lastTs
    // catch-up on open / reconnect: the server's queue is the truth for messages still waiting (item 8)
    if (d.queued) setQueued(d.queued.map((q) => ({ id: q.id, text: q.text, at: Date.now() })))
    setStatus(d.status)
    if (d.title) setTitle(d.title)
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
      /* the stream's next reconnect catches up */
    }
  }, [id])

  // Live updates: the same stream route as the chat page, with reconnect + history catch-up on every reconnect.
  useEffect(() => {
    let stopped = false
    let es: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let backoff = 1_000
    let silent: ReturnType<typeof setTimeout> | undefined   // one pending timeout, re-armed by each frame: no repeating timer
    const arm = () => {
      clearTimeout(silent)
      silent = setTimeout(() => {
        if (es) reconnect()   // nothing, not even the server's keep-alive, for 45 s: the connection is dead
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
        // a new run starts with no completion state (a finished run's 'complete' must not release the next run's reply)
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
        setBuilderEv(d)   // other Builder panels (security, ...) react to their own kinds
        if (d.kind === 'verify') {
          setVerify((prev) => applyVerify(prev, d))
          if (Array.isArray(d.rejected)) setSentBack((prev) => [...new Set([...prev, ...(d.rejected as unknown[]).filter((n): n is number => Number.isInteger(n))])])
        }
      })
      es.addEventListener('build', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { id?: string }
        const mine = process.env.NEXT_PUBLIC_BUILD_ID ?? ''
        setNewBuild(!!d.id && !!mine && d.id !== mine)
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
      // Any stream error (ERR_HTTP2_PROTOCOL_ERROR from a proxy, a server restart, a dropped network): close it and reconnect
      // ourselves with catch-up (history after lastTs + the preview state), instead of the browser's silent auto-retry, which
      // reuses the first ?after= and never refetches the preview state (website test, M6c).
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
    void load()
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(open)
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

  const send = useCallback(async (text: string, files: File[] = [], context: BuilderContext | null = null, plan = false) => {
    const message = text.trim()
    if (!message && !files.length) return
    const local: BuilderItem = { id: `local-${crypto.randomUUID()}`, ts: new Date().toISOString(), type: 'message', role: 'user', text: message, pending: true }
    setItems((prev) => [...prev, local])
    if (!RUNNING.has(statusRef.current)) setVerify(null)   // LC11: a new run; the last run's completion does not carry over
    try {
      const form = new FormData()
      form.set('message', message)
      // Select-and-ask context (selected elements, view, preview problems): the server hands it to the agent as a hidden note.
      if (context) form.set('context', JSON.stringify(context))
      // Item 9: plan this change first (stock plan mode); the plan comes back as an editable card with Build.
      if (plan) form.set('plan', '1')
      for (const f of files) form.append('files', f)
      await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/messages`, { method: 'POST', body: form, headers: { 'x-request-id': local.id } })
      setItems((prev) => prev.map((i) => (i.id === local.id ? { ...i, accepted: true } : i)))
      setStatus((s) => (RUNNING.has(s) ? s : 'running'))
    } catch (e) {
      setItems((prev) => prev.filter((i) => i.id !== local.id))
      setError(e instanceof Error ? e.message : String(e))
      throw e
    }
  }, [id])

  // Item 8: "after this run" messages wait as stock next-turn queue items (editable / removable until the agent takes them).
  useEffect(() => {
    setQueued((q) => (q.length ? settleQueued(q, items.filter((i) => i.type === 'message' && i.role === 'user' && !i.pending)) : q))
  }, [items])
  const sendLater = useCallback(async (text: string) => {
    const message = text.trim()
    if (!message) return
    const rid = `local-${crypto.randomUUID()}`
    const form = new FormData()
    form.set('message', message)
    form.set('later', '1')
    await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/messages`, { method: 'POST', body: form, headers: { 'x-request-id': rid } })
    setQueued((q) => [...q, { id: rid, text: message, at: Date.now() }])
  }, [id])
  const queueAct = useCallback(async (rid: string, action: 'edit' | 'remove' | 'steer', text?: string) => {
    await api(`/api/agent-lab/conversations/${encodeURIComponent(id)}/queue`, { method: 'POST', body: JSON.stringify({ requestId: rid, action, text }), headers: { 'content-type': 'application/json' } })
    setQueued((q) => (action === 'edit' && text ? q.map((x) => (x.id === rid ? { ...x, text: text.trim() } : x)) : q.filter((x) => x.id !== rid)))
    if (action === 'steer') {
      const sent = queued.find((x) => x.id === rid)
      if (sent) setItems((prev) => [...prev, { id: rid, ts: new Date().toISOString(), type: 'message', role: 'user', text: sent.text, pending: true, accepted: true } as BuilderItem])
    }
  }, [id, queued])

  return { items, status, title, error, send, reload: load, pv, questions, builderEv, queued, sendLater, queueAct, newBuild, verify, sentBack }
}

type Pane = 'preview' | 'code' | 'database' | 'secrets' | 'seo' | 'history' | 'forms'

// LC13 (Tony's plumbing test): Plan first switched itself off after one message. It is a per-project setting now, kept until the
// customer turns it off (also set by Plan first on the new-project screen).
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
    /* optional */
  }
}

function BuilderWorkspace({ id }: { id: string }) {
  const { items: allItems, status, title, error, send, pv, questions, builderEv, queued, sendLater, queueAct, newBuild, verify, sentBack } = useBuilderChat(id)
  const running = RUNNING.has(status)
  // LC11: replies the finish check sent back are never shown, and the run's final answer waits until the platform completes the job
  const hidden = useMemo(() => rejectedIds(sentBack), [sentBack])
  const { items, held } = useMemo(() => visibleBuilderItems(allItems, { running: running && verify?.phase !== 'complete', hidden }), [allItems, running, verify, hidden])
  const checkingLine = verifyLine(verify, running, held)
  // Item 12: the self-check screenshots shown are the ones taken since the customer's latest message.
  const lastAskAt = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) if (items[i].type === 'message' && items[i].role === 'user') return Date.parse(items[i].ts) || 0
    return 0
  }, [items])
  // Previews come from the server's registry (fetched on load / reconnect, then pushed), so the pane fills in without any agent
  // message; links in replies are the fallback.
  const registered = useMemo(() => pv.previews.map((p) => p.key), [pv.previews])
  const fromChat = useMemo(() => previewsIn(items), [items])
  const previews = useMemo(() => mergePreviews(registered, fromChat), [registered, fromChat])
  const versions = useMemo(() => versionsIn(items), [items])
  const [picked, setPicked] = useState<string | null>(null)
  const current = picked && previews.includes(picked) ? picked : previews[previews.length - 1] ?? null
  // The app folder behind the shown preview (out/<name>): app actions (Secrets, Download code) name the folder, not the preview key.
  const currentApp = (current && pv.previews.find((p) => p.key === current)?.name) || null
  const [pane, setPane] = useState<Pane>('preview')
  const [mobileTab, setMobileTab] = useState<'chat' | 'preview'>('chat')
  const [device, setDevice] = useState<Device>('desktop')
  const [frameKey, setFrameKey] = useState(0)
  const [publishOpen, setPublishOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sendErr, setSendErr] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  // Advanced Code mode (off by default) + visual edits: Builder only (see ./code-mode).
  const [codeMode, setCodeMode] = useCodeModeSetting()
  const changes = useChanges(id, running, codeMode)
  const live = useMemo(() => liveEdits(items), [items])
  const [codeFiles, setCodeFiles] = useState<CodeFile[] | null>(null)
  const [designOpen, setDesignOpen] = useState(false)
  const [pStatus, setPStatus] = useState<PreviewStatus | null>(null)
  const frameRef = useRef<HTMLIFrameElement | null>(null)

  // A new live link (or a finished turn) reloads the preview so the customer sees the change.
  const prevCount = useRef(0)
  useEffect(() => {
    if (previews.length !== prevCount.current) {
      prevCount.current = previews.length
      setFrameKey((k) => k + 1)
    }
  }, [previews.length])
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) setFrameKey((k) => k + 1)
    wasRunning.current = running
  }, [running])
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [items.length])

  const [planNext, setPlanNextState] = useState(() => readPlanFirst(id))
  useEffect(() => setPlanNextState(readPlanFirst(id)), [id])
  const setPlanNext = useCallback((v: boolean | ((o: boolean) => boolean)) => {
    setPlanNextState((o) => {
      const n = typeof v === 'function' ? v(o) : v
      writePlanFirst(id, n)
      return n
    })
  }, [id])
  // LC13: the plan approved with Build is shown in the progress dock while it is built (cleared when the turn ends)
  const [approved, setApproved] = useState<ApprovedPlan | null>(() => readApprovedPlan(id))
  const planRan = useRef(running)
  useEffect(() => {
    if (planRan.current && !running) {   // the turn that built it ended
      setApproved(null)
      try { sessionStorage.removeItem(`builder-plan-approved-${id}`) } catch { /* optional */ }
    }
    planRan.current = running
  }, [running, id])
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<{ chat: string }>).detail?.chat === id) setApproved(readApprovedPlan(id)) }
    window.addEventListener('builder-plan-approved', on)
    return () => window.removeEventListener('builder-plan-approved', on)
  }, [id])
  const [formsSignal, setFormsSignal] = useState(0)
  useEffect(() => {
    if (builderEv?.kind === 'forms') setFormsSignal((n) => n + 1)
  }, [builderEv])
  const [selfCheck, setSelfCheck] = useSelfCheckSetting(id)
  const ask = async (text: string, attach: File[] = [], plan = false) => {
    setSendErr(null)
    try {
      // The customer's hand edits / undos reach the agent hidden (server-queued note, added by the harness to its next turn);
      // so does this message's context (what they selected in the preview, the view, the preview's errors).
      const ctx = ve.contextFor({ pane, device, mobileTab })
      await send(text, attach, selfCheck ? { ...(ctx ?? { view: pane, viewDescription: '', selected: [], logs: [] }), selfCheck: true } : ctx, plan)
      ve.clearContext()
      return true
    } catch (e) {
      setSendErr(e instanceof Error ? e.message : String(e))
      return false
    }
  }
  const submit = async () => {
    const text = draft
    const attach = files
    if (!text.trim() && !attach.length) return
    const plan = planNext && !running
    setDraft('')
    setFiles([])
    if (!(await ask(text, attach, plan))) {
      setDraft(text)
      setFiles(attach)
    }
  }

  // The preview reloads when its registered version moves (pushed: the agent's `preview`, a redeploy after a hand edit / undo).
  const shownVersion = useRef<{ key: string | null; v: number | null }>({ key: null, v: null })
  const curVersion = previewVersion(pv, current)
  useEffect(() => {
    const was = shownVersion.current
    shownVersion.current = { key: current, v: curVersion }
    if (was.key === current && curVersion !== null && was.v !== null && curVersion > was.v) setFrameKey((k) => k + 1)
  }, [current, curVersion])
  // LC12 (Tony's plumbing test): the Design panel and History read the files once and went stale after an Undo, Redo, restore or
  // hand edit made elsewhere on the page. Every change to the project's files bumps this revision; both re-read on it.
  const [codeRev, setCodeRev] = useState(0)
  const onCodeChanged = useCallback(() => {
    setCodeRev((r) => r + 1)
    void changes.refresh()
  }, [changes])
  useEffect(() => {
    if (!running) setCodeRev((r) => r + 1)   // a finished agent turn changed the files too
  }, [running])
  useEffect(() => {
    if (curVersion !== null) setCodeRev((r) => r + 1)   // a new preview version (the agent's preview or a redeploy)
  }, [curVersion])
  const ve = useVisualEdits({
    chat: id,
    base: current ? previewBase(current) : null,
    status: pStatus,
    frameRef,
    onSaved: onCodeChanged,
    onAskAgent: useCallback((t: string) => setDraft(t), []),
    running,
  })
  const qe = useQuickEdit({ chat: id, app: current, onApplied: onCodeChanged, toAgent: (t) => ask(t) })
  const later = async () => {
    const text = draft
    if (!text.trim()) return
    setDraft('')
    setSendErr(null)
    try {
      await sendLater(text)
    } catch (e) {
      setDraft(text)   // typing is never lost
      setSendErr(e instanceof Error ? e.message : String(e))
    }
  }
  const quick = async () => {
    const text = draft
    const el = ve.selected[0]
    if (!text.trim() || !el) return
    setDraft('')
    if (await qe.run(text.trim(), el)) ve.clearContext()
    else setDraft(text)   // typing is never lost
  }
  useEffect(() => {
    if (!codeMode || pane !== 'code') return
    let alive = true
    api<{ files: CodeFile[] }>(`/api/agent-lab/builder/files?chat=${encodeURIComponent(id)}`)
      .then((d) => alive && setCodeFiles(d.files))
      .catch(() => alive && setCodeFiles((f) => f ?? []))
    return () => {
      alive = false
    }
  }, [codeMode, pane, id, running, live.length])

  const chat = (
    <div className="flex min-h-0 flex-1 flex-col" data-builder="chat">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
        <CustomerThread items={items as never} live={running} />
        <QuestionCards id={id} open={questions} />
        <SelfCheckShots chat={id} running={running} since={lastAskAt} />
        {!running && versions.length ? (
          <div className="flex flex-wrap gap-1.5 pl-9" data-builder="next-steps">
            {NEXT_STEPS.map((s) => (
              <button key={s.id} type="button" className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted" onClick={() => void ask(s.ask)} data-next-step={s.id}>
                {s.label}
              </button>
            ))}
          </div>
        ) : null}
        <div ref={endRef} />
      </div>
      {running && approved ? <ApprovedPlanStrip plan={approved} /> : null}
      <ProgressDock items={items as never} live={running} line={checkingLine} />
      {codeMode ? <ChangedFilesBar chat={id} state={changes.state} running={running} refresh={changes.refresh} onChanged={onCodeChanged} /> : null}
      {error || sendErr ? <p className="px-3 pb-1 text-xs text-destructive">{sendErr || error}</p> : null}
      {newBuild ? (
        <div className="mx-3 mb-1 flex items-center gap-2 rounded-md bg-primary/10 px-2 py-1.5 text-xs" data-builder-new-build>
          <span className="flex-1">A newer version of the Builder is out. Reload to use it (your project and chat stay as they are).</span>
          <Button size="sm" className="h-6" onClick={() => window.location.reload()}>Reload</Button>
        </div>
      ) : null}
      <div className="border-t border-border p-2">
        {files.length ? (
          <div className="flex flex-wrap gap-1.5 pb-2">
            {files.map((f, i) => (
              <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                {f.name}
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}><X className="size-3" /></button>
              </span>
            ))}
          </div>
        ) : null}
        <QueuedStrip queued={queued} running={running} act={queueAct} />
        <QuickEditResult qe={qe} />
        <SelectedChips ve={ve} />
        <div className="flex items-end gap-1.5 rounded-xl border border-border bg-background p-1.5 focus-within:ring-2 focus-within:ring-primary/40">
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => setFiles((l) => [...l, ...Array.from(e.target.files ?? [])].slice(0, 8))} />
          <Button type="button" variant="ghost" size="icon" aria-label="Attach files" onClick={() => fileInput.current?.click()}>
            <Paperclip className="size-4" />
          </Button>
          <SelectToggle ve={ve} disabled={!current} />
          <SelfCheckToggle on={selfCheck} set={setSelfCheck} />
          {!running ? (
            <Button type="button" variant="ghost" size="icon" role="switch" aria-checked={planNext} aria-label="Plan first" title="Plan this change first: you get an editable plan and a Build button" onClick={() => setPlanNext((v) => !v)} className={cn(planNext && 'bg-primary/10 text-primary')} data-builder-plan-next={planNext ? 'on' : 'off'}>
              <ListChecks className="size-4" />
            </Button>
          ) : null}
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit()
              }
            }}
            placeholder={ve.selected.length ? 'Ask about the selected element…' : running ? 'Add a change or say stop…' : 'Ask for a change…'}
            className="max-h-40 min-h-[40px] flex-1 resize-none border-0 bg-transparent px-1 py-2 text-sm shadow-none focus-visible:ring-0"
            data-builder-input="chat"
          />
          {running ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Send after this run" title="Send after this run (you can still edit or remove it until then)" disabled={!draft.trim()} onClick={() => void later()} data-builder-send="later">
              <ListPlus className="size-4" />
            </Button>
          ) : null}
          {ve.selected.length === 1 && !running ? <QuickEditButton qe={qe} disabled={!draft.trim() || !current} onClick={() => void quick()} /> : null}
          <Button type="button" size="icon" aria-label="Send" onClick={() => void submit()} disabled={!draft.trim() && !files.length} data-builder-send="chat">
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  )

  const base = current ? previewBase(current) : null
  const right = (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-raised" data-builder="right">
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-card px-2 py-1.5">
        <PaneTab active={pane === 'preview'} onClick={() => setPane('preview')} icon={Globe} label="Preview" />
        {codeMode ? <PaneTab active={pane === 'code'} onClick={() => setPane('code')} icon={Code2} label="Code" /> : null}
        <PaneTab active={pane === 'database'} onClick={() => setPane('database')} icon={Database} label="Database" />
        <PaneTab active={pane === 'secrets'} onClick={() => setPane('secrets')} icon={KeyRound} label="Secrets" />
        <PaneTab active={pane === 'seo'} onClick={() => setPane('seo')} icon={Search} label="SEO" />
        <PaneTab active={pane === 'history'} onClick={() => setPane('history')} icon={History} label="History" />
        <PaneTab active={pane === 'forms'} onClick={() => setPane('forms')} icon={Inbox} label="Forms" />
        {pane === 'preview' ? (
          <div className="ml-auto flex items-center gap-0.5">
            {previews.length > 1 ? (
              <select className="mr-1 h-8 max-w-40 rounded-md border border-border bg-background px-1 text-xs" value={current ?? ''} onChange={(e) => setPicked(e.target.value)} aria-label="Which preview">
                {previews.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : null}
            <Button type="button" variant={ve.editing ? 'secondary' : 'ghost'} size="icon" aria-label="Edit text in the preview" title="Edit text in the preview" onClick={() => ve.setEditing(!ve.editing)} disabled={!base} data-builder="visual-edit">
              <MousePointerClick className="size-4" />
            </Button>
            <Button type="button" variant={designOpen ? 'secondary' : 'ghost'} size="icon" aria-label="Design" title="Design: colors and fonts" onClick={() => setDesignOpen((o) => !o)} disabled={!base} data-builder="design-toggle">
              <Palette className="size-4" />
            </Button>
            <DeviceBtn d="desktop" cur={device} set={setDevice} icon={Monitor} label="Desktop" />
            <DeviceBtn d="tablet" cur={device} set={setDevice} icon={Tablet} label="Tablet" />
            <DeviceBtn d="phone" cur={device} set={setDevice} icon={Smartphone} label="Phone (390 px)" />
            <Button type="button" variant="ghost" size="icon" aria-label="Reload preview" onClick={() => setFrameKey((k) => k + 1)} disabled={!base}>
              <RefreshCw className="size-4" />
            </Button>
            {base ? (
              <a href={`${base}/`} target="_blank" rel="noopener" aria-label="Open in a new tab" className="inline-flex size-9 items-center justify-center rounded-md hover:bg-muted">
                <ExternalLink className="size-4" />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {pane === 'preview' ? (
          <div className="flex h-full min-h-0 flex-col">
            <VisualEditBar ve={ve} running={running} onDiscard={() => setFrameKey((k) => k + 1)} />
            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1">
                <PreviewPane base={base} device={device} frameKey={frameKey} running={running} building={pv.pending} failedApps={pv.failed} redeploy={pv.redeploy} frameRef={frameRef} query={ve.frameQuery} onStatus={setPStatus} />
              </div>
              {designOpen ? (
                <div className="w-80 shrink-0 overflow-y-auto border-l border-border bg-background max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[60%] max-md:w-full max-md:border-t">
                  <DesignPanel chat={id} app={pStatus?.name ?? null} rev={codeRev} running={running} onLive={(name, value) => postToPreview(frameRef.current, base, { type: 'set-var', name, value }, ve.bridge)} onSaved={onCodeChanged} />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        {pane === 'code' && codeMode ? (
          <CodePanel chat={id} files={codeFiles} running={running} live={live} changes={changes.state} refreshChanges={changes.refresh} onChanged={onCodeChanged} />
        ) : null}
        {pane === 'database' ? <DatabasePane id={id} running={running} /> : null}
        {pane === 'seo' ? <SeoPane chat={id} app={currentApp ?? pStatus?.name ?? current} version={previewVersion(pv, current)} running={running} onFix={(t) => void ask(t)} /> : null}
        {pane === 'forms' ? <FormsPane chat={id} signal={formsSignal} /> : null}
        {pane === 'secrets' ? <SecretsPane chat={id} app={currentApp ?? pStatus?.name ?? current} running={running} /> : null}
        {pane === 'history' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ProjectMemory chat={id} running={running} />
            <SecurityPanel chat={id} running={running} signal={builderEv?.kind === 'security' ? builderEv : null} onAsk={(t) => void ask(t)} />
            <StepsPanel chat={id} running={running} onRestored={onCodeChanged} />
            <HistoryPane id={id} versions={versions} rev={codeRev} running={running} onRestore={(t) => void ask(t)} onRestored={onCodeChanged} />
          </div>
        ) : null}
      </div>
    </div>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-builder="workspace" data-project={id}>
      <header className="relative flex items-center gap-2.5 border-b border-border bg-card px-3 py-2">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-px bg-brand-gradient opacity-60" />
        <Link href="/app/agent-lab/builder" aria-label="All projects" className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-300 hover:bg-muted hover:text-foreground">
          <ArrowLeft className="size-4" />
        </Link>
        <GradientIcon icon={Globe} size="sm" className="max-sm:hidden" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold tracking-[-0.01em]" data-builder="title">{title}</div>
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
            {running && !questions.length ? <Loader2 className="size-3 animate-spin" /> : null}
            <span data-builder="status">{headerStatus(running, questions.some((q) => q.questions.some((x) => x.intent?.kind === 'plan-review')), questions.length > 0, versions.length)}</span>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant={codeMode ? 'secondary' : 'ghost'}
          onClick={() => {
            setCodeMode(!codeMode)
            if (codeMode && pane === 'code') setPane('preview')
          }}
          aria-pressed={codeMode}
          title="Advanced: file tree, live edits, keep/undo and per-turn restore"
          data-builder="code-mode-toggle"
        >
          <Code2 className="size-4" /> <span className="max-sm:hidden">Code mode</span>
        </Button>
        <div className="relative">
          <Button type="button" size="sm" onClick={() => setPublishOpen((o) => !o)} data-builder="publish">
            <Rocket className="size-4" /> Publish
          </Button>
          {publishOpen ? (
            <PublishMenu
              live={base}
              chat={id}
              app={currentApp ?? pStatus?.name ?? current}
              onClose={() => setPublishOpen(false)}
              onAsk={(t) => {
                setPublishOpen(false)
                void ask(t)
              }}
            />
          ) : null}
        </div>
      </header>
      {/* Phone: Chat / Preview tabs. Desktop: chat left, preview right. */}
      <div className="flex border-b border-border md:hidden">
        {(['chat', 'preview'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setMobileTab(t)} className={cn('min-h-11 flex-1 border-b-2 py-2 text-sm transition-colors duration-300', mobileTab === t ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground')} data-mobile-tab={t}>
            {t === 'chat' ? 'Chat' : 'Preview'}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={cn('min-h-0 flex-col border-r border-border md:flex md:w-[36%] md:min-w-[320px] md:max-w-[520px]', mobileTab === 'chat' ? 'flex w-full' : 'hidden')}>{chat}</div>
        <div className={cn('min-h-0 flex-1 flex-col md:flex', mobileTab === 'preview' ? 'flex' : 'hidden')}>{right}</div>
      </div>
    </div>
  )
}

/** LC13: the plan the customer approved, shown above the progress dock while it is built (expand for the full text). */
function ApprovedPlanStrip({ plan }: { plan: ApprovedPlan }) {
  const [open, setOpen] = useState(false)
  const title = plan.plan.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? 'Plan'
  return (
    <div className="shrink-0 border-t border-border bg-primary/5 px-3 py-1.5 text-xs" data-builder="approved-plan" data-plan-revision={plan.revision}>
      <button type="button" className="flex w-full items-center gap-1.5 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ListChecks className="size-3.5 text-primary" />
        <span className="font-medium">Building the approved plan</span>
        <span className="rounded bg-primary/10 px-1 text-[11px]">Revision {plan.revision}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{title}</span>
      </button>
      {open ? <pre className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans text-[11px] text-muted-foreground">{plan.plan}</pre> : null}
    </div>
  )
}

function PaneTab({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: typeof Globe; label: string }) {
  return (
    <button type="button" onClick={onClick} className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors duration-300', active ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')} data-pane={label.toLowerCase()}>
      <Icon className="size-3.5" /> <span className="max-sm:hidden">{label}</span>
    </button>
  )
}

function DeviceBtn({ d, cur, set, icon: Icon, label }: { d: Device; cur: Device; set: (d: Device) => void; icon: typeof Monitor; label: string }) {
  return (
    <Button type="button" variant={cur === d ? 'secondary' : 'ghost'} size="icon" aria-label={label} title={label} onClick={() => set(d)} data-device={d}>
      <Icon className="size-4" />
    </Button>
  )
}

function PreviewPane({ base, device, frameKey, running, building = [], failedApps = [], redeploy = null, frameRef, query = '', onStatus }: { base: string | null; device: Device; frameKey: number; running: boolean; building?: string[]; failedApps?: string[]; redeploy?: PreviewState['redeploy']; frameRef?: Ref<HTMLIFrameElement>; query?: string; onStatus?: (s: PreviewStatus | null) => void }) {
  const [kind, setKind] = useState<string | null>(null)
  useEffect(() => {
    if (!base) return
    let live = true
    fetch(`${base}/__preview/status`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { kind?: string; name?: string; version?: number } | null) => {
        if (!live) return
        setKind(j?.kind ?? 'static')
        onStatus?.(j?.name ? { name: j.name, kind: j.kind ?? 'static', version: j.version } : null)
      })
      .catch(() => live && setKind('static'))
    return () => {
      live = false
    }
  }, [base, frameKey, onStatus])
  if (!base) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground" data-builder="preview-empty">
        {running ? <Loader2 className="size-6 animate-spin text-primary" /> : <Globe className="size-6" />}
        <p>
          {failedApps.length
            ? 'The first version is built but could not be put online yet. The agent is checking it and will share the link.'
            : building.length
              ? 'Putting your first version online…'
              : running
                ? 'Building your project… the live preview appears here as soon as the first version is up.'
                : 'Your live preview will appear here.'}
        </p>
      </div>
    )
  }
  const phoneApp = kind === 'expo'
  const width = phoneApp ? null : DEVICE_WIDTH[device]
  const src = phoneApp ? `${base}/__preview/phone` : `${base}/${query}`
  return (
    <div className="relative flex h-full justify-center p-0 md:p-3" data-builder="preview" data-device={device}>
      {redeploy && redeploy.state !== 'done' ? (
        <div className={cn('absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-full border px-3 py-1 text-xs shadow-sm', redeploy.state === 'failed' ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-border bg-background text-muted-foreground')} data-builder="redeploy" data-state={redeploy.state} title={redeploy.error ?? undefined}>
          {redeploy.state === 'failed' ? 'Your change is saved, but the live preview could not be updated. Ask the agent to fix it.' : 'Updating the live preview…'}
        </div>
      ) : null}
      <iframe
        key={`${base}-${frameKey}-${query ? 'edit' : 'view'}`}
        ref={frameRef}
        src={src}
        title="Live preview"
        style={width ? { width } : undefined}
        className={cn('h-full min-h-[480px] border-0 bg-white', width ? 'max-w-full rounded-xl border border-border shadow-sm' : 'w-full md:rounded-lg md:border md:border-border')}
        allow="fullscreen; autoplay; clipboard-write; gamepad; xr-spatial-tracking"
      />
    </div>
  )
}

type QOption = { label: string; description?: string }
type QItem = { id: string; question: string; header?: string; options?: QOption[]; multiSelect?: boolean; detail?: string; intent?: { kind: string; approve?: string } }
type QPending = { key: string; questions: QItem[]; createdAt: string }

/**
 * Questions and plan approvals the agent is waiting on (the harness's ask_user_question / plan review, answered through
 * this chat's own harness connection). Pushed on the chat's live stream (`questions` frames, on open and on every change); one card per open request.
 */
function QuestionCards({ id, open }: { id: string; open: QPending[] }) {
  if (!open.length) return null
  return (
    <>
      {open.map((p) => (
        <QuestionCard key={p.key} chat={id} pending={p} onDone={() => {}} />
      ))}
    </>
  )
}

function QuestionCard({ chat, pending, onDone }: { chat: string; pending: QPending; onDone: () => void }) {
  const [picks, setPicks] = useState<Record<string, string[]>>({})
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const plan = pending.questions.find((q) => q.intent?.kind === 'plan-review')
  const send = async (override?: Record<string, string[]>) => {
    setBusy(true)
    setErr(null)
    const chosen = override ?? picks
    const answers = pending.questions.map((q) => ({ id: q.id, selected: chosen[q.id] ?? [], ...(custom[q.id]?.trim() ? { custom: custom[q.id].trim() } : {}) }))
    const r = await fetch('/api/agent-lab/builder/questions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat, key: pending.key, answer: { answers } }),
    }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) {
      const d = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {}
      setErr(d.error || 'Could not send the answer. Try again.')
      if (r?.status === 409) onDone()
      return false
    }
    onDone()
    return true
  }
  const toggle = (q: QItem, label: string) =>
    setPicks((m) => {
      const cur = m[q.id] ?? []
      return { ...m, [q.id]: q.multiSelect ? (cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]) : [label] }
    })
  const ready = pending.questions.every((q) => (picks[q.id]?.length ?? 0) > 0 || custom[q.id]?.trim())
  if (plan && pending.questions.length === 1) {
    // Item 9: editable plan + Build (the stock Approve), or Keep planning with feedback (the stock option + its free text).
    const approve = plan.intent?.approve ?? 'Approve'
    const keep = plan.options?.find((o) => o.label !== approve)?.label ?? 'Keep planning'
    return (
      <PlanCard
        chat={chat}
        reviewKey={pending.key}
        plan={plan.detail ?? ''}
        approveLabel={approve}
        keepLabel={keep}
        busy={busy}
        err={err}
        answer={async (label, feedback) => {
          if (feedback) setCustom({ [plan.id]: feedback })
          const answers = [{ id: plan.id, selected: [label], ...(feedback ? { custom: feedback } : {}) }]
          setBusy(true)
          setErr(null)
          const r = await fetch('/api/agent-lab/builder/questions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, key: pending.key, answer: { answers } }) }).catch(() => null)
          setBusy(false)
          if (!r || !r.ok) {
            const d = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {}
            setErr(d.error || 'Could not send the answer. Try again.')
            if (r?.status === 409) onDone()
            return false
          }
          onDone()
          return true
        }}
      />
    )
  }
  return (
    <div className="ml-9 rounded-xl border border-primary/40 bg-primary/5 p-3" data-builder="question" data-question-kind={plan ? 'plan' : 'question'}>
      <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-primary">{plan ? 'Plan to approve' : 'Quick question'}</div>
      <div className="flex flex-col gap-3">
        {pending.questions.map((q) => (
          <div key={q.id} className="flex flex-col gap-1.5">
            {q.header && !plan ? <div className="text-[11px] text-muted-foreground">{q.header}</div> : null}
            <div className="text-sm font-medium">{q.question}</div>
            {q.detail ? <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-2 text-xs leading-relaxed">{q.detail}</div> : null}
            {q.options?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {q.options.map((o) => {
                  const on = (picks[q.id] ?? []).includes(o.label)
                  return (
                    <button
                      key={o.label}
                      type="button"
                      disabled={busy}
                      title={o.description}
                      onClick={() => (plan || (!q.multiSelect && pending.questions.length === 1 && !custom[q.id]?.trim()) ? void send({ [q.id]: [o.label] }) : toggle(q, o.label))}
                      className={cn('rounded-full border px-3 py-1 text-left text-xs', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted')}
                      data-option={o.label}
                    >
                      {o.label}
                      {o.description ? <span className="block text-[11px] opacity-70">{o.description}</span> : null}
                    </button>
                  )
                })}
              </div>
            ) : null}
            <input
              value={custom[q.id] ?? ''}
              onChange={(e) => setCustom((m) => ({ ...m, [q.id]: e.target.value }))}
              placeholder={plan ? 'Or say what to change…' : q.options?.length ? 'Or type your own answer…' : 'Type your answer…'}
              className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
              data-question-input={q.id}
            />
          </div>
        ))}
      </div>
      {err ? <p className="mt-2 text-xs text-destructive">{err}</p> : null}
      <div className="mt-2 flex justify-end">
        <Button type="button" size="sm" disabled={busy || !ready} onClick={() => void send()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Send answer
        </Button>
      </div>
    </div>
  )
}

type DbTable = { name: string; count: number; columns: string[]; rows: Array<Record<string, unknown>>; pk?: string[]; error?: string }
type Db = { name: string; app: string; tables: DbTable[] }

function cell(v: unknown): string {
  if (v === null || v === undefined) return '—'
  const t = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return t.length > 120 ? `${t.slice(0, 120)}…` : t
}

function DatabasePane({ id, running }: { id: string; running: boolean }) {
  const [dbs, setDbs] = useState<Db[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const load = useCallback(() => {
    fetch(`/api/agent-lab/builder/db?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { dbs?: Db[]; error?: string }
        if (!r.ok) throw new Error(d.error || 'Could not read the database')
        setDbs(d.dbs ?? [])
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
  }, [id])
  useEffect(() => {
    load()
  }, [load, running])
  const tables = useMemo(() => (dbs ?? []).flatMap((d) => d.tables.map((t) => ({ ...t, key: `${d.name}.${t.name}`, app: d.app, db: d.name }))), [dbs])
  // Row editing (one row at a time, matched by primary key; see lib/agent-lab/builder-data.ts). editing: row index or 'new'.
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [draft, setDraft] = useState<CellText>({})
  const [saving, setSaving] = useState(false)
  const [editErr, setEditErr] = useState<string | null>(null)
  useEffect(() => {
    setEditing(null)
    setEditErr(null)
  }, [pick])
  const edit = async (t: { db: string; name: string }, op: 'update' | 'insert' | 'delete', key?: Record<string, unknown>, values?: Record<string, unknown>) => {
    setSaving(true)
    setEditErr(null)
    try {
      const r = await fetch('/api/agent-lab/builder/db', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat: id, db: t.db, table: t.name, op, key, values }) })
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!r.ok || !d.ok) throw new Error(d.error || 'Could not save the row')
      setEditing(null)
      load()
    } catch (e) {
      setEditErr((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const open = tables.find((t) => t.key === pick) ?? tables[0]
  if (error) return <div className="p-6 text-sm text-muted-foreground" data-builder="database">{error}</div>
  if (dbs === null) return <div className="p-4 text-sm text-muted-foreground" data-builder="database"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading database…</div>
  if (!dbs.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground" data-builder="database">
        <Database className="size-6" />
        <p className="max-w-sm">This project has no database yet. Apps that keep data (accounts, orders, bookings) get their own private Postgres database, and its tables show here.</p>
      </div>
    )
  return (
    <div className="flex h-full min-h-0" data-builder="database">
      <ul className="w-56 shrink-0 overflow-y-auto border-r border-border bg-background py-1 text-xs max-md:w-40">
        {dbs.map((d) => (
          <li key={d.name}>
            <div className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{d.app}</div>
            {d.tables.length ? null : <div className="px-2 py-1 text-muted-foreground">No tables yet</div>}
            {d.tables.map((t) => (
              <button key={t.name} type="button" onClick={() => setPick(`${d.name}.${t.name}`)} className={cn('flex w-full items-center justify-between gap-1.5 px-2 py-1.5 text-left hover:bg-muted', open?.key === `${d.name}.${t.name}` && 'bg-muted font-medium')}>
                <span className="truncate">{t.name}</span>
                <span className="text-muted-foreground">{t.count}</span>
              </button>
            ))}
          </li>
        ))}
        <li className="px-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={load}><RefreshCw className="size-3.5" /> Refresh</Button>
        </li>
      </ul>
      <div className="min-w-0 flex-1 overflow-auto bg-background">
        {open ? (
          open.error ? (
            <div className="p-4 text-sm text-muted-foreground">{open.error}</div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-[11px] text-muted-foreground">
                {open.pk?.length ? (
                  <>
                    <Button type="button" size="sm" variant="outline" disabled={saving || editing !== null} onClick={() => { setDraft({}); setEditing('new') }} data-db-add>
                      <Plus className="size-3.5" /> Add row
                    </Button>
                    <span>Changes save straight to the live database. Empty boxes become empty (NULL).</span>
                  </>
                ) : (
                  <span>This table has no primary key, so it is read-only here. Ask the agent to change its data.</span>
                )}
              </div>
              {editErr ? <div className="bg-destructive/10 px-3 py-1.5 text-xs text-destructive" data-db-error>{editErr}</div> : null}
              <table className="min-w-full text-left font-mono text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {open.pk?.length ? <th className="w-20 px-2 py-2" /> : null}
                    {open.columns.map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-medium">{c}{open.pk?.includes(c) ? ' 🔑' : ''}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {editing === 'new' ? (
                    <tr className="border-t border-border bg-primary/5">
                      <td className="whitespace-nowrap px-2 py-1">
                        <Button type="button" size="sm" disabled={saving} onClick={() => void edit(open, 'insert', undefined, insertValues(draft))}>Add</Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </td>
                      {open.columns.map((c) => (
                        <td key={c} className="px-1 py-1"><input aria-label={c} className="h-7 w-32 rounded border border-border bg-background px-1" placeholder="auto" value={draft[c] ?? ''} onChange={(e) => setDraft({ ...draft, [c]: e.target.value })} /></td>
                      ))}
                    </tr>
                  ) : null}
                  {open.rows.map((r, i) => {
                    const key = rowKey(r, open.pk)
                    return editing === i ? (
                      <tr key={i} className="border-t border-border bg-primary/5">
                        <td className="whitespace-nowrap px-2 py-1">
                          <Button type="button" size="sm" disabled={saving || !key} onClick={() => { const v = changedValues(r, draft); if (key && Object.keys(v).length) void edit(open, 'update', key, v); else setEditing(null) }}>Save</Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                        </td>
                        {open.columns.map((c) => (
                          <td key={c} className="px-1 py-1"><input aria-label={c} className="h-7 w-32 rounded border border-border bg-background px-1" value={draft[c] ?? ''} onChange={(e) => setDraft({ ...draft, [c]: e.target.value })} /></td>
                        ))}
                      </tr>
                    ) : (
                      <tr key={i} className="group border-t border-border">
                        {open.pk?.length ? (
                          <td className="whitespace-nowrap px-1 py-1">
                            <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Edit row" disabled={!key || saving || editing !== null} onClick={() => { setDraft(Object.fromEntries(open.columns.map((c) => [c, cellText(r[c])]))); setEditing(i) }}><Pencil className="size-3.5" /></Button>
                            <Button type="button" variant="ghost" size="icon" className="size-7" aria-label="Delete row" disabled={!key || saving || editing !== null} onClick={() => { if (key && window.confirm('Delete this row from the live database? This cannot be undone.')) void edit(open, 'delete', key) }}><Trash2 className="size-3.5" /></Button>
                          </td>
                        ) : null}
                        {open.columns.map((c) => <td key={c} className="max-w-xs truncate whitespace-nowrap px-3 py-1.5">{cell(r[c])}</td>)}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </>
          )
        ) : (
          <div className="p-6 text-sm text-muted-foreground">No tables yet.</div>
        )}
        {open && open.count > open.rows.length ? <div className="p-3 text-[11px] text-muted-foreground">Showing the first {open.rows.length} of {open.count} rows.</div> : null}
      </div>
    </div>
  )
}

/**
 * Version history. Real versions are the git commits the agent makes in each app folder after every working change
 * (launcher GET /chats/<id>/versions); Restore asks the agent to restore that exact commit and re-publish the preview.
 * Before the first commit exists, the chat's own request/reply turns are shown instead.
 */
/**
 * History. LC9 (item 4, Tony's test of chat 2616d31d): Restore used to send the agent a chat message at once (one click, no confirm,
 * later changes dropped, and a full agent turn). A saved version is now restored by the server itself (launcher builder_lc
 * restore-version: the files become exactly that version as a NEW commit; the current state is saved first) after a confirm that
 * names the files it changes and the customer's own edits among them, with Redo right after.
 */
function HistoryPane({ id, versions, rev = 0, running, onRestore, onRestored }: { id: string; versions: ReturnType<typeof versionsIn>; rev?: number; running: boolean; onRestore: (text: string) => void; onRestored: () => void }) {
  const [commits, setCommits] = useState<AppVersion[] | null>(null)
  const [reload, setReload] = useState(0)
  const [ask, setAsk] = useState<{ key: string; files?: string[]; handEdited?: string[]; error?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const redo = useRedo(id, () => {
    onRestored()
    setReload((n) => n + 1)
  })
  useEffect(() => {
    let live = true
    fetch(`/api/agent-lab/builder/versions?chat=${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { versions: [] }))
      .then((d: { versions?: AppVersion[] }) => live && setCommits(d.versions ?? []))
      .catch(() => live && setCommits([]))
    return () => {
      live = false
    }
  }, [id, running, reload, rev])
  if (commits === null) return <div className="p-4 text-sm text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading versions…</div>
  const confirmCommit = (v: AppVersion) => {
    const key = `${v.app}-${v.commit}`
    setAsk({ key })
    setMsg(null)
    void codeAction<{ files?: string[]; handEdited?: string[] }>(id, 'restore-version', { app: v.app, commit: v.commit, dryRun: true })
      .then((d) => setAsk((a) => (a?.key === key ? { key, files: d.files ?? [], handEdited: d.handEdited ?? [] } : a)))
      .catch((e) => setAsk((a) => (a?.key === key ? { key, error: e instanceof Error ? e.message : String(e) } : a)))
  }
  const restoreCommit = async (v: AppVersion, n: number) => {
    setBusy(true)
    setMsg(null)
    try {
      await redo.track(`Restored ${v.app} to v${n}.`, [], () => codeAction(id, 'restore-version', { app: v.app, commit: v.commit }))
      setMsg(`Restored to v${n}. The preview refreshes in a moment.`)
      onRestored()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setAsk(null)
      setBusy(false)
      setReload((x) => x + 1)
    }
  }
  if (commits.length) {
    const apps = new Set(commits.map((c) => c.app))
    const latest = new Map<string, string>()
    for (const c of commits) latest.set(c.app, c.commit)
    return (
      <ol className="flex flex-col gap-2 p-3" data-builder="history" data-history-source="commits">
        {msg ? <li className="rounded-md bg-muted px-2 py-1.5 text-xs" data-history-msg>{msg}</li> : null}
        {redo.offer || redo.err ? <li className="overflow-hidden rounded-md"><RedoNote r={redo} /></li> : null}
        {[...commits].reverse().map((v, i, all) => {
          const current = latest.get(v.app) === v.commit
          const n = all.length - i
          const key = `${v.app}-${v.commit}`
          return (
            <li key={key} className="rounded-lg border border-border bg-background p-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium">v{n}</span>
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm">{v.message}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {apps.size > 1 ? `${v.app} · ` : ''}{when(new Date(v.at * 1000).toISOString())}{current ? ' · current' : ''}
                  </div>
                </div>
                {!current ? (
                  <Button type="button" variant="outline" size="sm" disabled={running || busy} onClick={() => confirmCommit(v)} data-restore={v.commit}>
                    <RotateCcw className="size-3.5" /> Restore
                  </Button>
                ) : null}
              </div>
              {ask?.key === key ? (
                <div className="mt-2 rounded-md bg-amber-500/10 px-2 py-2 text-xs" data-restore-confirm-box>
                  <p>Make {v.app} exactly like v{n}? Changes made after it are replaced, but nothing is lost: the current files are saved as a version first, and you can Redo. Only code is restored, not data in the app&apos;s database.</p>
                  {ask.error ? <p className="mt-1 text-destructive">{ask.error}</p> : ask.files ? <RestoreFiles files={ask.files} handEdited={ask.handEdited ?? []} /> : <p className="mt-1 text-muted-foreground"><Loader2 className="mr-1 inline size-3 animate-spin" />Checking which files change…</p>}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" className="h-7" disabled={busy || running || !ask.files || !ask.files.length} onClick={() => void restoreCommit(v, n)} data-restore-confirm>
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Restore v{n}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7" onClick={() => setAsk(null)}>Cancel</Button>
                  </div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>
    )
  }
  if (!versions.length) return <div className="p-6 text-sm text-muted-foreground">Every change you ask for becomes a version here, and you can go back to any of them.</div>
  return (
    <ol className="flex flex-col gap-2 p-3" data-builder="history" data-history-source="turns">
      {[...versions].reverse().map((v, i) => (
        <li key={v.n} className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
          <span className="mt-0.5 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium">v{v.n}</span>
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-sm">{v.request}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{when(v.at)}{i === 0 ? ' · current' : ''}</div>
          </div>
          {i > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={running} onClick={() => onRestore(restoreMessage(v))} data-restore={v.n}>
              <RotateCcw className="size-3.5" /> Restore
            </Button>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

type Partners = { hosting: { id: string; name: string; url: string }[]; shopify: string }

/**
 * Download code: fetched, then saved as <app>.zip. A plain download link saved the server's error JSON as "export.json" and Chrome
 * reported "Site wasn't available" (website test, M6c); now an error is shown here in words.
 */
function DownloadCode({ chat, app }: { chat: string; app: string }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await fetch(`/api/agent-lab/builder/export?chat=${encodeURIComponent(chat)}&app=${encodeURIComponent(app)}`, { cache: 'no-store' })
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(d.error || `The code could not be packaged (${r.status}).`)
      }
      const url = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = `${app.replace(/[^A-Za-z0-9._-]/g, '') || 'app'}.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => void go()} disabled={busy} data-builder="download-code">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download code (.zip)
      </Button>
      {err ? <p className="text-xs text-destructive" data-builder="download-error">{err}</p> : null}
    </>
  )
}

function PublishMenu({ live, chat, app, onAsk, onClose }: { live: string | null; chat: string; app: string | null; onAsk: (t: string) => void; onClose: () => void }) {
  // Affiliate slots: links come from the server at request time (BUILDER_AFF_* env), so they change without a code change.
  const [partners, setPartners] = useState<Partners | null>(null)
  useEffect(() => {
    let on = true
    fetch('/api/agent-lab/builder/partners', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: Partners) => on && setPartners(d))
      .catch(() => {})
    return () => {
      on = false
    }
  }, [])
  return (
    <div className="absolute right-0 top-10 z-30 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-3 text-sm shadow-lg" data-builder="publish-menu">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">Publish</span>
        <button type="button" aria-label="Close" onClick={onClose}><X className="size-4" /></button>
      </div>
      {live ? (
        <a href={`${live}/`} target="_blank" rel="noopener" className="mb-2 block truncate rounded-md bg-muted px-2 py-1.5 text-xs text-primary underline-offset-2 hover:underline">{live.replace(/^https?:\/\//, '')}</a>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Button type="button" size="sm" onClick={() => onAsk(PUBLISH_ASKS.publish)}><Rocket className="size-4" /> Publish on AgentLab hosting</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onAsk(PUBLISH_ASKS.domain)}><Globe className="size-4" /> Connect my own domain</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onAsk(PUBLISH_ASKS.export)}><ExternalLink className="size-4" /> Use my own hosting (export)</Button>
        {app ? <DownloadCode chat={chat} app={app} /> : null}
        <Button type="button" size="sm" variant="outline" onClick={() => onAsk(PUBLISH_ASKS.github)} data-builder="github"><GitBranch className="size-4" /> Put the code on my GitHub</Button>
      </div>
      {partners ? (
        <div className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground" data-builder="partners">
          Need hosting or a store?{' '}
          {partners.hosting.map((h, i) => (
            <span key={h.id}>
              <a href={h.url} target="_blank" rel="noopener sponsored" className="underline underline-offset-2" data-partner={h.id}>{h.name}</a>
              {i < partners.hosting.length - 1 ? ', ' : ''}
            </span>
          ))}
          {' · '}
          <a href={partners.shopify} target="_blank" rel="noopener sponsored" className="underline underline-offset-2" data-partner="shopify">Shopify</a>
        </div>
      ) : null}
    </div>
  )
}
