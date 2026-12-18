'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  Check,
  ChevronRight,
  Coins,
  Download,
  Expand,
  Grid2x2,
  ImagePlus,
  Layers,
  Menu,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import { MarketingLogo } from '@/components/marketing/logo'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { hrefs } from '@/components/marketing/links'
import {
  ASPECT_RATIOS,
  IMAGE_STYLES,
  SHOWCASE_ITEMS,
  STYLE_TABS,
  getStyleById,
  getStylesForTab,
  type AspectRatioId,
  type ImageStylePreset,
  type ImageStyleTab,
  type ShowcaseItem,
} from '@/lib/image-styles'
import {
  consumeStudioHandoff,
  deleteCreation,
  loadCreations,
  saveCreations,
  type StoredCreation,
} from '@/lib/image-gallery-db'
import { cn } from '@/lib/utils'

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#f8fafc',
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px',
}

const QUICK_PROMPTS = [
  {
    label: 'Falcon logo (PNG)',
    prompt: 'Minimalist geometric falcon emblem for Apex Cloud, clean modern tech logo',
    styleId: 'minimalist-vector-logo',
    transparent: true,
  },
  {
    label: 'Glass app icon',
    prompt: 'Frosted cobalt glass compass app icon with soft glowing edge',
    styleId: 'app-icon-glass',
    transparent: true,
  },
  {
    label: 'Product studio',
    prompt: 'Matte ceramic pour-over coffee kettle on warm travertine stone in morning sunlight',
    styleId: 'editorial-product',
    transparent: false,
  },
  {
    label: 'Die-cut sticker',
    prompt: 'Cheerful little red panda barista holding an iced matcha latte',
    styleId: 'die-cut-sticker',
    transparent: true,
  },
]

function CheckerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden>
      <rect x="1" y="1" width="14" height="14" rx="3" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2.5" y="2.5" width="3.5" height="3.5" fill="currentColor" fillOpacity="0.35" />
      <rect x="9.5" y="2.5" width="3.5" height="3.5" fill="currentColor" fillOpacity="0.35" />
      <rect x="6" y="6" width="3.5" height="3.5" fill="currentColor" fillOpacity="0.35" />
      <rect x="2.5" y="9.5" width="3.5" height="3.5" fill="currentColor" fillOpacity="0.35" />
      <rect x="9.5" y="9.5" width="3.5" height="3.5" fill="currentColor" fillOpacity="0.35" />
    </svg>
  )
}

function StudioRibbon() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] overflow-hidden">
      <div
        className="absolute -inset-x-10 -top-20 h-[280px] -skew-y-[3deg] opacity-90"
        style={{
          background:
            'radial-gradient(60% 80% at 15% 15%, rgba(22, 82, 240, 0.14) 0%, transparent 65%), radial-gradient(50% 70% at 85% 20%, rgba(45, 212, 191, 0.14) 0%, transparent 65%), linear-gradient(180deg, #f4f8ff 0%, #ffffff 100%)',
        }}
      />
    </div>
  )
}

function triggerDownload(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  transparent,
  showCheckerboard,
}: {
  beforeUrl: string
  afterUrl: string
  transparent: boolean
  showCheckerboard: boolean
}) {
  const [split, setSplit] = useState(50)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef(false)

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSplit(Math.max(4, Math.min(96, pct)))
  }, [])

  return (
    <div
      ref={containerRef}
      onPointerDown={(e) => {
        draggingRef.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        updateFromClientX(e.clientX)
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return
        updateFromClientX(e.clientX)
      }}
      onPointerUp={() => {
        draggingRef.current = false
      }}
      style={transparent && showCheckerboard ? CHECKERBOARD_STYLE : undefined}
      className="relative mx-auto aspect-square w-full max-w-[540px] cursor-ew-resize select-none overflow-hidden rounded-2xl border border-border bg-[#f8fafc] touch-none"
    >
      {/* After (full) */}
      <img
        src={afterUrl}
        alt="Edited result"
        className="pointer-events-none size-full object-contain"
        draggable={false}
      />
      {/* Before (clipped) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        <img
          src={beforeUrl}
          alt="Original reference"
          className="size-full object-contain bg-[#f8fafc]"
          draggable={false}
        />
      </div>
      {/* Divider line & handle */}
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(11,31,51,0.45)]"
        style={{ left: `${split}%` }}
      >
        <div className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white text-xs font-semibold text-[#0b1f33] shadow-md">
          ↔
        </div>
      </div>
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-[#0b1f33]/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
        Before
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-[#1652f0]/90 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
        After
      </span>
    </div>
  )
}

export function ImagesStudioShell() {
  const [viewMode, setViewMode] = useState<'create' | 'creations'>('create')
  const [prompt, setPrompt] = useState('')
  const [activeTab, setActiveTab] = useState<ImageStyleTab>('featured')
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>('minimalist-vector-logo')
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('1:1')
  const [count, setCount] = useState<1 | 4 | 8>(1)
  const [transparent, setTransparent] = useState<boolean>(true)
  const [autoTransparentNotice, setAutoTransparentNotice] = useState<boolean>(true)
  const [referenceImage, setReferenceImage] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  const [generating, setGenerating] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [activeResults, setActiveResults] = useState<StoredCreation[]>([])
  const [creations, setCreations] = useState<StoredCreation[]>([])
  const [lightboxItem, setLightboxItem] = useState<StoredCreation | null>(null)
  const [lightboxChecker, setLightboxChecker] = useState(true)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const composerRef = useRef<HTMLDivElement | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const selectedStyle = useMemo(() => getStyleById(selectedStyleId), [selectedStyleId])
  const visibleStyles = useMemo(() => getStylesForTab(activeTab), [activeTab])

  // Load saved creations + check handoff from /chat
  useEffect(() => {
    void loadCreations().then((items) => setCreations(items))

    const handoff = consumeStudioHandoff()
    if (handoff) {
      if (handoff.prompt) setPrompt(handoff.prompt)
      if (handoff.styleId) setSelectedStyleId(handoff.styleId)
      if (typeof handoff.transparent === 'boolean') {
        setTransparent(handoff.transparent)
        setAutoTransparentNotice(handoff.transparent)
      }
      if (handoff.imageUrl) {
        setReferenceImage(handoff.imageUrl)
      }
    }
  }, [])

  const handleSelectStyle = useCallback((style: ImageStylePreset) => {
    setSelectedStyleId(style.id)
    if (style.autoTransparent) {
      setTransparent(true)
      setAutoTransparentNotice(true)
    } else {
      setAutoTransparentNotice(false)
    }
  }, [])

  const handleToggleTransparent = useCallback(() => {
    setTransparent((prev) => {
      const next = !prev
      setAutoTransparentNotice(false)
      return next
    })
  }, [])

  const handleFilePicked = useCallback((file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReferenceImage(reader.result)
        setViewMode('create')
      }
    }
    reader.readAsDataURL(file)
  }, [])

  const handleGenerate = useCallback(
    async (overrides?: {
      prompt?: string
      styleId?: string | null
      count?: 1 | 4 | 8
      transparent?: boolean
      referenceImage?: string | null
    }) => {
      const usePrompt = (overrides?.prompt ?? prompt).trim()
      if (!usePrompt || generating) return

      const useStyleId = overrides?.styleId !== undefined ? overrides.styleId : selectedStyleId
      const useCount = overrides?.count ?? count
      const useTransparent = overrides?.transparent !== undefined ? overrides.transparent : transparent
      const useRefImg = overrides?.referenceImage !== undefined ? overrides.referenceImage : referenceImage

      setViewMode('create')
      setErrorMsg(null)
      setGenerating(true)
      setProgressPct(10)
      setProgressText(useRefImg ? 'Preparing your reference image…' : 'Setting up your studio…')
      setActiveResults([])

      const ctrl = new AbortController()
      abortRef.current = ctrl

      try {
        const res = await fetch('/api/images/generate?stream=1', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify({
            prompt: usePrompt,
            styleId: useStyleId,
            aspectRatio,
            count: useCount,
            transparent: useTransparent,
            referenceImageBase64: useRefImg,
          }),
          signal: ctrl.signal,
        })

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          throw new Error(errData.error || 'We could not create your image right now. Please try again.')
        }

        const contentType = res.headers.get('content-type') ?? ''
        if (contentType.includes('application/json')) {
          const data = await res.json()
          const items: StoredCreation[] = (data.images ?? []).map((im: StoredCreation) => ({
            ...im,
            referenceImageUrl: useRefImg ?? null,
          }))
          setActiveResults(items)
          const updated = await saveCreations(items)
          setCreations(updated)
          setProgressPct(100)
          return
        }

        if (!res.body) {
          throw new Error('Lost connection to the studio. Please try again.')
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let currentEvent = 'message'

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const rawLine of lines) {
            const line = rawLine.trimEnd()
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              const jsonStr = line.slice(5).trim()
              if (!jsonStr) continue
              try {
                const payload = JSON.parse(jsonStr)
                if (currentEvent === 'progress') {
                  if (typeof payload.progress === 'number') setProgressPct(payload.progress)
                  if (typeof payload.message === 'string') setProgressText(payload.message)
                } else if (currentEvent === 'partialImages' && Array.isArray(payload.images)) {
                  const partial: StoredCreation[] = payload.images.map((im: StoredCreation) => ({
                    ...im,
                    referenceImageUrl: useRefImg ?? null,
                  }))
                  setActiveResults(partial)
                } else if (currentEvent === 'done' && Array.isArray(payload.images)) {
                  const finished: StoredCreation[] = payload.images.map((im: StoredCreation) => ({
                    ...im,
                    referenceImageUrl: useRefImg ?? null,
                  }))
                  setActiveResults(finished)
                  setProgressPct(100)
                  const updated = await saveCreations(finished)
                  setCreations(updated)
                  setTimeout(() => {
                    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                  }, 100)
                } else if (currentEvent === 'error') {
                  throw new Error(payload.error || 'Unable to create your image right now.')
                }
              } catch (parseErr) {
                if (currentEvent === 'error') throw parseErr
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setProgressText('Creation paused.')
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to create your image right now.')
        }
      } finally {
        setGenerating(false)
        abortRef.current = null
      }
    },
    [prompt, generating, selectedStyleId, count, transparent, referenceImage, aspectRatio],
  )

  const handleRemixShowcase = useCallback((item: ShowcaseItem) => {
    setPrompt(item.prompt)
    setSelectedStyleId(item.styleId)
    setAspectRatio(item.aspectRatio)
    setTransparent(Boolean(item.transparent))
    setAutoTransparentNotice(Boolean(item.transparent))
    setReferenceImage(null)
    setViewMode('create')
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const handleEditImage = useCallback((item: StoredCreation) => {
    setReferenceImage(item.dataUrl)
    setPrompt(item.prompt)
    setTransparent(item.transparent)
    setLightboxItem(null)
    setViewMode('create')
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const handleMakeVariations = useCallback(
    (item: StoredCreation) => {
      setPrompt(item.prompt)
      setSelectedStyleId(item.styleId)
      setTransparent(item.transparent)
      setReferenceImage(null)
      setCount(4)
      setLightboxItem(null)
      void handleGenerate({
        prompt: item.prompt,
        styleId: item.styleId,
        count: 4,
        transparent: item.transparent,
        referenceImage: null,
      })
    },
    [handleGenerate],
  )

  const handleReusePrompt = useCallback((item: StoredCreation) => {
    setPrompt(item.prompt)
    setSelectedStyleId(item.styleId)
    setTransparent(item.transparent)
    setLightboxItem(null)
    setViewMode('create')
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const handleDeleteCreation = useCallback(async (id: string) => {
    const updated = await deleteCreation(id)
    setCreations(updated)
    setActiveResults((prev) => prev.filter((x) => x.id !== id))
    setLightboxItem((prev) => (prev?.id === id ? null : prev))
  }, [])

  const creditsPerRun = count

  return (
    <div
      data-marketing
      className="relative flex min-h-dvh flex-col overflow-x-hidden bg-background text-foreground"
    >
      <style>{`@media (min-width: 768px) { html:has([data-marketing]) { font-size: 100%; } }`}</style>

      {/* Top Navigation — exact Harbor theme match with transovo.ai */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <SidebarTrigger className="-ml-1" aria-label="Toggle navigation sidebar" />
            <MarketingLogo />
            <span className="hidden rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4] sm:inline-flex">
              Images
            </span>
          </div>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <Link
              href={hrefs.chat}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Free Chat
            </Link>
            <Link
              href={hrefs.images}
              aria-current="page"
              className="rounded-md bg-[#eaf1ff] px-3 py-1.5 text-sm font-semibold text-[#0f3fc4]"
            >
              Images
            </Link>
            <Link
              href={hrefs.agent}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Agent
            </Link>
            <Link
              href={hrefs.builder}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Builder
            </Link>
            <Link
              href={hrefs.security}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Security
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={hrefs.app}
              className="hidden h-9 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              Log in
            </Link>
            <Link
              href={hrefs.app}
              className="group hidden h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] sm:inline-flex"
            >
              Get started
              <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <details className="relative md:hidden">
              <summary
                className="flex size-10 list-none items-center justify-center rounded-lg border border-border bg-card text-foreground outline-none [&::-webkit-details-marker]:hidden"
                aria-label="Open menu"
              >
                <Menu className="size-4" aria-hidden />
              </summary>
              <div className="absolute right-0 mt-2 w-52 rounded-xl border border-border bg-popover p-2 shadow-lg">
                <Link href={hrefs.chat} className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                  Free Chat
                </Link>
                <Link
                  href={hrefs.images}
                  className="block rounded-lg bg-[#eaf1ff] px-3 py-2 text-sm font-semibold text-[#0f3fc4]"
                >
                  Images Studio
                </Link>
                <Link href={hrefs.agent} className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                  Agent
                </Link>
                <Link href={hrefs.builder} className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                  Builder
                </Link>
                <Link href={hrefs.security} className="block rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                  Security
                </Link>
                <Link
                  href={hrefs.app}
                  className="mt-1 block rounded-lg bg-primary px-3 py-2 text-center text-sm font-medium text-primary-foreground"
                >
                  Get started
                </Link>
              </div>
            </details>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main" className="relative flex-1 pb-20">
        <StudioRibbon />

        <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-8 sm:pt-10">
          {/* Studio Title + Mode Switch + Credits Badge */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#1652f0]/20 bg-white/90 px-3 py-1 text-xs font-medium text-[#0f3fc4] shadow-xs">
                <Sparkles className="size-3.5 text-[#1652f0]" aria-hidden />
                <span>Transovo Images Studio · Native Transparent PNGs</span>
              </div>
              <h1 className="mt-3 text-2xl font-light tracking-[-0.03em] text-[#0b1f33] sm:text-4xl">
                Create crisp logos, visuals &amp; studio art.
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Create / My Creations Mode Switch */}
              <div
                className="inline-flex items-center rounded-xl border border-border bg-[#f2f5fa] p-1"
                role="tablist"
                aria-label="Studio views"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'create'}
                  onClick={() => setViewMode('create')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                    viewMode === 'create'
                      ? 'bg-white text-[#0b1f33] shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Wand2 className="size-3.5 text-[#1652f0]" aria-hidden />
                  Create
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'creations'}
                  onClick={() => setViewMode('creations')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                    viewMode === 'creations'
                      ? 'bg-white text-[#0b1f33] shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Grid2x2 className="size-3.5" aria-hidden />
                  My Creations
                  <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#0f3fc4]">
                    {creations.length}
                  </span>
                </button>
              </div>

              {/* Credits pill (Credits only, never $) */}
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-medium text-[#0b1f33] shadow-xs">
                <Coins className="size-3.5 text-[#1652f0]" aria-hidden />
                <span>
                  {creditsPerRun} {creditsPerRun === 1 ? 'credit' : 'credits'} / run
                </span>
              </div>
            </div>
          </div>

          {viewMode === 'creations' ? (
            /* ── MY CREATIONS GALLERY VIEW ────────────────────────────── */
            <section className="mt-8" aria-label="My Creations Gallery">
              {creations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-white/80 px-6 py-16 text-center">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#eaf1ff] text-[#1652f0]">
                    <ImagePlus className="size-6" aria-hidden />
                  </div>
                  <h2 className="mt-4 text-lg font-medium text-[#0b1f33]">Your gallery is ready</h2>
                  <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                    Everything you create in Transovo Images is saved here automatically so you can inspect, edit, or
                    download anytime.
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewMode('create')}
                    className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#1652f0] px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#0f3fc4]"
                  >
                    <Wand2 className="size-4" aria-hidden />
                    Create your first image
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {creations.map((item) => (
                    <CreationCard
                      key={item.id}
                      item={item}
                      onOpen={() => {
                        setLightboxItem(item)
                        setLightboxChecker(true)
                      }}
                      onEdit={() => handleEditImage(item)}
                      onVariations={() => handleMakeVariations(item)}
                      onReuse={() => handleReusePrompt(item)}
                      onDelete={() => void handleDeleteCreation(item.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            /* ── CREATE STUDIO VIEW ───────────────────────────────────── */
            <div className="mt-6 space-y-8">
              {/* Studio Composer Card */}
              <div
                ref={composerRef}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  handleFilePicked(e.dataTransfer.files?.[0])
                }}
                className={cn(
                  'w-full rounded-2xl border bg-white shadow-[0_12px_36px_-14px_rgba(11,31,51,0.12)] transition-all duration-200',
                  dragActive
                    ? 'border-[#1652f0] ring-4 ring-[#1652f0]/15'
                    : 'border-border focus-within:border-[#1652f0]/60 focus-within:ring-4 focus-within:ring-[#1652f0]/10',
                )}
              >
                {/* Reference image strip when Editing */}
                {referenceImage && (
                  <div className="flex items-center justify-between gap-3 border-b border-border/70 bg-[#f6f9ff] px-4 py-2.5 rounded-t-2xl">
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={referenceImage}
                        alt="Reference to edit"
                        className="size-11 shrink-0 rounded-lg border border-border object-cover bg-white"
                      />
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf1ff] px-2 py-0.5 text-[11px] font-semibold text-[#0f3fc4]">
                          <Pencil className="size-3" aria-hidden />
                          Editing image
                        </span>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          Describe what you want to change, restyle, or refine.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReferenceImage(null)}
                      aria-label="Remove reference image"
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-white text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                )}

                {/* Prompt textarea */}
                <div className="px-4 pt-3.5 pb-2">
                  <textarea
                    rows={2}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault()
                        void handleGenerate()
                      }
                    }}
                    placeholder={
                      referenceImage
                        ? 'Describe the edit — e.g. "Change lighting to warm golden hour, add cobalt rim glow…"'
                        : selectedStyle
                          ? `Describe your ${selectedStyle.name.toLowerCase()} — e.g. "${selectedStyle.samplePrompt}"`
                          : 'Describe anything you want to create — logos, transparent stickers, portraits, products…'
                    }
                    aria-label="Image prompt"
                    className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#0b1f33] placeholder:text-[#56677e] focus:outline-none"
                  />

                  {/* Quick prompt chips */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {QUICK_PROMPTS.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          setPrompt(chip.prompt)
                          setSelectedStyleId(chip.styleId)
                          setTransparent(chip.transparent)
                          setAutoTransparentNotice(chip.transparent)
                        }}
                        className="rounded-full border border-border bg-[#f8fafc] px-2.5 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#1652f0]/40 hover:bg-[#eaf1ff]/60 hover:text-[#0f3fc4]"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Control Strip — wraps gracefully on 390px mobile */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Upload reference image button */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleFilePicked(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-[#f8fafc] px-2.5 text-xs font-medium text-[#0b1f33] transition-colors hover:border-[#1652f0]/40 hover:bg-[#eaf1ff]/50"
                    >
                      <Upload className="size-3.5 text-[#1652f0]" aria-hidden />
                      <span>{referenceImage ? 'Replace image' : 'Edit image'}</span>
                    </button>

                    {/* Aspect Ratio Pills */}
                    <div
                      className="inline-flex items-center rounded-lg border border-border bg-[#f2f5fa] p-0.5"
                      role="group"
                      aria-label="Aspect ratio"
                    >
                      {ASPECT_RATIOS.map((ar) => (
                        <button
                          key={ar.id}
                          type="button"
                          onClick={() => setAspectRatio(ar.id)}
                          className={cn(
                            'rounded-md px-2 py-1 text-[11px] font-semibold transition-all',
                            aspectRatio === ar.id
                              ? 'bg-white text-[#0b1f33] shadow-xs'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {ar.label}
                        </button>
                      ))}
                    </div>

                    {/* Batch Count Pills */}
                    <div
                      className="inline-flex items-center rounded-lg border border-border bg-[#f2f5fa] p-0.5"
                      role="group"
                      aria-label="Image count"
                    >
                      {([1, 4, 8] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCount(n)}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all',
                            count === n
                              ? 'bg-white text-[#0b1f33] shadow-xs'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {n}×
                        </button>
                      ))}
                    </div>

                    {/* Transparent PNG Toggle */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={transparent}
                      onClick={handleToggleTransparent}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all',
                        transparent
                          ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4] shadow-xs'
                          : 'border-border bg-white text-muted-foreground hover:border-foreground/30 hover:text-foreground',
                      )}
                    >
                      <CheckerIcon className="size-3.5 shrink-0" />
                      <span>{transparent ? 'Transparent PNG on' : 'Transparent PNG'}</span>
                      {transparent && autoTransparentNotice && (
                        <span className="hidden rounded-full bg-white/80 px-1.5 py-0.2 text-[10px] font-semibold text-[#0f3fc4] sm:inline">
                          Auto
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Primary Generate Button */}
                  <button
                    type="button"
                    disabled={!prompt.trim() || generating}
                    onClick={() => void handleGenerate()}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1652f0] px-5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#cbd5e1] sm:w-auto"
                  >
                    <Sparkles className="size-4" aria-hidden />
                    <span>
                      {generating
                        ? 'Creating…'
                        : referenceImage
                          ? 'Edit Image'
                          : count === 1
                            ? 'Generate'
                            : `Generate ${count}`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Plain-Language In-Place Live Progress */}
              {generating && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-2xl border border-[#1652f0]/20 bg-white px-5 py-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-block size-2.5 animate-pulse rounded-full bg-[#1652f0]" />
                      <span className="text-sm font-medium text-[#0b1f33]">{progressText}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#eef2f8]">
                    <div
                      className="h-full rounded-full transition-all duration-700 ease-out"
                      style={{
                        width: `${Math.max(8, progressPct)}%`,
                        background: 'linear-gradient(90deg, #1652f0 0%, #38bdf8 60%, #2dd4bf 100%)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Friendly Error Notice */}
              {errorMsg && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#df1b41]/25 bg-[#df1b41]/5 px-4 py-3 text-sm text-[#0b1f33]">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    aria-label="Dismiss message"
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}

              {/* Active Results Workspace */}
              {activeResults.length > 0 && (
                <section ref={resultsRef} aria-label="Generated results" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-[#0b1f33]">
                        Your {activeResults.length === 1 ? 'creation' : `${activeResults.length} creations`}
                      </h2>
                      {activeResults[0]?.transparent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4]">
                          <CheckerIcon className="size-3" />
                          Transparent PNG
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGenerate()}
                      disabled={generating}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-[#0b1f33] hover:bg-muted"
                    >
                      <RefreshCw className="size-3.5" aria-hidden />
                      Regenerate
                    </button>
                  </div>

                  <div
                    className={cn(
                      'grid gap-4',
                      activeResults.length === 1
                        ? 'grid-cols-1 max-w-xl'
                        : activeResults.length <= 4
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-2 lg:grid-cols-4',
                    )}
                  >
                    {activeResults.map((item) => (
                      <CreationCard
                        key={item.id}
                        item={item}
                        onOpen={() => {
                          setLightboxItem(item)
                          setLightboxChecker(true)
                        }}
                        onEdit={() => handleEditImage(item)}
                        onVariations={() => handleMakeVariations(item)}
                        onReuse={() => handleReusePrompt(item)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Style Picker (4 Tabs: Featured | Logos & Brand | Photo & Cinema | Illustration & 3D) */}
              <section aria-label="Style presets" className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Style categories">
                    {STYLE_TABS.map((tab) => {
                      const active = activeTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveTab(tab.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                            active
                              ? 'bg-[#0b1f33] text-white shadow-xs'
                              : 'border border-border bg-white text-[#334155] hover:border-[#1652f0]/40 hover:text-[#0f3fc4]',
                          )}
                        >
                          <span>{tab.label}</span>
                          {tab.pill && (
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.2 text-[10px] font-semibold',
                                active ? 'bg-white/20 text-white' : 'bg-[#eaf1ff] text-[#0f3fc4]',
                              )}
                            >
                              {tab.pill}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {selectedStyle && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>
                        Style: <strong className="font-semibold text-[#0b1f33]">{selectedStyle.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedStyleId(null)}
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#1652f0] hover:bg-[#eaf1ff]"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {/* 2-col compact visual grid on 390px mobile, 4-col on desktop */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {visibleStyles.map((style) => {
                    const isSelected = selectedStyleId === style.id
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => handleSelectStyle(style)}
                        className={cn(
                          'group relative flex flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all duration-200',
                          isSelected
                            ? 'border-[#1652f0] ring-2 ring-[#1652f0]/25 shadow-sm'
                            : 'border-border hover:border-[#1652f0]/40 hover:shadow-xs',
                        )}
                      >
                        <div
                          style={style.autoTransparent ? CHECKERBOARD_STYLE : undefined}
                          className="relative aspect-[4/3] w-full overflow-hidden bg-[#f2f5fa]"
                        >
                          <img
                            src={style.thumbnail}
                            alt={style.name}
                            loading="lazy"
                            className={cn(
                              'size-full transition-transform duration-300 group-hover:scale-105',
                              style.autoTransparent ? 'object-contain p-3' : 'object-cover',
                            )}
                          />
                          {style.autoTransparent && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[#0f3fc4] shadow-xs backdrop-blur-xs">
                              PNG
                            </span>
                          )}
                          {isSelected && (
                            <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-[#1652f0] text-white shadow-xs">
                              <Check className="size-3.5" aria-hidden />
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 sm:p-3">
                          <div className="truncate text-xs font-semibold text-[#0b1f33] sm:text-sm">{style.name}</div>
                          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{style.shortDesc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* Curated Showcase Grid — One-Click Remix */}
              <section aria-label="Curated showcase" className="space-y-4 pt-2">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0b1f33]">
                      Made with Transovo Images
                    </h2>
                    <p className="text-xs text-muted-foreground sm:text-sm">
                      Tap any piece to load its prompt, style, and transparency setting in one click.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                  {SHOWCASE_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleRemixShowcase(item)}
                      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-white text-left transition-all hover:border-[#1652f0]/40 hover:shadow-sm"
                    >
                      <div
                        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
                        className="relative aspect-square w-full overflow-hidden bg-[#f2f5fa]"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          loading="lazy"
                          className={cn(
                            'size-full transition-transform duration-300 group-hover:scale-105',
                            item.transparent ? 'object-contain p-4' : 'object-cover',
                          )}
                        />
                        {item.transparent && (
                          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#0f3fc4] shadow-xs">
                            <CheckerIcon className="size-3" />
                            Transparent PNG
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <div className="truncate text-xs font-semibold text-[#0b1f33] sm:text-sm">{item.title}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] text-muted-foreground">{item.styleLabel}</span>
                          <span className="shrink-0 text-[11px] font-semibold text-[#1652f0]">Remix →</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Lightbox Modal (Full Resolution + Checkerboard Toggle + Before/After Slider) */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f33]/65 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-white p-4 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                {lightboxItem.styleId && (
                  <span className="rounded-full bg-[#eaf1ff] px-2.5 py-0.5 text-xs font-semibold text-[#0f3fc4]">
                    {getStyleById(lightboxItem.styleId)?.name ?? 'Custom'}
                  </span>
                )}
                {lightboxItem.transparent && (
                  <button
                    type="button"
                    onClick={() => setLightboxChecker((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[#f8fafc] px-2.5 py-0.5 text-xs font-medium text-[#0b1f33] hover:bg-muted"
                  >
                    <CheckerIcon className="size-3.5 text-[#1652f0]" />
                    {lightboxChecker ? 'Checkerboard on' : 'Checkerboard off'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Close preview"
                className="flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            {lightboxItem.isEdit && lightboxItem.referenceImageUrl ? (
              <BeforeAfterSlider
                beforeUrl={lightboxItem.referenceImageUrl}
                afterUrl={lightboxItem.dataUrl}
                transparent={lightboxItem.transparent}
                showCheckerboard={lightboxChecker}
              />
            ) : (
              <div
                style={lightboxItem.transparent && lightboxChecker ? CHECKERBOARD_STYLE : undefined}
                className="mx-auto flex max-h-[60dvh] w-full items-center justify-center overflow-hidden rounded-2xl border border-border bg-[#f8fafc]"
              >
                <img
                  src={lightboxItem.dataUrl}
                  alt={lightboxItem.prompt}
                  className="max-h-[60dvh] w-auto object-contain"
                />
              </div>
            )}

            <p className="mt-4 text-sm leading-relaxed text-[#0b1f33]">{lightboxItem.prompt}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => triggerDownload(lightboxItem.dataUrl, `transovo-${lightboxItem.id}.png`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1652f0] px-4 text-xs font-semibold text-white hover:bg-[#0f3fc4]"
              >
                <Download className="size-3.5" aria-hidden />
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => handleEditImage(lightboxItem)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-medium text-[#0b1f33] hover:bg-muted"
              >
                <Pencil className="size-3.5" aria-hidden />
                Edit
              </button>
              <button
                type="button"
                onClick={() => handleMakeVariations(lightboxItem)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-medium text-[#0b1f33] hover:bg-muted"
              >
                <Layers className="size-3.5" aria-hidden />
                Variations (4×)
              </button>
              <button
                type="button"
                onClick={() => handleReusePrompt(lightboxItem)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-medium text-[#0b1f33] hover:bg-muted"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Reuse prompt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function CreationCard({
  item,
  onOpen,
  onEdit,
  onVariations,
  onReuse,
  onDelete,
}: {
  item: StoredCreation
  onOpen: () => void
  onEdit: () => void
  onVariations: () => void
  onReuse: () => void
  onDelete?: () => void
}) {
  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-xs transition-all hover:border-[#1652f0]/35 hover:shadow-sm">
      <button
        type="button"
        onClick={onOpen}
        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
        className="relative aspect-square w-full overflow-hidden bg-[#f8fafc] text-left"
      >
        <img
          src={item.dataUrl}
          alt={item.prompt}
          className={cn(
            'size-full transition-transform duration-300 group-hover:scale-[1.02]',
            item.transparent ? 'object-contain p-3' : 'object-cover',
          )}
        />
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          {item.transparent && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#0f3fc4] shadow-xs">
              <CheckerIcon className="size-3" />
              Transparent PNG
            </span>
          )}
          {item.isEdit && (
            <span className="rounded-full bg-[#0b1f33]/80 px-2 py-0.5 text-[10px] font-semibold text-white">
              Edited
            </span>
          )}
        </div>
        <span className="absolute right-2.5 bottom-2.5 flex size-8 items-center justify-center rounded-lg bg-white/90 text-[#0b1f33] opacity-90 shadow-xs transition-opacity group-hover:opacity-100">
          <Expand className="size-3.5" aria-hidden />
        </span>
      </button>

      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/70 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => triggerDownload(item.dataUrl, `transovo-${item.id}.png`)}
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#eaf1ff] px-2 text-[11px] font-semibold text-[#0f3fc4] hover:bg-[#dce8ff]"
          >
            <Download className="size-3" aria-hidden />
            PNG
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-[#0b1f33] hover:bg-muted"
          >
            <Pencil className="size-3" aria-hidden />
            Edit
          </button>
          <button
            type="button"
            onClick={onVariations}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-[#0b1f33] hover:bg-muted"
          >
            <Layers className="size-3" aria-hidden />
            4×
          </button>
          <button
            type="button"
            onClick={onReuse}
            title="Reuse prompt"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-[#0b1f33] hover:bg-muted"
          >
            <RotateCcw className="size-3" aria-hidden />
          </button>
        </div>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete creation"
            className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-[#df1b41]"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  )
}
