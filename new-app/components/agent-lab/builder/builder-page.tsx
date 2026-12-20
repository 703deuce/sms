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
  ArrowLeft, Bot, Box, Square, CalendarCheck, Check, ChevronDown, ChevronUp, Code2, Copy, Database, Download, ExternalLink, GitBranch, Globe, HardHat, History, Inbox, LayoutGrid, ListChecks, ListPlus, KeyRound, Loader2, Monitor, MousePointerClick, Palette, Paperclip, Pencil, ShieldCheck,
  MessageSquare, MoreHorizontal, Play, Plus, RefreshCw, RotateCcw, Rocket, Scissors, Search, Send, Share2, ShoppingBag, Smartphone, Sparkles, Stethoscope, Store, Tablet, Trash2, UtensilsCrossed, Wrench, X,
} from 'lucide-react'
import { CustomerThread, VoiceButton } from '@/components/agent-lab/agent-lab-chat'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { useIsMobile } from '@/hooks/use-mobile'
import { ProgressDock } from '@/components/agent-lab/agent-lab-progress'
import { deriveProgress, type PlanStep } from '@/lib/agent-lab/progress'
import { previewBase, SITES_DOMAIN } from '@/components/agent-lab/agent-lab-preview-card'
import { GradientIcon, HeroBand } from '@/components/agent-lab/ops/agent-hero'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  DEVICE_WIDTH, EXAMPLE_PROMPTS, NEXT_STEPS, PUBLISH_ASKS, SLUG_OK, STARTERS, improvePromptInPlace, slugifyName, mergeBuilderItems, mergePreviews, previewsIn, EMPTY_PREVIEW_STATE, applyBuilderEvent, applyVerify, rejectedIds, visibleBuilderItems, verifyLine, type VerifyState, previewVersion, previewSaved, type BuilderEvent, type PreviewEntry, type PreviewState, type SeoReport,
  restoreMessage, versionsIn, headerStatus, type AppVersion, type BuilderItem, type Device,
} from '@/lib/agent-lab/builder'
import type { SecurityResult } from '@/lib/server/agent-lab-harness'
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
import { SecurityPanel, securitySummary } from './code-mode/security-panel'
import { ProjectMemory } from './code-mode/project-memory'
import { QuickEditButton, QuickEditResult, useQuickEdit } from './code-mode/quick-edit'
import { SecretsPane } from './secrets-pane'
import { SeoPane } from './seo-pane'
import { PlanCard, readApprovedPlan, type ApprovedPlan } from './plan-card'
import { FormsPane, formsTotal, type FormApp } from './forms-pane'
import { SelfCheckShots, SelfCheckToggle, useSelfCheckSetting } from './self-check'
import { QueuedStrip, settleQueued, type QueuedMessage } from './queued-strip'
import { copyText } from '@/lib/copy'
import { SHOW_PHASE2_NAV_SURFACES } from '@/lib/sidebar-nav'

type Project = { id: string; title: string; status: string; createdAt: string | null; updatedAt: string | null; previewUrl?: string | null; previewStatus?: string | null; previewKind?: string | null; screenshotUrl?: string | null; published?: { slug: string | null; version: number | null; at: string | null } | null; savedVersion?: number | null }
/** Phone suggestion chips above the input (after a build), next to the finish-the-job chips and the usual next steps. */
const MOBILE_QUICK: { id: string; label: string; ask: string }[] = [
  { id: 'darker', label: 'Make it darker', ask: 'Switch the design to a darker color scheme, keeping text readable and the brand colors.' },
  { id: 'phone-polish', label: 'Polish for phones', ask: 'Polish the layout for phones: spacing, tap targets of at least 44px, font sizes, and no sideways scrolling.' },
]
const RUNNING = new Set(['running', 'queued', 'starting'])

/** Starter card art: a Harbor-family gradient + icon per kind (the picture a first-timer decides by, Lovable-gallery style). */
const STARTER_ART: Record<string, { icon: typeof Globe; art: string }> = {
  website: { icon: Globe, art: 'from-blue-600 to-indigo-800' },
  saas: { icon: LayoutGrid, art: 'from-indigo-500 to-blue-800' },
  booking: { icon: CalendarCheck, art: 'from-sky-500 to-blue-700' },
  '3d': { icon: Box, art: 'from-cyan-500 to-blue-800' },
  store: { icon: Store, art: 'from-blue-500 to-violet-700' },
  shopify: { icon: ShoppingBag, art: 'from-teal-500 to-blue-700' },
  plumbing: { icon: Wrench, art: 'from-slate-500 to-blue-800' },
  salon: { icon: Scissors, art: 'from-violet-500 to-indigo-800' },
  restaurant: { icon: UtensilsCrossed, art: 'from-sky-600 to-indigo-800' },
  clinic: { icon: Stethoscope, art: 'from-cyan-600 to-blue-800' },
  contractor: { icon: HardHat, art: 'from-blue-700 to-slate-800' },
}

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

/**
 * Publish state: the preview gateway stamps every publish (the agent's `preview --publish`, always-on at the public
 * address) into the registry itself — slug, registry version and time — and the launcher passes the stamp through on the
 * preview entry, so the state is true on any browser (publishState below). The per-browser record kept here is only the
 * fallback for projects published before the stamp existed, and the optimistic record for the moments between clicking
 * Publish and the agent's publish landing in the registry. A newer version than the recorded one reads as
 * "updates not published" again.
 */
type PublishRecord = { version: number; at: number; slug: string }
const publishKey = (chat: string) => `builder-published-${chat}`
export function readPublishRecord(chat: string): PublishRecord | null {
  try {
    const raw = localStorage.getItem(publishKey(chat))
    if (!raw) return null
    const o = JSON.parse(raw) as PublishRecord
    return typeof o?.at === 'number' && typeof o?.version === 'number' ? o : null
  } catch {
    return null
  }
}
function writePublishRecord(chat: string, rec: PublishRecord) {
  try {
    localStorage.setItem(publishKey(chat), JSON.stringify(rec))
  } catch {
    /* optional */
  }
}
function clearPublishRecord(chat: string) {
  try {
    localStorage.removeItem(publishKey(chat))
  } catch {
    /* optional */
  }
}

/**
 * Whether an entry's current version is published, and when it was published. The registry stamp decides wherever it
 * exists — compared in the gateway's own units (the stamp's registry version against the entry's registry version);
 * the browser record is the fallback when the registry has no stamp for the entry (its version is the displayed,
 * saved-version count, so it is compared against that).
 */
function publishState(entry: { version?: number | null; published?: { slug: string | null; version: number | null; at: string | null } | null } | null | undefined, localRec: PublishRecord | null, displayVer: number): { published: boolean; at: number | null } {
  const stamp = entry?.published
  if (stamp?.at) {
    const at = Date.parse(stamp.at)
    if (!Number.isNaN(at)) {
      const regVer = entry?.version
      return { published: typeof stamp.version === 'number' && typeof regVer === 'number' && stamp.version >= regVer, at }
    }
  }
  return { published: !!(localRec && displayVer > 0 && localRec.version >= displayVer), at: localRec?.at ?? null }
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
  // On for a first project (Dec 6 study fix): beginners are steered into plan/questions by default, like both benchmarks.
  const [planFirst, setPlanFirst] = useState(true)
  useEffect(() => {
    if (typeof window === undefined) return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get(p)) return
    const qPrompt = sp.get(prompt)?.trim().slice(0, 2000)
    const qMode = sp.get(mode)
    if (qPrompt) setDraft(qPrompt)
    if (qMode === fast) setPlanFirst(false)
    else if (qMode === plan) setPlanFirst(true)
  }, [])
  // The rotating example line under the prompt box: a complete, real ask the customer can take over in one click.
  const [exIdx, setExIdx] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setExIdx((i) => (i + 1) % EXAMPLE_PROMPTS.length), 7000)
    return () => clearInterval(t)
  }, [])
  const [projects, setProjects] = useState<Project[] | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const homeScroll = useRef<HTMLDivElement>(null)
  // Home always opens at the top: these asserts return the scroller to 0 on mount, when the projects fetch settles,
  // and on a back-forward-cache restore (where no effect or fetch runs at all), and the scroller opts out of scroll
  // anchoring (see its class). They are NOT what keeps the hero reachable — rounds 2–3 chased this as a scroll bug,
  // but the real defect was layout (see the shrink-0 note on the hero below): the hero flex item collapsed to ~0px,
  // so there was no top to scroll back to. With the layout fixed, the asserts just guarantee Home opens at its top.
  const assertHomeTop = useCallback(() => {
    const el = homeScroll.current
    if (el) el.scrollTop = 0
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    assertHomeTop()
  }, [assertHomeTop])
  useEffect(() => {
    if (projects !== null) assertHomeTop()
  }, [projects, assertHomeTop])
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) assertHomeTop()
    }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [assertHomeTop])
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
  const [prevDraft, setPrevDraft] = useState<string | null>(null)
  const submit = () => void start(draft, files, planFirst)
  // FE-11: Improve my prompt rewrites the draft in-place inside the textarea without creating a server project or navigating away.
  const improve = () => {
    if (!draft.trim()) return
    const enhanced = improvePromptInPlace(draft)
    if (enhanced !== draft) {
      setPrevDraft(draft)
      setDraft(enhanced)
      requestAnimationFrame(() => {
        area.current?.focus()
        area.current?.setSelectionRange(enhanced.length, enhanced.length)
      })
    }
  }
  const fillDraft = (text: string) => {
    setDraft(text)
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(text.length, text.length)
    })
  }
  return (
    <div ref={homeScroll} className="flex min-h-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]" data-builder="home">
      {/* shrink-0 on every Home section is load-bearing, above all on this hero: this root is a height-constrained
          flex column, and a flex item whose overflow is not visible gets an automatic minimum size of 0 — so the
          hero (overflow-hidden, to clip its decorative band) was the ONLY shrinkable section, and flex shrink took
          the whole overflow out of it, collapsing the prompt box to ~0px and clipping it away. Sections never
          shrink here; the root scrolls instead. */}
      <div className="relative isolate shrink-0 overflow-hidden">
        {/* REA study: the Harbor band cut across the top right (the page's one signature moment), fading into the page */}
        <HeroBand className="-z-10" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-background/60 to-background" />
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-grid-fade" />
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-10 pt-14 text-center md:pt-24">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card/80 py-1 pr-3 pl-1 text-xs font-medium text-primary shadow-xs backdrop-blur">
            <GradientIcon icon={Sparkles} size="sm" className="size-6 rounded-full" /> Transovo Builder
          </span>
          <h1 className="text-4xl font-light tracking-[-0.03em] text-foreground md:text-[3.5rem] md:leading-[1.05]">What do you want to build?</h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground md:text-base">
            Websites, clickable web apps, booking sites, 3D sites and online stores — fast high-craft design first, with 1-click backend hand-off to your Agent whenever you are ready.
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => setFiles((l) => [...l, ...Array.from(e.target.files ?? [])].slice(0, 8))} />
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()} title="Attach a screenshot, logo or file">
                  <Paperclip className="size-4" /> Attach
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={improve} disabled={busy || !draft.trim()} title="Rewrite your draft in-place as a clear, design-first brief before building" data-builder-improve="home">
                  <Sparkles className="size-4" /> <span className="max-sm:hidden">Improve my prompt</span><span className="sm:hidden">Improve</span>
                </Button>
                {prevDraft !== null ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setDraft(prevDraft); setPrevDraft(null) }} data-builder-improve-undo="home">
                    <RotateCcw className="size-3.5" /> Undo
                  </Button>
                ) : null}
              </div>
              <Button type="button" onClick={submit} disabled={busy || (!draft.trim() && !files.length)} data-builder-send="home" className="max-sm:h-11 max-sm:w-full">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Build it
              </Button>
            </div>
          </div>
          {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
          <button
            type="button"
            onClick={() => fillDraft(EXAMPLE_PROMPTS[exIdx])}
            className="mt-4 max-w-xl text-[13px] leading-relaxed text-muted-foreground transition-colors duration-300 hover:text-foreground"
            data-builder-example={exIdx}
            title="Use this example as your prompt"
          >
            <span className="font-medium text-foreground/70">Example: </span>
            <span key={exIdx} className="animate-in fade-in duration-500">“{EXAMPLE_PROMPTS[exIdx]}”</span>
          </button>
          <div className="mt-6 flex flex-col items-center gap-2" data-builder-plan-first={planFirst ? 'on' : 'off'}>
            <div className="inline-flex rounded-full border border-border bg-card p-1 shadow-xs" role="group" aria-label="How the build starts">
              <button
                type="button"
                aria-pressed={planFirst}
                onClick={() => setPlanFirst(true)}
                className={cn('rounded-full px-3.5 py-1.5 text-[13px] transition-colors duration-300 max-md:min-h-9', planFirst ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}
                data-builder-plan-choice="plan"
              >
                Plan first (recommended)
              </button>
              <button
                type="button"
                aria-pressed={!planFirst}
                onClick={() => setPlanFirst(false)}
                className={cn('rounded-full px-3.5 py-1.5 text-[13px] transition-colors duration-300 max-md:min-h-9', !planFirst ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}
                data-builder-plan-choice="build"
              >
                Build straight away
              </button>
            </div>
            <p className="max-w-md text-[13px] leading-relaxed text-muted-foreground" data-builder-plan-teach>
              {planFirst
                ? 'The builder shows you a plan and asks a few questions; nothing is built until you approve it.'
                : 'The builder starts right away and shows you the first version as soon as it is ready. You can ask for changes at any time.'}
            </p>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl shrink-0 px-4 pb-4">
        <h2 className="mb-4 text-section-title font-semibold">Start from an idea</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STARTERS.map((s) => {
            const art = STARTER_ART[s.id] ?? STARTER_ART.website
            const ArtIcon = art.icon
            return (
              <button
                key={s.id}
                type="button"
                data-starter={s.id}
                onClick={() => fillDraft(s.prompt)}
                className="group overflow-hidden rounded-xl border border-border bg-card text-left shadow-xs transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-px hover:border-primary/25 hover:shadow-md"
              >
                <span aria-hidden className={cn('flex h-20 items-end bg-gradient-to-br p-3 text-white', art.art)}>
                  <ArtIcon className="size-7 drop-shadow" />
                </span>
                <span className="block p-3.5">
                  <span className="block text-sm font-medium">{s.label}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{s.teach}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl shrink-0 px-4 pb-16">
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
              <ProjectCard key={p.id} p={p} onRenamed={(pid, next) => setProjects((l) => (l ?? []).map((x) => (x.id === pid ? { ...x, title: next } : x)))} onDeleted={(pid) => setProjects((l) => (l ?? []).filter((x) => x.id !== pid))} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * One project on the Home: a picture of the site (the agent's newest self-check screenshot; the Harbor gradient + the site's
 * initial until one exists), its public address in words, and its state — so a returning customer recognises their sites at a
 * glance. The preview registry entry and screenshots load lazily, only when the card scrolls into view.
 */
function ProjectCard({ p, onRenamed, onDeleted }: { p: Project; onRenamed?: (id: string, title: string) => void; onDeleted?: (id: string) => void }) {
  const [renaming, setRenaming] = useState(false)
  const [draftTitle, setDraftTitle] = useState(p.title)
  const [busy, setBusy] = useState(false)
  const serverPubAt = p.published?.at ?? null
  const serverPubVer = p.published?.version ?? p.savedVersion ?? 1
  const address = p.previewUrl ? p.previewUrl.replace(/^https?:\/\//, '').replace(/\/$/, '') : null
  const statusLine = !address
    ? when(p.updatedAt) || 'Draft — not published'
    : serverPubAt
      ? `Live · Version ${serverPubVer}`
      : `Preview live · ${when(p.updatedAt)}`
  const initial = (p.title.trim()[0] ?? 'S').toUpperCase()

  const saveRename = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const next = draftTitle.trim()
    if (!next || next === p.title) { setRenaming(false); return }
    setBusy(true)
    const r = await fetch('/api/agent-lab/builder/projects', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: p.id, title: next }),
    }).catch(() => null)
    setBusy(false)
    if (r?.ok) onRenamed?.(p.id, next)
    setRenaming(false)
  }

  const doDelete = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!window.confirm(`Delete "${p.title}" from your Builder projects?`)) return
    setBusy(true)
    const r = await fetch(`/api/agent-lab/builder/projects?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (r?.ok) onDeleted?.(p.id)
  }

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-px hover:border-primary/25 hover:shadow-md" data-project={p.id}>
      <Link href={`/app/agent-lab/builder?p=${encodeURIComponent(p.id)}`} className="block">
        <span aria-hidden className="relative block h-28 overflow-hidden bg-brand-gradient">
          {p.screenshotUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.screenshotUrl} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-4xl font-light text-white/90">{initial}</span>
          )}
        </span>
        <span className="block p-3.5 pr-16">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium">{p.title}</span>
            {RUNNING.has(p.status) ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" /> : null}
          </span>
          {address ? <span className="mt-0.5 block truncate text-xs text-primary">{address}</span> : null}
          <span className="mt-0.5 block text-xs text-muted-foreground">{statusLine}</span>
        </span>
      </Link>
      {renaming ? (
        <form onSubmit={(e) => void saveRename(e)} className="absolute inset-x-2 bottom-2 z-10 flex items-center gap-1 rounded-lg border border-border bg-background p-1.5 shadow-md" onClick={(e) => e.stopPropagation()}>
          <input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            autoFocus
            className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs"
            aria-label="Project title"
          />
          <Button type="submit" size="sm" className="h-7 px-2 text-xs" disabled={busy}>Save</Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs" onClick={() => setRenaming(false)}><X className="size-3.5" /></Button>
        </form>
      ) : (
        <div className="absolute right-2 bottom-2.5 flex items-center gap-0.5 opacity-100 md:opacity-0 md:transition-opacity md:group-hover:opacity-100">
          <button
            type="button"
            aria-label="Rename project"
            title="Rename project"
            disabled={busy}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDraftTitle(p.title); setRenaming(true) }}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            data-project-rename={p.id}
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Delete project"
            title="Delete project"
            disabled={busy}
            onClick={(e) => void doDelete(e)}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            data-project-delete={p.id}
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------- workspace ------------------------------------------------------------- */

function useBuilderChat(id: string) {
  const [items, setItems] = useState<BuilderItem[]>([])
  // 'loading' until the server answers; 'queued' only for a project this page just started (its first message is waiting).
  const [status, setStatus] = useState('loading')
  const [title, setTitle] = useState('New project')
  // The projects list title (customer rename in Builder meta, else the project record) is the name shown on Home.
  // The conversation payload often still says "New conversation", so that generic label must not replace the real title.
  const projectTitleRef = useRef<string | null>(null)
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
    if (projectTitleRef.current) setTitle(projectTitleRef.current)
    else if (d.title && d.title !== 'New conversation') setTitle(d.title)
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

  return { items, status, title, setTitle, projectTitleRef, error, send, reload: load, pv, setPv, questions, builderEv, queued, sendLater, queueAct, newBuild, verify, sentBack }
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
  const { items: allItems, status, title, setTitle, projectTitleRef, error, send, pv, setPv, questions, builderEv, queued, sendLater, queueAct, newBuild, verify, sentBack } = useBuilderChat(id)
  useEffect(() => {
    let live = true
    api<{ projects: Project[] }>('/api/agent-lab/builder/projects')
      .then((d) => {
        const p = d.projects.find((x) => x.id === id)
        const next = p?.title?.trim()
        if (!live || !next || next === 'New conversation') return
        projectTitleRef.current = next
        setTitle(next)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [id, projectTitleRef, setTitle])
  const running = RUNNING.has(status)
  // LC11: replies the finish check sent back are never shown, and the run's final answer waits until the platform completes the job
  const hidden = useMemo(() => rejectedIds(sentBack), [sentBack])
  const { items, held } = useMemo(() => visibleBuilderItems(allItems, { running: running && verify?.phase !== 'complete', hidden }), [allItems, running, verify, hidden])
  const checkingLine = verifyLine(verify, running, held)
  // The same derivation the ProgressDock renders, reused to mirror the build checklist into the preview pane (fix: the pane
  // the customer stares at fills with progress instead of a sentence and a spinner).
  const dock = useMemo(() => deriveProgress(items as never, running, {}), [items, running])
  // Pane payloads the workspace holds (forms / security / database counts / the SEO report): they feed the pane-tab counts,
  // the finish-the-job chips and the Publish review sheet. Cheap GETs refresh when a turn ends; the SEO report arrives from
  // the SEO pane or the publish sheet, which run the check itself.
  const [paneData, setPaneData] = useState<{ forms: FormApp[] | null; security: SecurityResult[] | null; dbTables: number | null; seo: SeoReport | null }>({ forms: null, security: null, dbTables: null, seo: null })
  const onSeoReport = useCallback((r: SeoReport) => setPaneData((p) => ({ ...p, seo: r })), [])
  const onFormsData = useCallback((apps: FormApp[]) => setPaneData((p) => ({ ...p, forms: apps })), [])
  const onDbData = useCallback((n: number) => setPaneData((p) => ({ ...p, dbTables: n })), [])
  // This browser's publish record (see readPublishRecord): written optimistically when the customer publishes here. The
  // registry stamp on the current entry (pubState, derived with the finish chips below) supersedes it wherever it exists.
  const [localRec, setLocalRec] = useState<PublishRecord | null>(() => readPublishRecord(id))
  useEffect(() => setLocalRec(readPublishRecord(id)), [id])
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
  // Phone layout (Dec 14 2026): one pane at a time with a thumb-reach bottom switch, a full-screen preview with floating
  // controls and a peek bar, the chat as a sheet over the preview, and everything else in the ⋯ sheet.
  const isMobile = useIsMobile()
  const [moreOpen, setMoreOpen] = useState(false)
  const [chatSheet, setChatSheet] = useState(false)
  const [peekCollapsed, setPeekCollapsed] = useState(false)
  const [mDevice, setMDevice] = useState<'phone' | 'desktop'>('phone')
  const [typing, setTyping] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [recording, setRecording] = useState(false)
  const stopRecordingRef = useRef<(() => void) | null>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const [device, setDevice] = useState<Device>('desktop')
  const [previewRoute, setPreviewRoute] = useState<string>('/')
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

  // Phone: when a build starts, show the live preview (it fills with the checklist, then the site as it comes up).
  const mWasRunning = useRef(false)
  useEffect(() => {
    if (isMobile && running && !mWasRunning.current) {
      setMobileTab('preview')
      setPane('preview')
    }
    mWasRunning.current = running
  }, [isMobile, running])
  // Phone: the project screen has its own top bar, so the app's global one steps aside (see globals.css).
  useEffect(() => {
    document.documentElement.dataset.immersive = '1'
    return () => {
      delete document.documentElement.dataset.immersive
    }
  }, [])
  // Voice: the agent chat's recorder, turned into text in the box (reviewed before sending).
  const transcribeInto = async (file: File) => {
    setTranscribing(true)
    setSendErr(null)
    try {
      const res = await fetch('/api/agent-lab/voice/transcribe', { method: 'POST', headers: { 'Content-Type': file.type || 'audio/webm' }, body: file })
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
      if (!res.ok) throw new Error(data.error ?? `Could not turn the recording into text (${res.status})`)
      const words = String(data.text ?? '').trim()
      if (!words) throw new Error('No words were heard in that recording.')
      setDraft((d) => (d.trim() ? `${d} ${words}` : words))
    } catch (e) {
      setSendErr(e instanceof Error ? e.message : String(e))
    } finally {
      setTranscribing(false)
    }
  }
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
  // Refresh the held pane payloads when a turn ends (the same moments the panes themselves reload; no timers, no polling).
  useEffect(() => {
    if (running) return
    let on = true
    const get = async (url: string) => {
      try {
        const r = await fetch(url, { cache: 'no-store' })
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
      if (!on) return
      setPaneData((p) => ({
        ...p,
        forms: Array.isArray(f?.apps) ? (f.apps as FormApp[]) : p.forms,
        security: Array.isArray(s?.apps) ? (s.apps as SecurityResult[]) : p.security,
        dbTables: Array.isArray(d?.dbs) ? (d.dbs as { tables: unknown[] }[]).reduce((n, db) => n + (db.tables?.length ?? 0), 0) : p.dbTables,
      }))
    })()
    return () => {
      on = false
    }
  }, [id, running, versions.length])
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
    if (!current && (!codeMode || pane !== 'code')) return
    let alive = true
    api<{ files: CodeFile[] }>(`/api/agent-lab/builder/files?chat=${encodeURIComponent(id)}`)
      .then((d) => alive && setCodeFiles(d.files))
      .catch(() => alive && setCodeFiles((f) => f ?? []))
    return () => {
      alive = false
    }
  }, [current, codeMode, pane, id, running, live.length])

  // Finish-the-job chips (Dec 6 study fix): next steps read from THIS project's state, ahead of the standing hand-offs —
  // what is still unfinished here, in words. Each is an ask to the same agent (or opens the Publish review sheet).
  const curEntry = current
    ? (pv.previews.find((p) => p.key === current || p.published?.slug === current || p.name === current) ?? pv.previews[0] ?? null)
    : (pv.previews[0] ?? null)
  // The current version, from the one source of truth: the app's saved versions (its git commits — what History lists and
  // what actually goes live). The chat-turn count is the fallback while the previews payload has no count yet, and the
  // registry version (a deploy counter) only when there is nothing else.
  const displayVersion = previewSaved(pv, current) ?? (versions.length > 0 ? versions.length : previewVersion(pv, current)) ?? 0
  const pubState = publishState(curEntry, localRec, displayVersion)
  const isPublished = !!curEntry && pubState.published
  const secFindings = (paneData.security ?? []).reduce((n, r) => n + (r.deps?.items?.length ?? 0) + (r.secrets?.items?.length ?? 0), 0)
  const secAsk = (paneData.security ?? []).map((r) => securitySummary(r)).find((s) => s.ask)?.ask ?? null
  const waitingPlan = questions.some((q) => q.questions.some((x) => x.intent?.kind === 'plan-review'))
  const waitingQuestion = questions.length > 0
  const activelyBuilding = running && !waitingQuestion
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false)
  const pageRoutes = useMemo(() => {
    const out = new Set<string>(['/'])
    for (const f of codeFiles ?? []) {
      const fp = f.path
      const lower = fp.toLowerCase()
      if (lower.endsWith('.html') && !lower.endsWith('/index.html') && lower !== 'index.html') {
        const name = fp.split('/').pop()
        if (name) out.add('/' + name)
      }
      const segments = fp.split('/')
      const pagesIdx = segments.findIndex((seg) => seg === 'pages')
      if (pagesIdx >= 0 && pagesIdx < segments.length - 1) {
        const leaf = segments[segments.length - 1]
        const baseName = leaf.replace(/\.(tsx|jsx|ts|js)$/i, '')
        if (baseName && !baseName.startsWith('_') && !baseName.startsWith('[') && baseName.toLowerCase() !== 'index' && baseName.toLowerCase() !== 'home' && baseName.toLowerCase() !== 'app') {
          const rel = segments.slice(pagesIdx + 1, -1).concat(baseName.toLowerCase()).join('/')
          out.add('/' + rel)
        }
      }
      const appIdx = segments.findIndex((seg) => seg === 'app')
      if (appIdx >= 0 && segments.length > appIdx + 2) {
        const leaf = segments[segments.length - 1].toLowerCase()
        if (leaf === 'page.tsx' || leaf === 'page.jsx' || leaf === 'page.ts' || leaf === 'page.js') {
          const sub = segments.slice(appIdx + 1, -1).filter((seg) => !seg.startsWith('(') && !seg.startsWith('[') && seg !== 'api')
          if (sub.length > 0) out.add('/' + sub.join('/'))
        }
      }
    }
    return Array.from(out)
  }, [codeFiles])
  const refreshPreviewsFromServer = useCallback(async () => {
    try {
      const data = await api<BuilderEvent>(`/api/agent-lab/builder/previews?chat=${encodeURIComponent(id)}`)
      setPv((s) => applyBuilderEvent(s, { ...data, kind: 'previews' }))
    } catch {
      /* non-fatal */
    }
  }, [id, setPv])
  const finishChips: { id: string; label: string; ask?: string; publish?: boolean }[] = []
  if (curEntry && !isPublished) finishChips.push({ id: 'publish', label: 'Review and publish', publish: true })
  if (secFindings && secAsk) finishChips.push({ id: 'security', label: `Fix the ${secFindings} security issue${secFindings === 1 ? '' : 's'}`, ask: secAsk })
  const seoBad = paneData.seo?.bad ?? []
  if (seoBad.length) finishChips.push({ id: 'seo', label: `Fix the ${seoBad.length} SEO issue${seoBad.length === 1 ? '' : 's'}`, ask: `Please fix these search and share problems on my live site, then publish again:\n- ${seoBad.join('\n- ')}` })
  if (paneData.forms !== null && paneData.forms.length === 0 && curEntry) finishChips.push({ id: 'form', label: 'Add a contact / booking form', ask: 'Add a contact / booking form to the site, wired so the submissions land in the Forms tab.' })

  const base = current ? previewBase(current) : null
  const chat = (
    <div className="flex min-h-0 flex-1 flex-col" data-builder="chat">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
        <CustomerThread items={items as never} live={running} />
        <QuestionCards id={id} open={questions} />
        <SelfCheckShots chat={id} running={running} since={lastAskAt} />
        {!running && versions.length ? (
          <div className="flex flex-wrap gap-1.5 pl-9 max-md:hidden" data-builder="next-steps">
            {finishChips.map((c) => (
              <button
                key={c.id}
                type="button"
                className="rounded-full border border-primary/40 bg-primary/5 px-3 py-1 text-xs font-medium hover:bg-primary/10"
                onClick={() => (c.publish ? setPublishOpen(true) : c.ask ? void ask(c.ask) : undefined)}
                data-finish-step={c.id}
              >
                {c.label}
              </button>
            ))}
            {NEXT_STEPS.map((s) => (
              <button key={s.id} type="button" className="rounded-full border border-border px-3 py-1 text-xs hover:bg-muted" onClick={() => void ask(s.ask)} data-next-step={s.id}>
                {s.label}
              </button>
            ))}
          </div>
        ) : null}
        {isMobile && !running && versions.length && base ? (
          <button
            type="button"
            onClick={() => { setPane('preview'); setMobileTab('preview'); setChatSheet(false) }}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left shadow-sm transition active:scale-[0.99]"
            data-builder="version-card"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white">
              <Play className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium text-muted-foreground">Version {displayVersion || versions.length}{isPublished ? ' · Live' : ''}</span>
              <span className="block truncate text-sm font-semibold">{(versions[versions.length - 1]?.request || title).split('\n')[0].slice(0, 80)}</span>
            </span>
            <span className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">Preview</span>
          </button>
        ) : null}
        <div ref={endRef} />
      </div>
      {activelyBuilding && approved ? <ApprovedPlanStrip plan={approved} /> : null}
      <ProgressDock items={items as never} live={activelyBuilding} line={waitingPlan ? null : checkingLine} />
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
        {isMobile && !running && versions.length ? (
          <div className="-mx-2 mb-1.5 flex gap-1.5 overflow-x-auto px-2 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-builder="chips">
            {[...finishChips, ...MOBILE_QUICK, ...NEXT_STEPS.map((x) => ({ id: x.id, label: x.label, ask: x.ask }))].map((c) => (
              <button
                key={c.id}
                type="button"
                className={cn('h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition active:scale-95', 'publish' in c && c.publish ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card')}
                onClick={() => ('publish' in c && c.publish ? setPublishOpen(true) : 'ask' in c && c.ask ? void ask(c.ask) : undefined)}
              >
                {c.label}
              </button>
            ))}
          </div>
        ) : null}
        <QuickEditResult qe={qe} />
        <SelectedChips ve={ve} />
        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-2 focus-within:ring-2 focus-within:ring-primary/40 max-md:rounded-2xl">
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => setFiles((l) => [...l, ...Array.from(e.target.files ?? [])].slice(0, 8))} />
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit()
              }
            }}
            placeholder={
              waitingPlan
                ? 'Review the plan above, or type feedback…'
                : ve.selected.length
                  ? 'Ask about the selected element…'
                  : activelyBuilding
                    ? 'Add a change or say stop…'
                    : 'Ask for a change…'
            }
            className="max-h-40 min-h-[56px] w-full resize-none border-0 bg-transparent px-1 py-1 text-sm shadow-none focus-visible:ring-0 max-md:max-h-36 max-md:text-base"
            data-builder-input="chat"
          />
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 max-md:size-11" aria-label="Attach files" onClick={() => fileInput.current?.click()}>
              <Paperclip className="size-4" />
            </Button>
            <SelectToggle ve={ve} disabled={!current} />
            <SelfCheckToggle on={selfCheck} set={setSelfCheck} />
            {!running ? (
              <Button type="button" variant="ghost" size="sm" role="switch" aria-checked={planNext} aria-label="Plan first" title="Plan this change first: you get an editable plan and a Build button" onClick={() => setPlanNext((v) => !v)} className={cn('h-8 shrink-0 gap-1 px-2 max-md:h-11 max-md:min-w-11', planNext && 'bg-primary/10 text-primary')} data-builder-plan-next={planNext ? 'on' : 'off'}>
                <ListChecks className="size-4" /> <span className="text-xs">Plan first</span>
              </Button>
            ) : null}
            {recording ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive" data-builder="recording">
                <span className="size-1.5 animate-pulse rounded-full bg-destructive" /> Listening…
              </span>
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              {activelyBuilding ? (
                <>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    aria-label="Stop build"
                    title="Stop the current build immediately"
                    onClick={() => void fetch(`/api/agent-lab/conversations/${encodeURIComponent(id)}/stop`, { method: 'POST' })}
                    data-builder-stop
                    className="h-8 gap-1 px-2.5 text-xs"
                  >
                    <Square className="size-3 fill-current" /> Stop
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Send after this run" title="Send after this run (you can still edit or remove it until then)" disabled={!draft.trim()} onClick={() => void later()} data-builder-send="later">
                    <ListPlus className="size-4" />
                  </Button>
                </>
              ) : null}
              {ve.selected.length === 1 && !running ? <QuickEditButton qe={qe} disabled={!draft.trim() || !current} onClick={() => void quick()} /> : null}
              {isMobile ? (
                <VoiceButton disabled={transcribing} busy={transcribing} onRecorded={(f) => void transcribeInto(f)} onRecordingChange={setRecording} stopRef={stopRecordingRef} />
              ) : null}
              <Button type="button" size="icon" aria-label="Send" onClick={() => void submit()} disabled={!draft.trim() && !files.length} data-builder-send="chat" className="size-8 max-md:size-11 max-md:rounded-full">
                <Send className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  const otherPanes = (
    <>
        {pane === 'code' && codeMode ? (
          <CodePanel chat={id} files={codeFiles} running={running} live={live} changes={changes.state} refreshChanges={changes.refresh} onChanged={onCodeChanged} onAskAgent={(t) => void ask(t)} />
        ) : null}
        {pane === 'database' ? <DatabasePane id={id} running={running} onData={onDbData} /> : null}
        {pane === 'seo' ? <SeoPane chat={id} app={currentApp ?? pStatus?.name ?? current} version={previewVersion(pv, current)} running={running} onFix={(t) => void ask(t)} onReport={onSeoReport} /> : null}
        {pane === 'forms' ? <FormsPane chat={id} signal={formsSignal} onData={onFormsData} /> : null}
        {pane === 'secrets' ? <SecretsPane chat={id} app={currentApp ?? pStatus?.name ?? current} running={running} /> : null}
        {pane === 'history' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ProjectMemory chat={id} running={running} />
            <SecurityPanel chat={id} running={running} signal={builderEv?.kind === 'security' ? builderEv : null} onAsk={(t) => void ask(t)} />
            <StepsPanel chat={id} running={running} onRestored={onCodeChanged} />
            <h3 className="px-3 pt-3 text-xs font-medium text-muted-foreground" data-builder="history-teach">History — every version, newest first · restore any of them</h3>
            <HistoryPane id={id} versions={versions} rev={codeRev} running={running} onRestore={(t) => void ask(t)} onRestored={onCodeChanged} />
          </div>
        ) : null}
    </>
  )
  const right = (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-raised" data-builder="right">
      <div className="flex h-11 shrink-0 flex-nowrap items-center gap-1 border-b border-border bg-card px-2" data-builder="right-toolbar">
        <PaneTab active={pane === 'preview'} onClick={() => setPane('preview')} icon={Globe} label="Preview" />
        {codeMode ? <PaneTab active={pane === 'code'} onClick={() => setPane('code')} icon={Code2} label="Code" /> : null}
        <div className="hidden items-center gap-0.5 2xl:flex">
          <PaneTab active={pane === 'database'} onClick={() => setPane('database')} icon={Database} label="Database" count={paneData.dbTables} />
          <PaneTab active={pane === 'secrets'} onClick={() => setPane('secrets')} icon={KeyRound} label="Secrets" />
          <PaneTab active={pane === 'seo'} onClick={() => setPane('seo')} icon={Search} label="SEO" />
          <PaneTab active={pane === 'history'} onClick={() => setPane('history')} icon={History} label="History" />
          <PaneTab active={pane === 'forms'} onClick={() => setPane('forms')} icon={Inbox} label="Forms" count={paneData.forms ? formsTotal(paneData.forms) : null} />
        </div>
        <div className="relative 2xl:hidden">
          <Button
            type="button"
            variant={pane !== 'preview' && pane !== 'code' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-8 gap-1 px-2 text-xs"
            onClick={() => setToolsMenuOpen((o) => !o)}
            aria-expanded={toolsMenuOpen}
            data-builder="tools-menu"
          >
            <MoreHorizontal className="size-4" />
            <span>{pane !== 'preview' && pane !== 'code' ? pane.charAt(0).toUpperCase() + pane.slice(1) : 'Tools'}</span>
            <ChevronDown className="size-3 text-muted-foreground" />
          </Button>
          {toolsMenuOpen ? (
            <div className="absolute left-0 top-9 z-30 flex w-44 flex-col gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-lg" data-builder="tools-dropdown">
              {([
                ['database', Database, 'Database', paneData.dbTables],
                ['secrets', KeyRound, 'Secrets', null],
                ['seo', Search, 'SEO', null],
                ['history', History, 'History', null],
                ['forms', Inbox, 'Forms', paneData.forms ? formsTotal(paneData.forms) : null],
              ] as const).map(([p, Icon, label, count]) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => { setPane(p); setToolsMenuOpen(false) }}
                  className={cn('flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted', pane === p && 'bg-muted font-medium')}
                  data-tool-pane={p}
                >
                  <Icon className="size-3.5 text-muted-foreground" />
                  <span className="flex-1">{label}</span>
                  {count != null ? <span className="rounded bg-background px-1 text-[10px] text-muted-foreground">{count}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {pane === 'preview' ? (
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {previews.length > 1 ? (
              <select className="mr-0.5 h-8 max-w-28 rounded-md border border-border bg-background px-1 text-xs" value={current ?? ''} onChange={(e) => setPicked(e.target.value)} aria-label="Which preview" data-builder="preview-picker">
                {previews.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : null}
            {base ? (
              <select
                className="mr-0.5 h-8 max-w-28 rounded-md border border-border bg-background px-1.5 text-xs"
                value={previewRoute}
                onChange={(e) => setPreviewRoute(e.target.value)}
                aria-label="Switch page route"
                title="Switch page / route"
                data-builder="route-switcher"
              >
                {pageRoutes.map((rt) => (
                  <option key={rt} value={rt}>{rt === '/' ? 'Home (/)' : rt}</option>
                ))}
              </select>
            ) : null}
            <Button type="button" variant={ve.editing ? 'secondary' : 'ghost'} size="sm" aria-label="Edit text in the preview" title="Edit text in the preview" onClick={() => ve.setEditing(!ve.editing)} disabled={!base} data-builder="visual-edit" className="h-8 gap-1 px-2">
              <MousePointerClick className="size-4" /> <span className="max-xl:hidden">Edit text</span>
            </Button>
            <Button type="button" variant={designOpen ? 'secondary' : 'ghost'} size="sm" aria-label="Design" title="Design: colors and fonts" onClick={() => setDesignOpen((o) => !o)} disabled={!base} data-builder="design-toggle" className="h-8 gap-1 px-2">
              <Palette className="size-4" /> <span className="max-xl:hidden">Design</span>
            </Button>
            <DeviceBtn d="desktop" cur={device} set={setDevice} icon={Monitor} label="Desktop" />
            <DeviceBtn d="tablet" cur={device} set={setDevice} icon={Tablet} label="Tablet" />
            <DeviceBtn d="phone" cur={device} set={setDevice} icon={Smartphone} label="Phone (390 px)" />
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Reload preview" onClick={() => setFrameKey((k) => k + 1)} disabled={!base}>
              <RefreshCw className="size-4" />
            </Button>
            {base ? (
              <a href={`${base}/`} target="_blank" rel="noopener" aria-label="Open in a new tab" className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted max-md:size-11">
                <ExternalLink className="size-4" />
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {pane === 'preview' ? (
          <div className="flex h-full min-h-0 flex-col">
            <VisualEditBar
              ve={ve}
              running={running}
              onDiscard={() => setFrameKey((k) => k + 1)}
              onUndo={() => { if (pStatus?.name) void codeAction(id, 'undo', { app: pStatus.name }).then(() => { onCodeChanged(); setFrameKey((k) => k + 1) }).catch(() => null) }}
              onRedo={() => { if (pStatus?.name) void codeAction(id, 'redo', { app: pStatus.name }).then(() => { onCodeChanged(); setFrameKey((k) => k + 1) }).catch(() => null) }}
            />
            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1">
                <PreviewPane base={base} route={previewRoute} device={device} frameKey={frameKey} running={activelyBuilding} waitingPlan={waitingPlan} waitingQuestion={waitingQuestion} building={pv.pending} failedApps={pv.failed} previewErrors={pv.errors} redeploy={pv.redeploy} frameRef={frameRef} query={ve.frameQuery} onStatus={setPStatus} steps={activelyBuilding ? dock.plan : []} line={waitingPlan ? null : (checkingLine ?? (activelyBuilding ? dock.line : null))} editHint={ve.editing} />
              </div>
              {designOpen ? (
                <div className="w-80 shrink-0 overflow-y-auto border-l border-border bg-background max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[60%] max-md:w-full max-md:border-t">
                  <DesignPanel chat={id} app={pStatus?.name ?? null} rev={codeRev} running={running} selected={ve.selected} onLive={(name, value) => postToPreview(frameRef.current, base, { type: 'set-var', name, value }, ve.bridge)} onDirectImageSwap={(selector, url, alt) => postToPreview(frameRef.current, base, { type: 'set-image', selector, url, alt }, ve.bridge)} onSaved={() => { onCodeChanged(); setFrameKey((k) => k + 1) }} onAskAgent={(t) => void ask(t)} />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        {otherPanes}
      </div>
    </div>
  )

  if (isMobile) {
    const kindApp = pStatus?.kind === 'expo'
    const doneBuilding = !running && !!curEntry
    const PANE_LABEL: Record<Pane, string> = { preview: 'Preview', code: 'Code', database: 'Database', secrets: 'Secrets', seo: 'SEO', history: 'History', forms: 'Forms' }
    const openPane = (p: Pane) => {
      if (p === 'code' && !codeMode) setCodeMode(true)
      setPane(p)
      setMobileTab('preview')
      setMoreOpen(false)
    }
    const share = async () => {
      const url = curEntry?.url || (base ? `${base}/` : '')
      if (!url) return
      const nav = navigator as Navigator & { share?: (d: { title?: string; url?: string }) => Promise<void> }
      if (nav.share) await nav.share({ title, url }).catch(() => null)
      else await copyText(url, { success: 'Link copied' })
    }
    const peekLine = running ? (dock.line || checkingLine || 'Building…') : questions.length ? 'The builder has a question for you' : versions.length ? `Version ${displayVersion || versions.length} is ready — ask for a change` : 'Describe a change'
    const mobilePreview = (
      <div className="absolute inset-0 flex flex-col bg-surface-raised" data-builder="m-preview">
        {pane !== 'preview' ? (
          <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-card px-1">
            <button type="button" aria-label="Back to preview" onClick={() => setPane('preview')} className="inline-flex size-11 items-center justify-center rounded-full active:bg-muted">
              <ArrowLeft className="size-5" />
            </button>
            <span className="text-[15px] font-semibold">{PANE_LABEL[pane]}</span>
          </div>
        ) : null}
        <div className="relative min-h-0 flex-1 overflow-auto">
          {pane === 'preview' ? (
            <div className="absolute inset-0 flex flex-col">
              <VisualEditBar
                ve={ve}
                running={running}
                onDiscard={() => setFrameKey((k) => k + 1)}
                onUndo={() => { if (pStatus?.name) void codeAction(id, 'undo', { app: pStatus.name }).then(() => { onCodeChanged(); setFrameKey((k) => k + 1) }).catch(() => null) }}
                onRedo={() => { if (pStatus?.name) void codeAction(id, 'redo', { app: pStatus.name }).then(() => { onCodeChanged(); setFrameKey((k) => k + 1) }).catch(() => null) }}
              />
              {base && (pageRoutes.length > 0 || previews.length > 1) ? (
                <div className="flex shrink-0 items-center gap-1.5 border-b border-border bg-card/95 px-2 py-1.5" data-builder="mobile-preview-bar">
                  {previews.length > 1 ? (
                    <select
                      className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs"
                      value={current ?? ''}
                      onChange={(e) => setPicked(e.target.value)}
                      aria-label="Which preview"
                      data-builder="mobile-preview-picker"
                    >
                      {previews.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  ) : null}
                  <select
                    className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs"
                    value={previewRoute}
                    onChange={(e) => setPreviewRoute(e.target.value)}
                    aria-label="Switch page route"
                    data-builder="mobile-route-switcher"
                  >
                    {pageRoutes.map((rt) => (
                      <option key={rt} value={rt}>{rt === '/' ? 'Home (/)' : rt}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setDesignOpen(true)}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium active:bg-muted"
                    aria-label="Design"
                    data-builder="mobile-design-btn"
                  >
                    <Palette className="size-3.5 text-primary" /> Design
                  </button>
                </div>
              ) : null}
              <div className="relative min-h-0 flex-1">
                <PreviewPane base={base} route={previewRoute} device={device} frameKey={frameKey} running={activelyBuilding} waitingPlan={waitingPlan} waitingQuestion={waitingQuestion} building={pv.pending} failedApps={pv.failed} previewErrors={pv.errors} redeploy={pv.redeploy} frameRef={frameRef} query={ve.frameQuery} onStatus={setPStatus} steps={activelyBuilding ? dock.plan : []} line={activelyBuilding ? (dock.line || checkingLine) : null} mobile={mDevice} />
                {base ? (
                  <>
                    <button type="button" onClick={() => setMobileTab('chat')} className="absolute top-2 left-2 z-20 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background/90 pr-3 pl-2.5 text-xs font-medium shadow-md backdrop-blur active:scale-95" data-builder="back-to-chat">
                      <ArrowLeft className="size-3.5" /> Chat
                    </button>
                    <div className="absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-full border border-border bg-background/90 p-0.5 shadow-md backdrop-blur" data-builder="float-controls">
                      {!kindApp ? (
                        <button type="button" aria-label={mDevice === 'phone' ? 'Show the desktop layout' : 'Show the phone layout'} onClick={() => setMDevice((d) => (d === 'phone' ? 'desktop' : 'phone'))} className="inline-flex size-8 items-center justify-center rounded-full active:bg-muted">
                          {mDevice === 'phone' ? <Monitor className="size-4" /> : <Smartphone className="size-4" />}
                        </button>
                      ) : null}
                      <button type="button" aria-label="Reload preview" onClick={() => setFrameKey((k) => k + 1)} className="inline-flex size-8 items-center justify-center rounded-full active:bg-muted">
                        <RefreshCw className="size-4" />
                      </button>
                      <button type="button" aria-label="Share" onClick={() => void share()} className="inline-flex size-8 items-center justify-center rounded-full active:bg-muted">
                        <Share2 className="size-4" />
                      </button>
                      <a href={`${base}/`} target="_blank" rel="noopener" aria-label="Open in a new tab" className="inline-flex size-8 items-center justify-center rounded-full active:bg-muted max-md:size-11 max-md:min-w-11 max-md:min-h-11">
                        <ExternalLink className="size-4" />
                      </a>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            otherPanes
          )}
        </div>
        {pane === 'preview' ? (
          peekCollapsed ? (
            <button type="button" aria-label="Show the chat bar" onClick={() => setPeekCollapsed(false)} className="absolute right-3 bottom-3 z-20 inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl active:scale-95" data-builder="peek-fab">
              {running ? <span className="absolute top-1 right-1 size-2.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-primary" /> : null}
              <MessageSquare className="size-5" />
            </button>
          ) : (
            <div className="absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-border bg-card/95 shadow-2xl backdrop-blur" data-builder="peek">
              <div
                className="flex touch-none items-center gap-2 px-3 pt-1.5"
                onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY } }}
                onPointerUp={(e) => {
                  const st = swipe.current
                  swipe.current = null
                  if (!st) return
                  const dy = e.clientY - st.y
                  if (dy < -24 || Math.abs(dy) < 6) setChatSheet(true)
                  else if (dy > 24) setPeekCollapsed(true)
                }}
              >
                <span className={cn('size-2 shrink-0 rounded-full', running ? 'animate-pulse bg-emerald-500' : questions.length ? 'bg-amber-500' : 'bg-primary/60')} aria-hidden />
                <span className="min-w-0 flex-1 truncate py-1 text-[13px] text-foreground/90" aria-live="polite" data-builder="peek-line">{peekLine}</span>
                <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <button type="button" aria-label="Hide the chat bar" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={() => setPeekCollapsed(true)} className="-mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-muted">
                  <ChevronDown className="size-4" />
                </button>
              </div>
              <form
                className="flex items-center gap-1.5 p-1.5 pt-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!draft.trim()) return
                  void (running ? later() : submit())
                }}
              >
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={running ? 'Queue a change for after this step…' : 'Ask for a change…'}
                  className="h-11 min-w-0 flex-1 rounded-full bg-muted px-4 text-base outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/40"
                  enterKeyHint="send"
                  data-builder-input="peek"
                />
                <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" aria-label={running ? 'Queue' : 'Send'} disabled={!draft.trim()}>
                  {running ? <ListPlus className="size-4" /> : <Send className="size-4" />}
                </Button>
              </form>
            </div>
          )
        ) : null}
      </div>
    )
    return (
      <div
        className="flex min-h-0 flex-1 flex-col bg-background"
        data-builder="workspace"
        data-project={id}
        data-mobile="1"
        onFocusCapture={(e) => { const t = e.target as HTMLElement; if (t.matches('textarea, input[type=text], input:not([type])')) setTyping(true) }}
        onBlurCapture={() => setTyping(false)}
      >
        <header className="flex h-[52px] shrink-0 items-center gap-0.5 border-b border-border bg-card px-1 pt-[env(safe-area-inset-top)]">
          <Link href="/app/agent-lab/builder" aria-label="All projects" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-muted">
            <ArrowLeft className="size-5" />
          </Link>
          <button type="button" onClick={() => setMoreOpen(true)} className="flex min-w-0 flex-1 flex-col items-start rounded-xl px-1.5 py-1 text-left active:bg-muted" aria-label="Project menu" data-builder="project-menu">
            <span className="flex w-full min-w-0 items-center gap-1">
              <span className="truncate text-[15px] leading-tight font-semibold tracking-[-0.01em]" data-builder="title">{title}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </span>
            <span className="flex w-full min-w-0 items-center gap-1.5 text-xs leading-tight text-muted-foreground">
              <span className={cn('size-1.5 shrink-0 rounded-full', running ? 'animate-pulse bg-emerald-500' : isPublished ? 'bg-emerald-500' : 'bg-muted-foreground/50')} aria-hidden />
              <span className="truncate" data-builder="status">{headerStatus(running, questions.some((q) => q.questions.some((x) => x.intent?.kind === 'plan-review')), questions.length > 0, displayVersion)}</span>
            </span>
          </button>
          {doneBuilding ? (
            <Button type="button" size="sm" className="h-9 shrink-0 gap-1.5 rounded-full bg-brand-gradient px-3.5 text-white max-md:h-11" onClick={() => setPublishOpen(true)} data-builder="publish">
              <Rocket className="size-4" /> {isPublished ? 'Update' : 'Publish'}
            </Button>
          ) : null}
        </header>
        <div
          className="relative flex min-h-0 flex-1 flex-col"
          onTouchStart={(e) => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY } }}
          onTouchEnd={(e) => {
            const st = swipe.current
            swipe.current = null
            const t = e.changedTouches[0]
            if (!st || !t) return
            const dx = t.clientX - st.x
            const dy = t.clientY - st.y
            if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) setMobileTab(dx < 0 ? 'preview' : 'chat')
          }}
        >
          {mobileTab === 'chat' ? chat : mobilePreview}
        </div>
        {/* Thumb-reach switch (Lovable-style): new project · Chat | Preview · more. It steps aside while typing. */}
        <nav className={cn('shrink-0 border-t border-border bg-card/95 px-2 pt-1.5 backdrop-blur', typing ? 'hidden' : 'flex items-center gap-2')} style={{ paddingBottom: 'max(0.375rem, env(safe-area-inset-bottom))' }} data-builder="bottom-bar">
          <Link href="/app/agent-lab/builder" aria-label="New project" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background active:bg-muted">
            <Plus className="size-5" />
          </Link>
          <div role="tablist" aria-label="Chat or preview" className="flex h-11 min-w-0 flex-1 items-center rounded-full bg-muted p-1">
            {(['chat', 'preview'] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={mobileTab === t}
                type="button"
                onClick={() => setMobileTab(t)}
                className={cn('flex h-full flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-all duration-200', mobileTab === t ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}
                data-mtab={t}
              >
                {t === 'chat' ? <MessageSquare className="size-4" /> : <Globe className="size-4" />}
                {t === 'chat' ? 'Chat' : 'Preview'}
                {t === 'preview' && running ? <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-label="Building" /> : null}
              </button>
            ))}
          </div>
          <button type="button" aria-label="More" onClick={() => setMoreOpen(true)} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background active:bg-muted" data-builder="more">
            <MoreHorizontal className="size-5" />
          </button>
        </nav>
        <BottomSheet open={chatSheet} onClose={() => setChatSheet(false)} height="85dvh" title={title} subtitle={running ? 'Building — you can keep talking' : 'Chat with the builder'} bodyClassName="flex flex-col overflow-hidden" testId="builder-chat">
          {chat}
        </BottomSheet>
        <BottomSheet open={publishOpen} onClose={() => setPublishOpen(false)} hideHeader testId="publish">
          <PublishSheet
            inline
            chat={id}
            app={currentApp ?? pStatus?.name ?? current}
            entry={curEntry}
            version={displayVersion}
            pubState={pubState}
            onClose={() => setPublishOpen(false)}
            onAsk={(t) => { setPublishOpen(false); void ask(t) }}
            onPublishAsk={(t) => void ask(t)}
            onPublished={(rec) => { writePublishRecord(id, rec); setLocalRec(rec); void refreshPreviewsFromServer() }}
            onUnpublished={() => { clearPublishRecord(id); setLocalRec(null); void refreshPreviewsFromServer() }}
            goPane={(p) => { setPublishOpen(false); openPane(p) }}
          />
        </BottomSheet>
        <BottomSheet open={designOpen} onClose={() => setDesignOpen(false)} height="75dvh" title="Design & Inspector" testId="builder-design-mobile">
          <div className="overflow-y-auto pb-4">
            <DesignPanel
              chat={id}
              app={pStatus?.name ?? null}
              rev={codeRev}
              running={running}
              selected={ve.selected}
              onLive={(name, value) => postToPreview(frameRef.current, base, { type: 'set-var', name, value }, ve.bridge)}
              onDirectImageSwap={(selector, url, alt) => postToPreview(frameRef.current, base, { type: 'set-image', selector, url, alt }, ve.bridge)}
              onSaved={() => { onCodeChanged(); setFrameKey((k) => k + 1) }}
              onAskAgent={(t) => { setDesignOpen(false); void ask(t) }}
            />
          </div>
        </BottomSheet>
        <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title={title} subtitle={curEntry?.url ? curEntry.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : undefined} testId="builder-more">
          <div className="flex flex-col gap-1 px-3 pb-4">
            <Button type="button" className="mb-2 h-12 w-full gap-2 rounded-xl bg-brand-gradient text-base text-white" disabled={!curEntry} onClick={() => { setMoreOpen(false); setPublishOpen(true) }} data-builder="more-publish">
              <Rocket className="size-5" /> {isPublished ? 'Publish updates' : 'Publish'}
            </Button>
            <button type="button" disabled={!base} onClick={() => { setMoreOpen(false); setMobileTab('preview'); setPane('preview'); setDesignOpen(true) }} className="flex min-h-[52px] items-center gap-3 rounded-xl px-2 text-left text-[15px] font-medium active:bg-muted disabled:opacity-50" data-more-pane="design">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><Palette className="size-[18px]" /></span>
              <span className="flex-1">Design &amp; Inspector</span>
            </button>
            {([
              ['history', History, 'Version history', versions.length ? String(versions.length) : ''],
              ['code', Code2, 'Code & files', codeMode ? 'On' : ''],
              ['database', Database, 'Database', paneData.dbTables != null ? String(paneData.dbTables) : ''],
              ['forms', Inbox, 'Forms', paneData.forms ? String(formsTotal(paneData.forms)) : ''],
              ['seo', Search, 'SEO', ''],
              ['secrets', KeyRound, 'Secrets', ''],
            ] as const).map(([p, Icon, label, detail]) => (
              <button key={p} type="button" onClick={() => openPane(p)} className="flex min-h-[52px] items-center gap-3 rounded-xl px-2 text-left text-[15px] font-medium active:bg-muted" data-more-pane={p}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><Icon className="size-[18px]" /></span>
                <span className="flex-1">{label}</span>
                {detail ? <span className="text-sm text-muted-foreground">{detail}</span> : null}
              </button>
            ))}
            <button type="button" disabled={!base} onClick={() => { setMoreOpen(false); setMobileTab('preview'); setPane('preview'); ve.setEditing(!ve.editing) }} className="flex min-h-[52px] items-center gap-3 rounded-xl px-2 text-left text-[15px] font-medium active:bg-muted disabled:opacity-50">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><MousePointerClick className="size-[18px]" /></span>
              <span className="flex-1">{ve.editing ? 'Stop editing text' : 'Edit text in the preview'}</span>
            </button>
            <button type="button" disabled={!base} onClick={() => { setMoreOpen(false); void share() }} className="flex min-h-[52px] items-center gap-3 rounded-xl px-2 text-left text-[15px] font-medium active:bg-muted disabled:opacity-50">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><Share2 className="size-[18px]" /></span>
              <span className="flex-1">Share link</span>
            </button>
          </div>
        </BottomSheet>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-builder="workspace" data-project={id}>
      <header className="relative flex items-center gap-2.5 border-b border-border bg-card px-3 py-2">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-px bg-brand-gradient opacity-60" />
        <Link href="/app/agent-lab/builder" aria-label="All projects" className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors duration-300 hover:bg-muted hover:text-foreground">
          <ArrowLeft className="size-4" />
        </Link>
        <GradientIcon icon={Globe} size="sm" className="max-sm:hidden" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="truncate text-[15px] font-semibold tracking-[-0.01em]" data-builder="title">{title}</div>
            {SHOW_PHASE2_NAV_SURFACES ? (
              <Link
                href={`/app/agent-lab?handoff=${encodeURIComponent(id)}&project=${encodeURIComponent(title)}`}
                className="hidden items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary md:inline-flex"
                title="Design approved? Hand off backend, forms, database & APIs to your main Agent"
                data-builder="handoff-agent"
              >
                <Bot className="size-3 text-primary" /> Hand off backend to Agent
              </Link>
            ) : null}
          </div>
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
            {running && !questions.length ? <Loader2 className="size-3 animate-spin" /> : null}
            <span data-builder="status">{headerStatus(running, questions.some((q) => q.questions.some((x) => x.intent?.kind === 'plan-review')), questions.length > 0, displayVersion)}</span>
            {curEntry?.url ? (
              <a href={curEntry.url} target="_blank" rel="noopener" className="hidden min-w-0 truncate text-primary hover:underline lg:inline" data-builder="live-address">
                · {curEntry.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
              </a>
            ) : null}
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
          {publishOpen && !isMobile ? (
            <PublishSheet
              chat={id}
              app={currentApp ?? pStatus?.name ?? current}
              entry={curEntry}
              version={displayVersion}
              pubState={pubState}
              onClose={() => setPublishOpen(false)}
              onAsk={(t) => {
                setPublishOpen(false)
                void ask(t)
              }}
              onPublishAsk={(t) => void ask(t)}
              onPublished={(rec) => {
                writePublishRecord(id, rec)
                setLocalRec(rec)
                void refreshPreviewsFromServer()
              }}
              onUnpublished={() => {
                clearPublishRecord(id)
                setLocalRec(null)
                void refreshPreviewsFromServer()
              }}
              goPane={(p) => {
                setPane(p)
                setMobileTab('preview')
                setPublishOpen(false)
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

function PaneTab({ active, onClick, icon: Icon, label, count }: { active: boolean; onClick: () => void; icon: typeof Globe; label: string; count?: number | null }) {
  return (
    <button type="button" onClick={onClick} className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors duration-300', active ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')} data-pane={label.toLowerCase()}>
      <Icon className="size-3.5" /> <span className="max-sm:hidden">{label}</span>
      {count != null ? <span className="rounded bg-muted px-1 text-[10px] font-medium tabular-nums text-muted-foreground">{count}</span> : null}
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

function PreviewPane({ base, route = '/', device, frameKey, running, waitingPlan = false, waitingQuestion = false, building = [], failedApps = [], previewErrors = {}, redeploy = null, frameRef, query = '', onStatus, steps = [], line = null, editHint = false, mobile }: { base: string | null; route?: string; device: Device; frameKey: number; running: boolean; waitingPlan?: boolean; waitingQuestion?: boolean; building?: string[]; failedApps?: string[]; previewErrors?: Record<string, string>; redeploy?: PreviewState['redeploy']; frameRef?: Ref<HTMLIFrameElement>; query?: string; onStatus?: (s: PreviewStatus | null) => void; steps?: PlanStep[]; line?: string | null; editHint?: boolean; mobile?: 'phone' | 'desktop' }) {
  const [kind, setKind] = useState<string | null>(null)
  const [srvStatus, setSrvStatus] = useState<'running' | 'starting' | 'error'>('running')
  const [retryTick, setRetryTick] = useState(0)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [mobile, base, device])
  useEffect(() => {
    if (!base) return
    let live = true
    fetch(`${base}/__preview/status`, { cache: 'no-store' })
      .then(async (r) => {
        if (!live) return
        if (r.status === 503 || r.status === 502) {
          setSrvStatus('error')
          return
        }
        const j = (r.ok ? await r.json().catch(() => null) : null) as { kind?: string; name?: string; version?: number; status?: string } | null
        if (!live) return
        setKind(j?.kind ?? 'static')
        if (j?.status === 'starting' || j?.status === 'sleeping') setSrvStatus('starting')
        else setSrvStatus('running')
        onStatus?.(j?.name ? { name: j.name, kind: j.kind ?? 'static', version: j.version } : null)
      })
      .catch(() => { if (live) setKind('static') })
    return () => {
      live = false
    }
  }, [base, frameKey, retryTick, onStatus])
  const errorEntries = Object.entries(previewErrors).filter(([, msg]) => typeof msg === 'string' && msg.trim().length > 0)
  if (!base) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground" data-builder="preview-empty" data-waiting-plan={waitingPlan ? '1' : '0'}>
        {waitingPlan ? (
          <ListChecks className="size-6 text-primary" />
        ) : running ? (
          <Loader2 className="size-6 animate-spin text-primary" />
        ) : (
          <Globe className="size-6" />
        )}
        <p className="max-w-sm">
          {waitingPlan
            ? 'Review and approve your plan on the left — your live preview will appear here as soon as you click Build.'
            : waitingQuestion
              ? 'Answer the builder’s question on the left to continue.'
              : failedApps.length
                ? 'The first version is built but could not be put online yet. The builder is checking it and will share the link.'
                : building.length
                  ? 'Putting your first version online…'
                  : running
                    ? 'Building your project… the live preview appears here as soon as the first version is up.'
                    : 'Your live preview will appear here.'}
        </p>
        {errorEntries.length > 0 ? (
          <div className="mt-1 w-full max-w-md rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-left text-xs text-destructive" data-builder="preview-error-list">
            {errorEntries.map(([k, msg]) => (
              <p key={k} className="truncate"><span className="font-medium">{k}:</span> {msg}</p>
            ))}
          </div>
        ) : null}
        {running && steps.length ? (
          <div className="w-full max-w-sm text-left" data-builder="preview-checklist">
            <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {steps.map((s, i) => (
                <li key={`${i}-${s.text}`} className={cn('flex items-start gap-2 rounded-md px-2 py-0.5 text-xs leading-snug', s.status === 'active' && 'bg-primary/10 font-medium text-foreground', s.status === 'done' && 'text-muted-foreground', s.status === 'pending' && 'text-muted-foreground/80')}>
                  <span className="mt-[3px] shrink-0">
                    {s.status === 'done' ? <Check className="size-3 text-primary" aria-label="Done" /> : s.status === 'active' ? <Loader2 className="size-3 animate-spin text-primary" aria-label="Working on this now" /> : <span className="block size-3 rounded-full border border-current opacity-50" aria-label="Not started yet" />}
                  </span>
                  <span className="min-w-0">{s.text}</span>
                </li>
              ))}
            </ul>
            {line ? <p className="mt-2 px-2 text-xs text-foreground" aria-live="polite">{line}…</p> : null}
          </div>
        ) : null}
      </div>
    )
  }
  const phoneApp = kind === 'expo'
  if (mobile) {
    // On a phone the user's own screen is the phone: the app renders edge to edge (no mockup frame); a website shows its
    // phone layout full width, or its desktop layout (1280 px) scaled down to fit.
    const cleanMobileRoute = route && route !== '/' ? route.replace(/^\/+/, '') : ''
    const msrc = phoneApp ? `${base}/` : `${base}/${cleanMobileRoute}${query}`
    const desk = !phoneApp && mobile === 'desktop'
    const scale = desk && box ? box.w / 1280 : 1
    return (
      <div ref={boxRef} className="relative h-full w-full overflow-hidden bg-white" data-builder="preview" data-device={desk ? 'desktop' : 'phone'} data-edge="1">
        {redeploy && redeploy.state !== 'done' ? (
          <div className={cn('absolute inset-x-3 top-14 z-10 rounded-xl border px-3 py-2 text-center text-xs shadow-sm', redeploy.state === 'failed' ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-border bg-background/95 text-muted-foreground')} data-builder="redeploy" data-state={redeploy.state}>
            {redeploy.state === 'failed' ? 'Your change is saved, but the live preview could not be updated. Ask the agent to fix it.' : 'Updating the live preview…'}
          </div>
        ) : null}
        <iframe
          key={`${base}-${frameKey}-${query ? 'edit' : 'view'}-${desk ? 'd' : 'm'}`}
          ref={frameRef}
          src={msrc}
          title="Live preview"
          style={desk ? { width: 1280, height: box ? box.h / scale : '100%', transform: `scale(${scale})`, transformOrigin: '0 0' } : undefined}
          className={cn('border-0 bg-white', desk ? 'absolute top-0 left-0' : 'h-full w-full')}
          allow="fullscreen; autoplay; clipboard-write; gamepad; xr-spatial-tracking"
        />
      </div>
    )
  }
  const width = phoneApp ? null : DEVICE_WIDTH[device]
  const cleanRoute = route && route !== '/' ? route.replace(/^\/+/, '') : ''
  const src = phoneApp ? `${base}/__preview/phone` : `${base}/${cleanRoute}${query}`
  const availW = box ? Math.max(280, box.w - 24) : null
  // FE-10: Ensure Tablet preset is always strictly narrower visually than Desktop (and Phone strictly narrower than Tablet)
  const maxVisualW = device === 'tablet' && availW ? Math.min(768, Math.max(320, Math.floor(availW * 0.82))) : device === 'phone' && availW ? Math.min(390, Math.max(260, Math.floor(availW * 0.68))) : availW
  const needsScale = !!(width && maxVisualW && width > maxVisualW)
  const scale = needsScale && width && maxVisualW ? Math.max(0.42, maxVisualW / width) : 1
  const visualW = width ? Math.round(width * scale) : null
  return (
    <div ref={boxRef} className="relative flex h-full justify-center overflow-auto p-0 md:p-3" data-builder="preview" data-device={device}>
      {srvStatus !== 'running' ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/95 p-6 text-center backdrop-blur-xs" data-builder="preview-waking" data-state={srvStatus}>
          {srvStatus === 'starting' ? (
            <>
              <Loader2 className="size-7 animate-spin text-primary" />
              <div className="text-sm font-medium text-foreground">Starting your app…</div>
              <p className="max-w-xs text-xs text-muted-foreground">Waking your live sandbox. This usually takes a few seconds.</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setRetryTick((t) => t + 1)}>Check status</Button>
            </>
          ) : (
            <>
              <Globe className="size-7 text-destructive" />
              <div className="text-sm font-medium text-foreground">Preview sandbox temporarily busy</div>
              <p className="max-w-xs text-xs text-muted-foreground">Your app preview returned 503 while waking. Click retry to reconnect.</p>
              <Button type="button" size="sm" onClick={() => { setSrvStatus('starting'); setRetryTick((t) => t + 1) }}>Retry preview</Button>
            </>
          )}
        </div>
      ) : null}
      {editHint ? (
        <div className="absolute left-1/2 top-4 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-primary/30 bg-background/95 px-3 py-1 text-xs font-medium shadow-sm" data-builder="edit-hint">
          Click any text to change it — changes save as a new version.
        </div>
      ) : null}
      {redeploy && redeploy.state !== 'done' ? (
        <div className={cn('absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-full border px-3 py-1 text-xs shadow-sm', redeploy.state === 'failed' ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-border bg-background text-muted-foreground')} data-builder="redeploy" data-state={redeploy.state} title={redeploy.error ?? undefined}>
          {redeploy.state === 'failed' ? 'Your change is saved, but the live preview could not be updated. Ask the agent to fix it.' : 'Updating the live preview…'}
        </div>
      ) : null}
      {errorEntries.length > 0 ? (
        <div className="absolute right-3 bottom-3 z-20 max-w-sm rounded-lg border border-destructive/30 bg-background/95 px-3 py-2 text-xs text-destructive shadow-md backdrop-blur" data-builder="preview-error-banner">
          <div className="font-medium">Preview issue</div>
          {errorEntries.slice(0, 2).map(([k, msg]) => (
            <p key={k} className="mt-0.5 line-clamp-2 text-[11px]">{msg}</p>
          ))}
        </div>
      ) : null}
      {visualW && needsScale ? (
        <div style={{ width: visualW }} className="relative h-full min-h-[480px] shrink-0 overflow-hidden rounded-xl border border-border bg-white shadow-sm" data-builder="preview-frame-wrap">
          <iframe
            key={`${base}-${cleanRoute}-${frameKey}-${retryTick}-${query ? 'edit' : 'view'}`}
            ref={frameRef}
            src={src}
            title="Live preview"
            onLoad={() => setSrvStatus('running')}
            style={{ width: width!, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: 'top left' }}
            className="border-0 bg-white"
            allow="fullscreen; autoplay; clipboard-write; gamepad; xr-spatial-tracking"
          />
        </div>
      ) : (
        <iframe
          key={`${base}-${cleanRoute}-${frameKey}-${retryTick}-${query ? 'edit' : 'view'}`}
          ref={frameRef}
          src={src}
          title="Live preview"
          onLoad={() => setSrvStatus('running')}
          style={width ? { width } : undefined}
          className={cn('h-full min-h-[480px] shrink-0 border-0 bg-white', width ? 'rounded-xl border border-border shadow-sm' : 'w-full md:rounded-lg md:border md:border-border')}
          allow="fullscreen; autoplay; clipboard-write; gamepad; xr-spatial-tracking"
        />
      )}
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

function DatabasePane({ id, running, onData }: { id: string; running: boolean; onData?: (tables: number) => void }) {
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
  useEffect(() => {
    if (dbs) onData?.(tables.length)
  }, [dbs, tables, onData])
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
    <div className="flex h-full min-h-0 flex-col" data-builder="database">
      <div className="border-b border-border bg-background px-3 py-2">
        <div className="text-sm font-medium">Database</div>
        <p className="text-xs text-muted-foreground" data-builder="database-teach">The tables your site stores data in · {tables.length} table{tables.length === 1 ? '' : 's'}</p>
      </div>
      <div className="flex min-h-0 flex-1">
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
      <Button type="button" size="sm" variant="outline" className="max-md:h-11 max-md:min-h-11" onClick={() => void go()} disabled={busy} data-builder="download-code">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download code (.zip)
      </Button>
      {err ? <p className="text-xs text-destructive" data-builder="download-error">{err}</p> : null}
    </>
  )
}

/** One row of the Publish checklist: a check the customer can jump to, with its state in words. */
function PublishCheckRow({ icon: Icon, label, state, tone, onClick }: { icon: typeof Search; label: string; state: string; tone?: 'ok' | 'warn' | 'muted'; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 px-2.5 py-2 text-left transition-colors duration-300 hover:bg-muted/60">
      <Icon className={cn('size-4 shrink-0', tone === 'warn' ? 'text-amber-600' : tone === 'ok' ? 'text-emerald-600' : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{state}</span>
      </span>
    </button>
  )
}

/**
 * Publish as a review step (Dec 6 study fix; Lovable's address confirm + Bolt's "not published yet" and security flag):
 * the state in words, the exact public address — editable until first publish, probed for availability against the gateway
 * itself — a checklist from the page's own payloads (SEO, security, forms, version), and ONE primary Publish button.
 * A failed security check is the only blocker, flagged in words above the button. Domain / export / GitHub are demoted
 * below a ruled "Other ways to share this project" group so Publish is unmistakably the main act.
 */
function PublishSheet({ chat, app, entry, version, pubState, onClose, onAsk, onPublishAsk, onPublished, onUnpublished, goPane, inline = false }: {
  inline?: boolean
  chat: string
  app: string | null
  entry: PreviewEntry | null
  version: number
  pubState: { published: boolean; at: number | null }
  onClose: () => void
  onAsk: (t: string) => void
  onPublishAsk: (t: string) => void
  onPublished: (r: PublishRecord) => void
  onUnpublished?: () => void
  goPane: (p: Pane) => void
}) {
  const currentSlug = entry?.published?.slug || (entry && !/^p[a-z2-7]{20}$/.test(entry.key) ? entry.key : null)
  const published = pubState.published
  const [slug, setSlug] = useState(() => currentSlug ?? slugifyName(app ?? entry?.name ?? ''))
  const [slugState, setSlugState] = useState<'idle' | 'invalid' | 'checking' | 'free' | 'taken' | 'current'>('idle')
  const [sent, setSent] = useState(false)
  const [copied, setCopied] = useState(false)
  const [publishErr, setPublishErr] = useState<string | null>(null)
  const [unpublishConfirm, setUnpublishConfirm] = useState(false)
  const [unpublishing, setUnpublishing] = useState(false)
  const [unpublishDone, setUnpublishDone] = useState(false)
  const [domainOpen, setDomainOpen] = useState(false)
  const [customDomain, setCustomDomain] = useState('')
  const [domainNote, setDomainNote] = useState<string | null>(null)
  const [checks, setChecks] = useState<{ seo: SeoReport | null; seoDone: boolean; security: SecurityResult[] | null; secDone: boolean; forms: FormApp[] | null }>({ seo: null, seoDone: false, security: null, secDone: false, forms: null })

  // The checklist's payloads: the same endpoints the panes read (the SEO check runs here, exactly as it does when its pane opens).
  useEffect(() => {
    let on = true
    if (app) {
      fetch('/api/agent-lab/builder/seo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, app }) })
        .then(async (r) => {
          const d = (await r.json().catch(() => ({}))) as Partial<SeoReport>
          return r.ok ? ({ url: d.url ?? '', ok: d.ok ?? [], warn: d.warn ?? [], bad: d.bad ?? [] } as SeoReport) : null
        })
        .catch(() => null)
        .then((rep) => on && setChecks((c) => ({ ...c, seo: rep, seoDone: true })))
    } else {
      setChecks((c) => ({ ...c, seoDone: true }))
    }
    fetch(`/api/agent-lab/builder/security?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { apps?: SecurityResult[] }
        return r.ok ? (d.apps ?? []) : null
      })
      .catch(() => null)
      .then((apps) => on && setChecks((c) => ({ ...c, security: apps, secDone: true })))
    fetch(`/api/agent-lab/builder/forms?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { apps?: FormApp[] }
        return r.ok ? (d.apps ?? []) : null
      })
      .catch(() => null)
      .then((apps) => on && setChecks((c) => ({ ...c, forms: apps })))
    return () => {
      on = false
    }
  }, [chat, app])

  // Availability of the typed subdomain, probed against the gateway itself: its status route answers for a registered slug.
  useEffect(() => {
    if (published) return
    const s = slug.trim()
    if (currentSlug && s === currentSlug) {
      setSlugState('current')
      return
    }
    if (!s) {
      setSlugState('idle')
      return
    }
    if (s.length < 3 || !SLUG_OK.test(s)) {
      setSlugState('invalid')
      return
    }
    setSlugState('checking')
    let on = true
    const ctl = new AbortController()
    const give = setTimeout(() => ctl.abort(), 5000)
    const t = setTimeout(() => {
      fetch(`https://${s}.${SITES_DOMAIN}/__preview/status`, { cache: 'no-store', signal: ctl.signal })
        .then((r) => on && setSlugState(r.ok ? 'taken' : 'free'))
        .catch(() => on && setSlugState('free'))
    }, 600)
    return () => {
      on = false
      clearTimeout(t)
      clearTimeout(give)
      ctl.abort()
    }
  }, [slug, currentSlug, published])

  const findings = (checks.security ?? []).reduce((n, r) => n + (r.deps?.items?.length ?? 0) + (r.secrets?.items?.length ?? 0), 0)
  const secAsk = (checks.security ?? []).map((r) => securitySummary(r)).find((s) => s.ask)?.ask ?? null
  const secBlocked = checks.secDone && findings > 0
  const liveSlug = slug || currentSlug || ''
  const liveUrl = liveSlug ? `https://${liveSlug}.${SITES_DOMAIN}/` : ''
  const [publishingNow, setPublishingNow] = useState(false)
  const canPublish = (!!entry || version > 0) && !secBlocked && !publishingNow && slugState !== 'invalid' && slugState !== 'taken' && slugState !== 'checking'
  const doPublish = async () => {
    setPublishingNow(true)
    setPublishErr(null)
    setUnpublishDone(false)
    try {
      const r = await fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, action: 'publish', app: app ?? undefined, slug: liveSlug || undefined }),
      })
      const data = (await r.json().catch(() => null)) as {
        ok?: boolean
        published?: boolean
        liveOk?: boolean
        error?: string
        preview?: { published?: { slug?: string | null; at?: string | null } | null } | null
      } | null
      if (!r.ok || !data?.ok) {
        setPublishErr(data?.error || 'Could not publish right now. Make sure a working preview is built and try again.')
        return
      }
      if (data.liveOk !== true) {
        setPublishErr('Your site was saved, but the live address did not verify yet. Wait a moment and try publishing again.')
        return
      }
      if (data.published || data.preview?.published?.at) {
        const finalSlug = data.preview?.published?.slug || liveSlug
        if (finalSlug && finalSlug !== slug) setSlug(finalSlug)
        onPublished({ version: Math.max(1, version), at: Date.now(), slug: finalSlug })
        setSent(true)
        return
      }
      setPublishErr('Could not confirm the live publish status. Please try again.')
    } catch {
      setPublishErr('Could not reach the publishing service. Please try again in a moment.')
    } finally {
      setPublishingNow(false)
    }
  }
  const doUnpublish = async () => {
    setUnpublishing(true)
    setPublishErr(null)
    try {
      const r = await fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, action: 'unpublish', app: app ?? undefined, slug: currentSlug || liveSlug || undefined }),
      })
      const data = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (!r.ok || !data?.ok) {
        setPublishErr(data?.error || 'Could not unpublish right now. Please try again.')
        return
      }
      setUnpublishConfirm(false)
      setUnpublishDone(true)
      onUnpublished?.()
    } catch {
      setPublishErr('Could not reach the publishing service. Please try again.')
    } finally {
      setUnpublishing(false)
    }
  }
  const domainClean = customDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const domainValid = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domainClean)
  const connectCustomDomain = () => {
    if (!domainValid) {
      setDomainNote('Enter a valid domain like www.yourdomain.com.')
      return
    }
    setDomainNote(`DNS instructions ready for ${domainClean}. Add the CNAME record above at your registrar, then click Verify.`)
    onPublishAsk(`Connect custom domain ${domainClean} to this project's published preview (${liveSlug || 'current preview'}) using preview --domain ${domainClean} and confirm TLS is active.`)
  }
  const copy = async () => {
    // R-CLIP: shared helper says "Could not copy" instead of staying silent when the browser refuses.
    if (await copyText(liveUrl, { success: 'Link copied' })) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (sent) {
    return (
      <div className={inline ? 'px-4 pt-1 pb-5 text-sm' : 'absolute right-0 top-10 z-30 w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-3 text-sm shadow-lg'} data-builder="publish-menu" data-publish-state="sent">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-medium">Publishing…</span>
          <button type="button" aria-label="Close" onClick={onClose} className="inline-flex items-center justify-center max-md:size-11 max-md:min-h-11 max-md:min-w-11"><X className="size-4" /></button>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          The agent is putting Version {version} live at this address and keeping it always on. It confirms in the chat when it is done — the link works as soon as it is live.
        </p>
        {liveUrl ? (
          <div className="mt-2 flex items-center gap-1 rounded-md bg-muted px-2 py-1.5">
            <a href={liveUrl} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-xs text-primary underline-offset-2 hover:underline">{liveUrl.replace(/^https?:\/\//, '')}</a>
            <button type="button" onClick={() => void copy()} className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs hover:bg-background max-md:min-h-11 max-md:min-w-11" data-publish-copy>
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />} {copied ? 'Copied' : 'Copy'}
            </button>
            <a href={liveUrl} target="_blank" rel="noopener" aria-label="Open the live site" className="shrink-0 rounded p-1 hover:bg-background max-md:inline-flex max-md:size-11 max-md:items-center max-md:justify-center"><ExternalLink className="size-3.5" /></a>
          </div>
        ) : null}
        <Button type="button" size="sm" className="mt-3 max-md:h-11 max-md:min-h-11" onClick={onClose}>Done</Button>
      </div>
    )
  }

  return (
    <div className={inline ? 'px-4 pt-1 pb-5 text-sm' : 'absolute right-0 top-10 z-30 w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-3 text-sm shadow-lg'} data-builder="publish-menu" data-publish-state={published ? 'live' : 'review'}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">Publish</span>
        <button type="button" aria-label="Close" onClick={onClose} className="inline-flex items-center justify-center max-md:size-11 max-md:min-h-11 max-md:min-w-11"><X className="size-4" /></button>
      </div>
      <p className="text-[13px] font-medium" data-publish-status>
        {published ? `Live · Version ${version} · published ${when(pubState.at != null ? new Date(pubState.at).toISOString() : null)}` : 'Not published yet'}
      </p>
      {published && (currentSlug || slug) ? (
        <a
          href={`https://${currentSlug || slug}.${SITES_DOMAIN}/`}
          target="_blank"
          rel="noreferrer"
          data-publish-live-url
          className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <span>https://{currentSlug || slug}.{SITES_DOMAIN}/</span>
          <ExternalLink className="size-3" />
        </a>
      ) : null}
      {!published && entry ? (
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">The preview is reachable at the address below, but it sleeps when idle. Publishing keeps it always on at this address.</p>
      ) : null}
      {!entry ? (
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">There is no live version yet — ask the agent for a first version, then publish it here.</p>
      ) : null}
      <div className="mt-3">
        <label className="text-xs font-medium" htmlFor="al-publish-slug">Your website URL</label>
        <div className="mt-1 flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-primary/40 max-md:min-h-11" data-publish-slug-wrap>
          <input
            id="al-publish-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            readOnly={published}
            placeholder="your-site"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none max-md:min-h-11 max-md:h-11"
            data-publish-slug
          />
          <span className="shrink-0 text-[13px] text-muted-foreground">.{SITES_DOMAIN}</span>
          {slugState === 'free' || slugState === 'current' ? <Check className="size-4 shrink-0 text-emerald-600" aria-label="Available" /> : null}
          {slugState === 'checking' ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" /> : null}
        </div>
        <p className="mt-1 text-xs text-muted-foreground" data-publish-slug-note>
          {published
            ? "This is your site's address now. Renaming would move it to a new address — and the old one would stop working."
            : slugState === 'taken'
              ? 'That address is already in use — try another.'
              : slugState === 'invalid'
                ? 'Lowercase letters, numbers and dashes, 3–63 characters.'
                : slugState === 'free'
                  ? 'Looks available.'
                  : slugState === 'current'
                    ? "Your site's current address."
                    : ''}
        </p>
        {entry && !currentSlug ? <p className="mt-1 truncate text-xs text-muted-foreground">Current preview: {previewBase(entry.key)}</p> : null}
      </div>
      <div className="mt-3">
        <div className="mb-1 text-xs font-medium text-muted-foreground">Before you publish</div>
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
          <PublishCheckRow
            icon={Search}
            label="Search and share"
            state={!checks.seoDone ? 'Checking…' : checks.seo ? (checks.seo.bad.length ? `${checks.seo.bad.length} to fix · ${checks.seo.warn.length} suggestion${checks.seo.warn.length === 1 ? '' : 's'}` : 'Everything required is in place') : 'The check could not run'}
            tone={checks.seo?.bad.length ? 'warn' : checks.seo ? 'ok' : 'muted'}
            onClick={() => goPane('seo')}
          />
          <PublishCheckRow
            icon={ShieldCheck}
            label="Security"
            state={!checks.secDone ? 'Checking…' : checks.security === null ? 'The check could not run' : findings ? `${findings} issue${findings === 1 ? '' : 's'} found in this version` : 'No known problems in this version'}
            tone={findings ? 'warn' : checks.security ? 'ok' : 'muted'}
            onClick={() => goPane('history')}
          />
          <PublishCheckRow
            icon={Inbox}
            label="Forms"
            state={checks.forms === null ? 'Checking…' : checks.forms.length ? `Submissions land in the Forms tab · ${formsTotal(checks.forms)} so far` : 'No submissions yet — forms on the site land in the Forms tab'}
            tone={checks.forms?.length ? 'ok' : 'muted'}
            onClick={() => goPane('forms')}
          />
          <PublishCheckRow icon={History} label="Version" state={version ? `Your current version (Version ${version}) is what goes live` : 'No version yet'} tone="muted" onClick={() => goPane('history')} />
        </div>
      </div>
      {secBlocked ? (
        <div className="mt-3 rounded-md bg-amber-500/10 px-2.5 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-400" data-publish-secflag>
          ⚠ {findings} security issue{findings === 1 ? '' : 's'} detected — review security before publishing.
          {secAsk ? (
            <button type="button" className="ml-1 font-medium underline underline-offset-2" onClick={() => onAsk(secAsk)}>Ask the agent to fix</button>
          ) : null}
        </div>
      ) : null}
      {publishErr ? (
        <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-xs text-destructive" data-publish-error>
          {publishErr}
        </div>
      ) : null}
      {unpublishDone ? (
        <div className="mt-3 rounded-md border border-border bg-muted/50 px-2.5 py-2 text-xs text-foreground" data-unpublish-done>
          Unpublished — this site is no longer marked live.
        </div>
      ) : null}
      <div className="mt-3 flex flex-col gap-2">
        <Button type="button" className={cn('w-full bg-brand-gradient text-white hover:opacity-90', inline && 'h-12 text-base')} disabled={!canPublish} onClick={() => void doPublish()} data-publish-go>
          {publishingNow ? <Loader2 className="size-4 animate-spin" /> : <Rocket className="size-4" />} {publishingNow ? 'Publishing…' : published ? 'Publish updates' : 'Publish'}
        </Button>
        {published ? (
          unpublishConfirm ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs" data-unpublish-confirm>
              <span className="flex-1 text-destructive">Take this site offline?</span>
              <Button type="button" size="sm" variant="destructive" className="h-7 px-2.5 text-xs max-md:h-11 max-md:min-h-11" disabled={unpublishing} onClick={() => void doUnpublish()} data-unpublish-confirm-go>
                {unpublishing ? <Loader2 className="size-3 animate-spin" /> : 'Unpublish'}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs max-md:h-11 max-md:min-h-11" disabled={unpublishing} onClick={() => setUnpublishConfirm(false)}>Cancel</Button>
            </div>
          ) : (
            <Button type="button" size="sm" variant="outline" className="w-full text-destructive hover:bg-destructive/5 hover:text-destructive max-md:h-11 max-md:min-h-11" onClick={() => setUnpublishConfirm(true)} data-publish-unpublish>
              Unpublish site
            </Button>
          )
        ) : null}
      </div>
      <div className="mt-3 border-t border-border pt-2.5">
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">Other ways to share this project</div>
        <div className="flex flex-col gap-1.5">
          <Button type="button" size="sm" variant="outline" className="max-md:h-11 max-md:min-h-11" onClick={() => setDomainOpen((v) => !v)} data-builder="custom-domain-toggle">
            <Globe className="size-4" /> Connect my own domain
          </Button>
          {domainOpen ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs" data-builder="custom-domain-panel">
              <label className="block font-medium text-foreground" htmlFor="al-custom-domain">Custom domain</label>
              <div className="flex gap-1.5">
                <input
                  id="al-custom-domain"
                  type="text"
                  value={customDomain}
                  onChange={(e) => { setCustomDomain(e.target.value); setDomainNote(null) }}
                  placeholder="www.yourdomain.com"
                  className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs max-md:h-11 max-md:min-h-11"
                  data-custom-domain-input
                />
                <Button type="button" size="sm" className="h-8 px-2.5 text-xs max-md:h-11 max-md:min-h-11" disabled={!domainClean} onClick={connectCustomDomain} data-custom-domain-connect>
                  Connect
                </Button>
              </div>
              <div className="space-y-1 rounded-md border border-border bg-background p-2 text-[11px] text-muted-foreground">
                <div className="font-medium text-foreground">DNS setup at your registrar</div>
                <div className="flex items-center justify-between gap-2">
                  <span>Type: <strong className="text-foreground">CNAME</strong> · Target: <code className="text-foreground">{liveSlug || 'your-site'}.{SITES_DOMAIN}</code></span>
                  <button type="button" className="inline-flex shrink-0 items-center justify-center text-primary hover:underline max-md:min-h-11 max-md:min-w-11" onClick={() => void copyText(`${liveSlug || 'your-site'}.${SITES_DOMAIN}`, { success: 'CNAME target copied' })}>Copy</button>
                </div>
                <p>SSL/TLS activates automatically once DNS propagates.</p>
              </div>
              {domainNote ? <p className="text-[11px] text-foreground" data-custom-domain-note>{domainNote}</p> : null}
            </div>
          ) : null}
          <Button type="button" size="sm" variant="outline" className="max-md:h-11 max-md:min-h-11" onClick={() => onAsk(PUBLISH_ASKS.export)}><ExternalLink className="size-4" /> Use my own hosting (export)</Button>
          {app ? <DownloadCode chat={chat} app={app} /> : null}
          <Button type="button" size="sm" variant="outline" className="max-md:h-11 max-md:min-h-11" onClick={() => onAsk(PUBLISH_ASKS.github)} data-builder="github"><GitBranch className="size-4" /> Put the code on my GitHub</Button>
        </div>
      </div>
      
    </div>
  )
}
