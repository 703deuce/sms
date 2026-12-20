'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Copy,
  ExternalLink,
  Box,
  ListChecks,
  Paperclip,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SITES_DOMAIN } from '@/components/agent-lab/agent-lab-preview-card'
import { cn } from '@/lib/utils'
import { STARTERS, improvePromptInPlace } from '@/lib/agent-lab/builder'
import {
  PROMPT_CHIP_SETS,
  STARTER_CATEGORIES,
  starterCategoryFor,
  type StarterCategory,
} from '@/lib/agent-lab/builder-ux'
import {
  BuilderBrandMark,
  HarborConfirmModal,
  HarborProjectSkeletonGrid,
  HarborPulseDot,
} from './harbor-ui'
import { StarterThumbnail } from './starter-thumbnails'
import { ThreeDShowcaseSection } from './three-d-showcase'
import { Input } from '@/components/ui/input'

export type BuilderProjectSummary = {
  id: string
  title: string
  status: string
  createdAt: string | null
  updatedAt: string | null
  previewUrl?: string | null
  thumbnailUrl?: string | null
  savedVersion?: number | null
  published?: { slug: string | null; version: number | null; at: string | null } | null
}

const RUNNING = new Set(['running', 'queued', 'starting'])

function whenShort(ts: string | null | undefined): string {
  if (!ts) return 'Just now'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return 'Recently'
  const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000))
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.round(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  }).format(d)
}

export function BuilderHome({
  onCreateProject,
  writePlanFirst,
}: {
  onCreateProject: (text: string, files: File[], planFirst: boolean) => Promise<void>
  writePlanFirst: (chat: string, on: boolean) => void
}) {
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [planFirst, setPlanFirst] = useState(false)
  // Public pages 11/10 URL handoff: /app/agent-lab/builder?prompt=...&mode=plan|fast prefills the home composer.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('p')) return
    const qPrompt = sp.get('prompt')?.trim().slice(0, 2000)
    const qMode = sp.get('mode')
    if (qPrompt) setDraft(qPrompt)
    if (qMode === 'fast') setPlanFirst(false)
    else if (qMode === 'plan') setPlanFirst(true)
  }, [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [chipSetIdx, setChipSetIdx] = useState(0)
  const [category, setCategory] = useState<StarterCategory>('all')
  const [projects, setProjects] = useState<BuilderProjectSummary[] | null>(null)
  const [showAllProjects, setShowAllProjects] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const allProjectsRef = useRef<HTMLDivElement>(null)

  const loadProjects = useCallback(async () => {
    try {
      const r = await fetch('/api/agent-lab/builder/projects', { cache: 'no-store' })
      if (!r.ok) {
        setProjects([])
        return
      }
      const d = (await r.json().catch(() => ({}))) as { projects?: BuilderProjectSummary[] }
      setProjects(Array.isArray(d.projects) ? d.projects : [])
    } catch {
      setProjects([])
    }
  }, [])

  useEffect(() => {
    void loadProjects()
  }, [loadProjects])

  const chips = PROMPT_CHIP_SETS[chipSetIdx % PROMPT_CHIP_SETS.length]

  const filteredStarters = useMemo(() => {
    if (category === 'all') return STARTERS
    return STARTERS.filter((s) => starterCategoryFor(s.id) === category)
  }, [category])

  const recentProjects = useMemo(() => (projects ?? []).slice(0, 3), [projects])

  const fillDraft = (prompt: string) => {
    setDraft(prompt)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
    })
  }

  const start = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim()
    if (!text && files.length === 0) return
    setBusy(true)
    setErr(null)
    try {
      await onCreateProject(text, files, planFirst)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start your project right now.')
      setBusy(false)
    }
  }

  const handleDuplicate = async (p: BuilderProjectSummary) => {
    try {
      const r = await fetch(`/api/agent-lab/builder/projects/${encodeURIComponent(p.id)}/clone`, {
        method: 'POST',
      })
      if (r.ok) {
        const d = (await r.json().catch(() => ({}))) as { id?: string; project?: { id: string } }
        const newId = d.id || d.project?.id
        if (newId) {
          router.push(`/app/agent-lab/builder?p=${encodeURIComponent(newId)}`)
          return
        }
      }
      // Graceful fallback when clone BE route is not yet live: prefill composer to create a copy
      fillDraft(`Create a fresh copy inspired by "${p.title}" with the same structure and polished Harbor light craft.`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      fillDraft(`Create a fresh copy inspired by "${p.title}" with the same structure and polished Harbor light craft.`)
    }
  }

  return (
    <div
      data-builder="home"
      className="relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-[radial-gradient(ellipse_90%_42%_at_50%_0%,rgba(219,234,254,0.62)_0%,rgba(248,250,252,0.88)_52%,#FFFFFF_100%)]"
    >
      {/* Compact top utility strip (zero redundant AppTopBar; mobile sidebar trigger preserved) */}
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-3 pb-1">
        <div className="flex items-center gap-2">
          <SidebarTrigger className="-ml-1 md:hidden max-md:size-11" />
          <span
            data-testid="builder-brand-pill"
            className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-3 py-1 text-xs font-semibold text-slate-800 shadow-2xs backdrop-blur"
          >
            <BuilderBrandMark className="size-5 rounded-md" />
            <span>Transovo Builder</span>
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="hidden sm:inline">Design-First UI · Instant Live Preview</span>
        </div>
      </div>

      {/* Compact Harbor Hero & Floating Composer (BLD-UX-001: starters visible at y <= 470px on 1280x800) */}
      <section className="mx-auto w-full max-w-3xl px-4 pt-4 pb-5 text-center md:pt-5 md:pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl md:text-[34px] md:leading-[1.15]">
          What should we build today?
        </h1>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-balance text-slate-600">
          Describe a website, web app, or store — preview it live in minutes, then publish with one click.
        </p>

        {/* Elevated Floating Harbor Composer with Inline Plan-First Pill */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void start()
          }}
          className="mt-4 overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 text-left shadow-[0_12px_40px_-14px_rgba(15,23,42,0.12)] ring-1 ring-blue-100/70 backdrop-blur transition-shadow focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100"
        >
          {files.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 pt-3 pb-2">
              {files.map((f, i) => (
                <span
                  key={`${f.name}-${i}`}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700"
                >
                  {f.name}
                  <Button variant="ghost"
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}
                    className="text-slate-400 hover:text-slate-700 h-auto"
                  >
                    <X className="size-3" />
                  </Button>
                </span>
              ))}
            </div>
          )}

          <Textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void start()
              }
            }}
            rows={2}
            placeholder="Describe your website or app — e.g., a boutique dog grooming studio with service pricing and gallery…"
            className="min-h-[72px] max-h-40 w-full resize-none border-0 bg-transparent px-4 pt-3.5 pb-2 text-sm text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0"
            data-builder-input="home"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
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
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => fileInput.current?.click()}
                aria-label="Attach reference files"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 max-md:h-11 max-md:px-3"
              >
                <Paperclip className="size-3.5" />
                <span>Attach</span>
              </Button>

              {/* Inline Plan-First Harbor Pill (BLD-UX-001) */}
              <Button variant="outline" size="sm"
                type="button"
                aria-pressed={planFirst}
                aria-label="Plan first"
                title="Review an editable plan before building"
                data-builder-plan-choice={planFirst ? 'plan' : 'build'}
                onClick={() => setPlanFirst((v) => !v)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all max-md:h-11',
                  planFirst
                    ? 'border-blue-300 bg-blue-50 text-blue-800 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                <ListChecks className="size-3.5" />
                <span>Plan first</span>
              </Button>

              {draft.trim().length > 8 && (
                <Button variant="outline" size="sm"
                  type="button"
                  onClick={() => setDraft((d) => improvePromptInPlace(d))}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700 max-md:h-11"
                >
                  <Sparkles className="size-3.5 text-blue-600" />
                  <span>Enhance</span>
                </Button>
              )}
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={busy || (!draft.trim() && files.length === 0)}
              className="h-9 gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 max-md:h-11"
            >
              {busy ? <HarborPulseDot /> : <Send className="size-3.5" />}
              <span>{busy ? 'Starting…' : 'Build it'}</span>
            </Button>
          </div>
        </form>

        {err && <p className="mt-2 text-xs font-medium text-red-600">{err}</p>}

        {/* 4 Compact 1-Tap Clickable Prompt Chips + Shuffle ↻ (BLD-UX-001) */}
        <div
          data-testid="builder-prompt-chips"
          className="mt-3 flex flex-wrap items-center justify-center gap-1.5"
        >
          {chips.map((chip) => (
            <Button variant="outline" size="sm"
              key={chip.id}
              type="button"
              onClick={() => fillDraft(chip.prompt)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-2xs transition-all max-md:min-h-11',
                chip.is3d
                  ? 'border-blue-200 bg-blue-50/80 text-blue-800 hover:border-blue-300 hover:bg-blue-100/80'
                  : 'border-slate-200/90 bg-white/90 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-800',
              )}
            >
              {chip.is3d && <Box className="size-3.5 text-blue-600" />}
              <span>{chip.label}</span>
            </Button>
          ))}
          <Button variant="outline" size="icon-sm"
            type="button"
            aria-label="Shuffle prompt ideas"
            title="Show 4 new ideas"
            onClick={() => setChipSetIdx((i) => (i + 1) % PROMPT_CHIP_SETS.length)}
            className="inline-flex size-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/90 text-slate-500 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 max-md:size-11"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </section>

      {/* Returning-User "Continue building" Strip (BLD-UX-008) — shown above Starters when projects.length > 0 */}
      {projects === null ? (
        <section className="mx-auto w-full max-w-5xl px-4 pb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Continue building</h2>
          </div>
          <HarborProjectSkeletonGrid count={3} />
        </section>
      ) : projects.length > 0 ? (
        <section data-testid="builder-continue-strip" className="mx-auto w-full max-w-5xl px-4 pb-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Continue building</h2>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 tabular-nums">
                {projects.length}
              </span>
            </div>
            {projects.length > 3 && (
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => {
                  setShowAllProjects(true)
                  requestAnimationFrame(() => allProjectsRef.current?.scrollIntoView({ behavior: 'smooth' }))
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 max-md:min-h-11"
              >
                View all ({projects.length}) <ArrowRight className="size-3.5" />
              </Button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentProjects.map((p) => (
              <ProjectCard
                key={p.id}
                p={p}
                onDuplicate={handleDuplicate}
                onRenamed={(pid, next) =>
                  setProjects((l) => (l ?? []).map((x) => (x.id === pid ? { ...x, title: next } : x)))
                }
                onDeleted={(pid) => setProjects((l) => (l ?? []).filter((x) => x.id !== pid))}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 3D & WebGL Ready Interactive Showcase */}
      <ThreeDShowcaseSection onSelectPrompt={fillDraft} />

      {/* Curated Visual Starter Cards + Category Filter Tabs (BLD-UX-007) */}
      <section data-testid="builder-starters-section" className="mx-auto w-full max-w-5xl px-4 pb-10">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Start from an idea</h2>
            <p className="text-xs text-slate-500">Pick a visual blueprint — customize anything in plain English.</p>
          </div>
          <div className="flex max-w-full items-center gap-1 overflow-x-auto pb-0.5" role="tablist" aria-label="Starter categories">
            {STARTER_CATEGORIES.map((cat) => (
              <Button variant="default" size="sm"
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={category === cat.id}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  'shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors max-md:min-h-10',
                  category === cat.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                {cat.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStarters.map((s) => (
            <Button variant="outline"
              key={s.id}
              type="button"
              onClick={() => {
                writePlanFirst('home-draft', planFirst)
                fillDraft(s.prompt)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              data-starter-card={s.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md h-auto whitespace-normal"
            >
              <StarterThumbnail id={s.id} className="transition-transform duration-300 group-hover:scale-[1.02]" />
              <div className="flex flex-1 flex-col p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-700" data-starter-title={s.id}>
                    {s.label}
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500" data-starter-teach={s.id}>{s.teach}</p>
              </div>
            </Button>
          ))}
        </div>
      </section>

      {/* All Projects Grid (when > 3 projects and user clicks View all or scrolls down) */}
      {projects && projects.length > 3 && (showAllProjects || projects.length > 3) && (
        <section ref={allProjectsRef} className="mx-auto w-full max-w-5xl px-4 pb-16">
          <div className="mb-4 flex items-center justify-between border-t border-slate-200/80 pt-8">
            <h2 className="text-sm font-semibold text-slate-900">All projects</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
              {projects.length}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <ProjectCard
                key={p.id}
                p={p}
                onDuplicate={handleDuplicate}
                onRenamed={(pid, next) =>
                  setProjects((l) => (l ?? []).map((x) => (x.id === pid ? { ...x, title: next } : x)))
                }
                onDeleted={(pid) => setProjects((l) => (l ?? []).filter((x) => x.id !== pid))}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function ProjectCard({
  p,
  onDuplicate,
  onRenamed,
  onDeleted,
}: {
  p: BuilderProjectSummary
  onDuplicate: (p: BuilderProjectSummary) => void
  onRenamed?: (id: string, title: string) => void
  onDeleted?: (id: string) => void
}) {
  const [renaming, setRenaming] = useState(false)
  const [draftTitle, setDraftTitle] = useState(p.title)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)

  const liveSlug = p.published?.slug ?? null
  const liveUrl = liveSlug ? `https://${liveSlug}.${SITES_DOMAIN}/` : null
  const isLive = Boolean(liveSlug)
  const version = p.published?.version ?? p.savedVersion ?? 1

  const saveRename = async () => {
    const next = draftTitle.trim()
    if (!next || next === p.title) {
      setRenaming(false)
      setDraftTitle(p.title)
      return
    }
    setBusy(true)
    try {
      const r = await fetch('/api/agent-lab/builder/projects', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: p.id, title: next }),
      })
      if (r.ok) onRenamed?.(p.id, next)
    } finally {
      setBusy(false)
      setRenaming(false)
    }
  }

  const confirmDelete = async () => {
    setBusy(true)
    try {
      const url = `/api/agent-lab/builder/projects?id=${encodeURIComponent(p.id)}`
      const r = await fetch(url, { method: 'DELETE' })
      if (r.ok) {
        setDeleteOpen(false)
        onDeleted?.(p.id)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      data-project-card={p.id}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition-all hover:border-blue-300 hover:shadow-md"
    >
      <Link href={`/app/agent-lab/builder?p=${encodeURIComponent(p.id)}`} className="relative block">
        {p.thumbnailUrl && !imgFailed ? (
          <img
            src={p.thumbnailUrl}
            alt={p.title}
            onError={() => setImgFailed(true)}
            className="aspect-[16/10] w-full border-b border-slate-200/80 object-cover object-top"
          />
        ) : (
          <StarterThumbnail id={(p.title || '').toLowerCase().includes('saas') ? 'saas' : 'website'} />
        )}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {RUNNING.has(p.status) ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 shadow-xs ring-1 ring-blue-200">
              <HarborPulseDot /> Building
            </span>
          ) : isLive ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-xs ring-1 ring-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Live · v{version}
            </span>
          ) : (
            <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-xs ring-1 ring-slate-200">
              Draft
            </span>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div>
          {renaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void saveRename()
              }}
              className="flex items-center gap-1.5"
            >
              <Input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={() => void saveRename()}
                autoFocus
                className="h-8 min-w-0 flex-1 rounded-lg border border-blue-300 bg-white px-2 text-sm font-semibold text-slate-900 outline-none"
              />
            </form>
          ) : (
            <Link
              href={`/app/agent-lab/builder?p=${encodeURIComponent(p.id)}`}
              className="block truncate text-sm font-semibold text-slate-900 hover:text-blue-700 max-md:flex max-md:min-h-11 max-md:items-center"
            >
              {p.title}
            </Link>
          )}
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
            <span className="truncate">{liveSlug ? `${liveSlug}.${SITES_DOMAIN}` : 'Not published yet'}</span>
            <span className="shrink-0">{whenShort(p.updatedAt || p.createdAt)}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2.5">
          <div className="flex items-center gap-1">
            <Link
              href={`/app/agent-lab/builder?p=${encodeURIComponent(p.id)}`}
              className="inline-flex h-8 items-center justify-center rounded-lg bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 max-md:h-11 max-md:min-w-11"
            >
              Open
            </Link>
            {liveUrl && (
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open live site for ${p.title}`}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 max-md:h-11 max-md:min-w-11"
              >
                <ExternalLink className="size-3.5" />
                <span className="hidden sm:inline">Live</span>
              </a>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <Button variant="ghost" size="icon-sm"
              type="button"
              onClick={() => onDuplicate(p)}
              aria-label={`Duplicate ${p.title}`}
              title="Duplicate project"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:min-h-11 max-md:min-w-11"
            >
              <Copy className="size-3.5" />
            </Button>
            <Button variant="ghost" size="icon-sm"
              type="button"
              onClick={() => {
                setDraftTitle(p.title)
                setRenaming(true)
              }}
              aria-label={`Rename ${p.title}`}
              title="Rename project"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:min-h-11 max-md:min-w-11"
            >
              <Pencil className="size-3.5" />
            </Button>
            <Button variant="destructive" size="icon-sm"
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-label={`Delete ${p.title}`}
              title="Delete project"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 max-md:min-h-11 max-md:min-w-11"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <HarborConfirmModal
        open={deleteOpen}
        title={`Delete "${p.title}"?`}
        description="This removes the project from your Builder list. You can always start a new project anytime."
        confirmLabel="Delete Project"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  )
}
