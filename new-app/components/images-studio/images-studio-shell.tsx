'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Expand,
  ImagePlus,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  ASPECT_RATIOS,
  IMAGE_STYLES,
  LORA_STYLES,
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
  getImageDownloadFilename,
  loadCreations,
  saveCreations,
  type StoredCreation,
} from '@/lib/image-gallery-db'
import { CustomerSafeImageError, toCustomerSafeImageError } from '@/lib/image-error-copy'
import { cn } from '@/lib/utils'

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#f8fafc',
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px',
}

type ExploreFilter = 'all' | 'loras' | 'logos' | 'photo' | 'illustration'

const EXPLORE_FILTERS: { id: ExploreFilter; label: string }[] = [
  { id: 'all', label: 'All Showcase' },
  { id: 'loras', label: 'Custom LoRAs' },
  { id: 'logos', label: 'Logos & PNG' },
  { id: 'photo', label: 'Photo & Cinema' },
  { id: 'illustration', label: 'Illustration & 3D' },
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

function RatioGlyph({ ratio }: { ratio: AspectRatioId }) {
  const dims: Record<AspectRatioId, string> = {
    '1:1': 'h-3 w-3',
    '16:9': 'h-2.5 w-4',
    '9:16': 'h-4 w-2.5',
    '3:4': 'h-3.5 w-2.5',
    '4:3': 'h-2.5 w-3.5',
  }
  return <span className={cn('inline-block rounded-[2px] border-[1.5px] border-current', dims[ratio])} aria-hidden />
}

function StudioAtmosphere() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] overflow-hidden">
      <div
        className="absolute -inset-x-10 -top-24 h-[340px] opacity-90"
        style={{
          background:
            'radial-gradient(55% 75% at 18% 15%, rgba(22, 82, 240, 0.11) 0%, transparent 65%), radial-gradient(48% 68% at 84% 18%, rgba(45, 212, 191, 0.11) 0%, transparent 65%), linear-gradient(180deg, #f4f7fc 0%, #ffffff 100%)',
        }}
      />
    </div>
  )
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

async function urlToDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return url
  const res = await fetch(url)
  const blob = await res.blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Failed to read image'))
    reader.readAsDataURL(blob)
  })
}

function inferAspectRatio(width?: number, height?: number): AspectRatioId {
  if (!width || !height) return '1:1'
  const r = width / height
  if (r > 1.55) return '16:9'
  if (r > 1.18) return '4:3'
  if (r < 0.65) return '9:16'
  if (r < 0.85) return '3:4'
  return '1:1'
}

interface LightboxItem {
  id: string
  title?: string
  imageUrl: string
  prompt: string
  styleId: string | null
  styleLabel: string
  lora?: string | null
  transparent?: boolean
  width: number
  height: number
  aspectRatio: AspectRatioId
  seed?: number
  elapsedMs?: number
  isEdit?: boolean
  isCreation: boolean
}

export function ImagesStudioShell({ userScope = 'guest' }: { userScope?: string }) {
  const [viewMode, setViewMode] = useState<'explore' | 'creations'>('explore')
  const [exploreFilter, setExploreFilter] = useState<ExploreFilter>('all')
  const [prompt, setPrompt] = useState('')
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>('transovo-3d-character')
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false)
  const [activeStyleTab, setActiveStyleTab] = useState<ImageStyleTab>('loras')
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('1:1')
  const [count, setCount] = useState<1 | 4 | 8>(1)
  const [transparent, setTransparent] = useState<boolean>(false)
  const [referenceImage, setReferenceImage] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  const [generating, setGenerating] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [activeResults, setActiveResults] = useState<StoredCreation[]>([])
  const [creations, setCreations] = useState<StoredCreation[]>([])
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null)
  const [lightboxBackdrop, setLightboxBackdrop] = useState<'checker' | 'light' | 'dark'>('checker')

  const [loraScroll, setLoraScroll] = useState({ canLeft: false, canRight: true })

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const dockRef = useRef<HTMLDivElement | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const loraStripRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const transparentManuallyToggledRef = useRef(false)
  const creationsRef = useRef<StoredCreation[]>([])
  const activeResultsRef = useRef<StoredCreation[]>([])
  const pendingDeletesRef = useRef<
    Map<
      string,
      {
        item: StoredCreation
        timerId: number
        wasInActiveResults: boolean
        creationsIndex: number
        activeIndex: number
      }
    >
  >(new Map())

  creationsRef.current = creations
  activeResultsRef.current = activeResults

  const selectedStyle = useMemo(() => getStyleById(selectedStyleId), [selectedStyleId])
  const tabStyles = useMemo(() => getStylesForTab(activeStyleTab), [activeStyleTab])

  const filteredShowcase = useMemo(() => {
    if (exploreFilter === 'all') return SHOWCASE_ITEMS
    return SHOWCASE_ITEMS.filter((item) => item.category === exploreFilter)
  }, [exploreFilter])

  useEffect(() => {
    let active = true
    loadCreations(userScope).then((items) => {
      if (active) setCreations(items)
    })
    return () => {
      active = false
    }
  }, [userScope])

  useEffect(() => {
    const handoff = consumeStudioHandoff()
    if (handoff) {
      if (handoff.prompt) setPrompt(handoff.prompt)
      if (handoff.imageUrl) setReferenceImage(handoff.imageUrl)
      if (typeof handoff.transparent === 'boolean') setTransparent(handoff.transparent)
      if (handoff.styleId) setSelectedStyleId(handoff.styleId)
    }
  }, [])

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0)
      return
    }
    const start = Date.now()
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000))
    }, 500)
    return () => window.clearInterval(id)
  }, [generating])

  useEffect(() => {
    if (!lightboxItem) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxItem(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxItem])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = String(Math.min(el.scrollHeight, 144)) + 'px'
  }, [prompt])

  const syncLoraScroll = useCallback(() => {
    const el = loraStripRef.current
    if (!el) return
    setLoraScroll({
      canLeft: el.scrollLeft > 4,
      canRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    })
  }, [])

  useEffect(() => {
    syncLoraScroll()
    window.addEventListener('resize', syncLoraScroll)
    return () => window.removeEventListener('resize', syncLoraScroll)
  }, [syncLoraScroll])

  useEffect(() => {
    const pendingMap = pendingDeletesRef.current
    return () => {
      for (const [id, entry] of pendingMap.entries()) {
        window.clearTimeout(entry.timerId)
        void deleteCreation(id, userScope)
      }
      pendingMap.clear()
    }
  }, [userScope])

  const scrollLoraStrip = useCallback((delta: number) => {
    loraStripRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
  }, [])

  const handleSelectStyle = useCallback(
    (style: ImageStylePreset | null) => {
      const currentStyle = getStyleById(selectedStyleId)
      const isClearing = !style || selectedStyleId === style.id
      if (isClearing) {
        setSelectedStyleId(null)
        if (currentStyle?.autoTransparent && !transparentManuallyToggledRef.current) {
          setTransparent(false)
        }
        transparentManuallyToggledRef.current = false
        return
      }
      setSelectedStyleId(style.id)
      transparentManuallyToggledRef.current = false
      setTransparent(Boolean(style.autoTransparent))
    },
    [selectedStyleId],
  )

  const handleFilePicked = useCallback((file: File | null | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP image to edit.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setReferenceImage(String(reader.result || ''))
      setErrorMsg(null)
      textareaRef.current?.focus()
    }
    reader.readAsDataURL(file)
  }, [])

  const handleGenerate = useCallback(
    async (overrides?: {
      prompt?: string
      styleId?: string | null
      aspectRatio?: AspectRatioId
      count?: 1 | 4 | 8
      transparent?: boolean
      referenceImage?: string | null
      seed?: number
    }) => {
      const effectivePrompt = (overrides?.prompt ?? prompt).trim()
      if (!effectivePrompt) {
        setErrorMsg('Describe what you want to create, or click Use prompt on any showcase piece below.')
        textareaRef.current?.focus()
        return
      }

      const targetStyleId = overrides?.styleId !== undefined ? overrides.styleId : selectedStyleId
      const targetStyle = getStyleById(targetStyleId)
      const targetAspect = overrides?.aspectRatio ?? aspectRatio
      const targetCount = overrides?.count ?? count
      const targetTransparent = overrides?.transparent !== undefined ? overrides.transparent : transparent
      const targetRef = overrides?.referenceImage !== undefined ? overrides.referenceImage : referenceImage

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      setErrorMsg(null)
      setGenerating(true)
      setProgressPct(0)
      setProgressPct(10)
      setProgressText(
        targetRef
          ? 'Preparing your reference image…'
          : targetStyle?.lora
            ? 'Loading ' + targetStyle.name + ' style model…'
            : 'Setting up your studio…',
      )

      try {
        const res = await fetch('/api/images/generate?stream=1', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          body: JSON.stringify({
            prompt: effectivePrompt,
            styleId: targetStyle?.id ?? null,
            lora: targetStyle?.lora ?? null,
            loraScale: targetStyle?.loraScale ?? null,
            aspectRatio: targetAspect,
            count: targetCount,
            transparent: targetTransparent,
            referenceImageBase64: targetRef,
            seed: overrides?.seed ?? null,
          }),
          signal: controller.signal,
        })

        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new CustomerSafeImageError(data.error || 'We ran into a hiccup creating your image. Please try again.')
        }

        const reader = res.body?.getReader()
        if (!reader) throw new CustomerSafeImageError('Connection hiccup while rendering your images. Please try again.')

        const decoder = new TextDecoder()
        let buffer = ''
        let finalImages: StoredCreation[] = []
        // Batch-1 images streamed via partialImages (8x); merged on an incremental done (DEF-08).
        const partialImages: StoredCreation[] = []
        const dedupeById = (items: StoredCreation[]) => {
          const seen = new Set<string>()
          return items.filter((img) => {
            if (seen.has(img.id)) return false
            seen.add(img.id)
            return true
          })
        }

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })

          const events = buffer.split('\n\n')
          buffer = events.pop() ?? ''

          for (const raw of events) {
            const lines = raw.split('\n')
            let eventName = 'message'
            let dataStr = ''
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim()
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
            }
            if (!dataStr) continue
            const payload = JSON.parse(dataStr)

            if (eventName === 'progress') {
              if (typeof payload.progress === 'number') {
                setProgressPct((prev) => Math.max(prev, Math.min(100, payload.progress)))
              }
              if (typeof payload.message === 'string') setProgressText(payload.message)
            } else if (eventName === 'partialImages' && Array.isArray(payload.images)) {
              const mapped: StoredCreation[] = payload.images.map((img: StoredCreation) => ({
                ...img,
                referenceImageUrl: targetRef,
              }))
              partialImages.splice(0, partialImages.length, ...dedupeById([...partialImages, ...mapped]))
              setActiveResults((prev) => dedupeById([...mapped, ...prev]).slice(0, 8))
            } else if (eventName === 'done' && Array.isArray(payload.images)) {
              const doneImages: StoredCreation[] = payload.images.map((img: StoredCreation) => ({
                ...img,
                referenceImageUrl: targetRef,
              }))
              finalImages =
                payload.incremental === true ? dedupeById([...partialImages, ...doneImages]) : doneImages
              setProgressPct(100)
              setProgressText('Ready in your gallery')
            } else if (eventName === 'error') {
              throw new CustomerSafeImageError(payload.error || 'Unable to create your image right now.')
            }
          }
        }

        if (finalImages.length > 0) {
          setActiveResults(finalImages)
          const updated = await saveCreations(finalImages, userScope)
          setCreations(updated)
          setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          }, 80)
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
        setErrorMsg(toCustomerSafeImageError(err))
      } finally {
        setGenerating(false)
      }
    },
    [aspectRatio, count, prompt, referenceImage, selectedStyleId, transparent, userScope],
  )

  const focusDock = useCallback(() => {
    dockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => textareaRef.current?.focus(), 180)
  }, [])

  const handleUsePrompt = useCallback(
    (item: { prompt: string; styleId: string | null; aspectRatio?: AspectRatioId; transparent?: boolean }) => {
      setPrompt(item.prompt)
      setSelectedStyleId(item.styleId)
      if (item.aspectRatio) setAspectRatio(item.aspectRatio)
      transparentManuallyToggledRef.current = false
      setTransparent(Boolean(item.transparent))
      setReferenceImage(null)
      setLightboxItem(null)
      focusDock()
    },
    [focusDock],
  )

  const handleRemix = useCallback(
    (item: { prompt: string; styleId: string | null; aspectRatio?: AspectRatioId; transparent?: boolean }) => {
      const nextAspect = item.aspectRatio ?? '1:1'
      const nextTransparent = Boolean(item.transparent)
      setPrompt(item.prompt)
      setSelectedStyleId(item.styleId)
      setAspectRatio(nextAspect)
      transparentManuallyToggledRef.current = false
      setTransparent(nextTransparent)
      setReferenceImage(null)
      setLightboxItem(null)
      void handleGenerate({
        prompt: item.prompt,
        styleId: item.styleId,
        aspectRatio: nextAspect,
        count,
        transparent: nextTransparent,
        referenceImage: null,
      })
    },
    [count, handleGenerate],
  )

  const handleEditSource = useCallback(
    async (item: { imageUrl: string; prompt: string; styleId: string | null; transparent?: boolean }) => {
      try {
        const dataUrl = await urlToDataUrl(item.imageUrl)
        setReferenceImage(dataUrl)
        setPrompt(item.prompt)
        setSelectedStyleId(item.styleId)
        transparentManuallyToggledRef.current = false
        setTransparent(Boolean(item.transparent))
        setLightboxItem(null)
        focusDock()
      } catch {
        setErrorMsg('Could not load that image into Edit mode. Try uploading a local image instead.')
      }
    },
    [focusDock],
  )

  const handleDeleteCreation = useCallback(
    (id: string) => {
      if (pendingDeletesRef.current.has(id)) return
      const creationsIndex = creationsRef.current.findIndex((x) => x.id === id)
      const activeIndex = activeResultsRef.current.findIndex((x) => x.id === id)
      const item =
        (creationsIndex !== -1 ? creationsRef.current[creationsIndex] : null) ??
        (activeIndex !== -1 ? activeResultsRef.current[activeIndex] : null)
      if (!item) return

      setCreations((prev) => prev.filter((x) => x.id !== id))
      setActiveResults((prev) => prev.filter((x) => x.id !== id))
      setLightboxItem((prev) => (prev?.id === id ? null : prev))

      const timerId = window.setTimeout(() => {
        pendingDeletesRef.current.delete(id)
        void deleteCreation(id, userScope)
      }, 5000)

      pendingDeletesRef.current.set(id, {
        item,
        timerId,
        wasInActiveResults: activeIndex !== -1,
        creationsIndex,
        activeIndex,
      })

      toast('Deleted', {
        duration: 5000,
        action: {
          label: 'Undo',
          onClick: () => {
            const pending = pendingDeletesRef.current.get(id)
            if (!pending) return
            window.clearTimeout(pending.timerId)
            pendingDeletesRef.current.delete(id)
            setCreations((prev) => {
              if (prev.some((x) => x.id === id)) return prev
              const next = [...prev]
              const insertAt = Math.max(0, Math.min(pending.creationsIndex, next.length))
              next.splice(insertAt, 0, pending.item)
              return next
            })
            if (pending.wasInActiveResults) {
              setActiveResults((prev) => {
                if (prev.some((x) => x.id === id)) return prev
                const next = [...prev]
                const insertAt = Math.max(0, Math.min(pending.activeIndex, next.length))
                next.splice(insertAt, 0, pending.item)
                return next
              })
            }
          },
        },
      })
    },
    [userScope],
  )

  const openShowcaseLightbox = useCallback((item: ShowcaseItem) => {
    setLightboxBackdrop(item.transparent ? 'checker' : 'light')
    setLightboxItem({
      id: item.id,
      title: item.title,
      imageUrl: item.imageUrl,
      prompt: item.prompt,
      styleId: item.styleId,
      styleLabel: item.styleLabel,
      lora: item.lora ?? null,
      transparent: item.transparent,
      width: item.width,
      height: item.height,
      aspectRatio: item.aspectRatio,
      isCreation: false,
    })
  }, [])

  const openCreationLightbox = useCallback((item: StoredCreation) => {
    const style = getStyleById(item.styleId)
    setLightboxBackdrop(item.transparent ? 'checker' : 'light')
    setLightboxItem({
      id: item.id,
      imageUrl: item.dataUrl,
      prompt: item.prompt,
      styleId: item.styleId,
      styleLabel: style?.name ?? 'Transovo Studio',
      lora: item.lora ?? style?.lora ?? null,
      transparent: item.transparent,
      width: item.width,
      height: item.height,
      aspectRatio: inferAspectRatio(item.width, item.height),
      seed: item.seed,
      elapsedMs: item.elapsedMs,
      isEdit: item.isEdit,
      isCreation: true,
    })
  }, [])

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-background text-foreground">
      <StudioAtmosphere />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          handleFilePicked(e.target.files?.[0])
          e.currentTarget.value = ''
        }}
      />

      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <SidebarTrigger className="lg:hidden" />
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1652f0]/10 text-[#1652f0]">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <h1 className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.02em] text-foreground">
                Images<span className="hidden sm:inline"> Studio</span>
              </h1>
            </div>
          </div>

          <nav
            aria-label="Gallery view"
            className="flex shrink-0 items-center rounded-full border border-border/80 bg-muted/50 p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('explore')}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-all sm:px-3.5',
                viewMode === 'explore'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => setViewMode('creations')}
              className={cn(
                'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-all sm:gap-1.5 sm:px-3.5',
                viewMode === 'creations'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>
                <span className="hidden sm:inline">My </span>Creations
              </span>
              {creations.length > 0 && (
                <span className="rounded-full bg-[#1652f0]/12 px-1.5 py-0.2 text-[10px] font-semibold text-[#1652f0]">
                  {creations.length}
                </span>
              )}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload to Edit"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition hover:border-[#1652f0]/40 hover:bg-accent/50 sm:px-3"
          >
            <Upload className="h-3.5 w-3.5 text-[#1652f0]" />
            <span className="hidden sm:inline">Upload to Edit</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-8 px-4 pt-6 pb-20 sm:px-6 sm:pt-8">
        <section className="mx-auto w-full max-w-4xl space-y-5">
          <div className="space-y-1.5 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#1652f0]/20 bg-[#1652f0]/[0.06] px-3 py-1 text-[11px] font-medium text-[#1652f0]">
              <Sparkles className="h-3 w-3" />
              <span>7 Custom Trained Styles · Native Transparent PNGs</span>
            </div>
            <h2 className="text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">
              Art-directed visuals in seconds.
            </h2>
            <p className="mx-auto max-w-xl text-sm text-muted-foreground">
              Switch between custom-trained LoRA styles, crisp transparent PNG cutouts, and editorial photography —
              or remix any piece in the gallery below.
            </p>
          </div>

          <div
            ref={dockRef}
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
              'rounded-[24px] border bg-card/95 p-3 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.16)] backdrop-blur-2xl transition-all sm:p-4',
              dragActive ? 'border-[#1652f0] ring-4 ring-[#1652f0]/15' : 'border-border/80',
            )}
          >
            {referenceImage && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[#1652f0]/25 bg-[#1652f0]/[0.04] px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <img
                    src={referenceImage}
                    alt="Reference image to edit"
                    className="h-10 w-10 shrink-0 rounded-lg border border-border/60 object-cover"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">Editing reference image</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      Describe what to change, restyle, or refine
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReferenceImage(null)}
                  className="rounded-full p-1.5 text-muted-foreground transition hover:bg-background hover:text-foreground"
                  aria-label="Clear reference image"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <textarea
                  ref={textareaRef}
                  value={prompt}
                  maxLength={2000}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !generating) {
                      e.preventDefault()
                      void handleGenerate()
                    }
                  }}
                  rows={2}
                  placeholder={
                    selectedStyle
                      ? 'Describe your ' + selectedStyle.name + '… e.g. "' + selectedStyle.samplePrompt + '"'
                      : 'Describe the artwork, logo, portrait, or scene you want to create…'
                  }
                  className="w-full resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                />
                {prompt.length > 1500 && (
                  <div
                    className={cn(
                      'px-1.5 text-right text-[11px] tabular-nums',
                      prompt.length >= 1900 ? 'font-medium text-amber-600' : 'text-muted-foreground',
                    )}
                  >
                    {prompt.length.toLocaleString()} / 2,000
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2">
                {generating ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition hover:bg-muted"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1652f0] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(22,82,240,0.75)] transition hover:bg-[#1245cc] active:scale-[0.99]"
                  >
                    <Wand2 className="h-4 w-4" />
                    <span>{referenceImage ? 'Apply Edit' : 'Create'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 border-t border-border/60 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground">
                  <span className="uppercase tracking-[0.08em]">Custom LoRA Styles</span>
                  {selectedStyle && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#1652f0]/10 px-2 py-0.5 text-[11px] font-semibold text-[#1652f0]">
                      {selectedStyle.name}
                      <button
                        type="button"
                        onClick={() => handleSelectStyle(null)}
                        aria-label="Clear selected style"
                        className="ml-0.5 rounded-full hover:bg-[#1652f0]/15"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setStyleDrawerOpen((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>All Styles ({IMAGE_STYLES.length})</span>
                  {styleDrawerOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              </div>

              <div className="relative">
                {loraScroll.canLeft && (
                  <>
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-card via-card/85 to-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => scrollLoraStrip(-260)}
                      aria-label="Scroll styles left"
                      className="absolute top-1/2 left-1 z-20 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-background/95 text-foreground shadow-sm backdrop-blur-sm transition hover:bg-background md:flex"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  </>
                )}
                {loraScroll.canRight && (
                  <>
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-card via-card/85 to-transparent"
                    />
                    <button
                      type="button"
                      onClick={() => scrollLoraStrip(260)}
                      aria-label="Scroll styles right"
                      className="absolute top-1/2 right-1 z-20 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-border/80 bg-background/95 text-foreground shadow-sm backdrop-blur-sm transition hover:bg-background md:flex"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
                <div
                  ref={loraStripRef}
                  onScroll={syncLoraScroll}
                  className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                {LORA_STYLES.map((style) => {
                  const active = selectedStyleId === style.id
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => handleSelectStyle(style)}
                      data-lora-style={style.id}
                      className={cn(
                        'group relative flex shrink-0 items-center gap-2 rounded-xl border p-1.5 pr-3 text-left transition-all',
                        active
                          ? 'border-[#1652f0] bg-[#1652f0]/[0.06] ring-1 ring-[#1652f0]/30'
                          : 'border-border/70 bg-background/80 hover:border-border hover:bg-muted/40',
                      )}
                    >
                      <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-border/50 bg-muted">
                        <img
                          src={style.thumbnail}
                          alt={style.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="eager"
                        />
                        {active && (
                          <span className="absolute right-0.5 bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#1652f0] text-white shadow-xs">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="max-w-[126px] truncate text-xs font-semibold text-foreground">
                          {style.name}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {style.autoTransparent ? 'LoRA · PNG' : 'Custom LoRA'}
                        </div>
                      </div>
                    </button>
                  )
                })}
                </div>
              </div>

              {styleDrawerOpen && (
                <div className="mt-3 rounded-2xl border border-border/70 bg-muted/25 p-3">
                  <div className="mb-3 flex flex-wrap items-center gap-1.5">
                    {STYLE_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveStyleTab(tab.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition',
                          activeStyleTab === tab.id
                            ? 'bg-foreground text-background'
                            : 'bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <span>{tab.label}</span>
                        {tab.pill && (
                          <span
                            className={cn(
                              'rounded-full px-1.5 py-0.2 text-[10px]',
                              activeStyleTab === tab.id
                                ? 'bg-background/20 text-background'
                                : 'bg-[#1652f0]/10 text-[#1652f0]',
                            )}
                          >
                            {tab.pill}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {tabStyles.map((style) => {
                      const active = selectedStyleId === style.id
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => {
                            handleSelectStyle(style)
                            setStyleDrawerOpen(false)
                          }}
                          className={cn(
                            'flex items-center gap-2 rounded-xl border p-1.5 text-left transition',
                            active
                              ? 'border-[#1652f0] bg-[#1652f0]/[0.07]'
                              : 'border-border/70 bg-background hover:border-border',
                          )}
                        >
                          <img
                            src={style.thumbnail}
                            alt={style.name}
                            className="h-9 w-9 shrink-0 rounded-lg object-cover"
                            loading="lazy"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-foreground">{style.name}</div>
                            <div className="truncate text-[10px] text-muted-foreground">{style.shortDesc}</div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Aspect ratio">
                {ASPECT_RATIOS.map((ar) => {
                  const active = aspectRatio === ar.id
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      onClick={() => setAspectRatio(ar.id)}
                      title={ar.label + ' ' + ar.hint + ' (' + ar.width + '×' + ar.height + ')'}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition',
                        active
                          ? 'bg-foreground text-background shadow-2xs'
                          : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      <RatioGlyph ratio={ar.id} />
                      <span>{ar.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-border/70 bg-muted/40 p-0.5">
                  {([1, 4, 8] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-xs font-medium transition',
                        count === n
                          ? 'bg-background text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {n}×
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    transparentManuallyToggledRef.current = true
                    setTransparent((v) => !v)
                  }}
                  aria-pressed={transparent}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
                    transparent
                      ? 'border-[#1652f0]/40 bg-[#1652f0]/10 text-[#1652f0]'
                      : 'border-border/70 bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  <CheckerIcon className="h-3.5 w-3.5" />
                  <span>Transparent PNG</span>
                </button>
              </div>
            </div>

            {generating && (
              <div className="mt-3 rounded-2xl border border-[#1652f0]/20 bg-[#1652f0]/[0.04] px-3.5 py-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#1652f0]" />
                    {progressText || 'Composing your artwork…'}
                  </span>
                  <span className="tabular-nums text-[11px] font-medium text-muted-foreground">
                    {elapsedSec}s
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1652f0]/15">
                  <div
                    className="h-full rounded-full bg-[#1652f0] transition-all duration-500 ease-out"
                    style={{ width: String(Math.max(10, Math.min(100, progressPct))) + '%' }}
                  />
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>

        {viewMode === 'explore' && activeResults.length > 0 && (
          <section ref={resultsRef} aria-label="Latest creations" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-[#1652f0]" />
                <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">Just Created</h3>
                <span className="text-xs text-muted-foreground">Saved to My Creations</span>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('creations')}
                className="text-xs font-medium text-[#1652f0] hover:underline"
              >
                View all ({creations.length})
              </button>
            </div>
            <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4">
              {activeResults.map((item) => (
                <MasonryCreationCard
                  key={item.id}
                  item={item}
                  onOpen={() => openCreationLightbox(item)}
                  onUsePrompt={() =>
                    handleUsePrompt({
                      prompt: item.prompt,
                      styleId: item.styleId,
                      aspectRatio: inferAspectRatio(item.width, item.height),
                      transparent: item.transparent,
                    })
                  }
                  onRemix={() =>
                    handleRemix({
                      prompt: item.prompt,
                      styleId: item.styleId,
                      aspectRatio: inferAspectRatio(item.width, item.height),
                      transparent: item.transparent,
                    })
                  }
                  onEdit={() =>
                    void handleEditSource({
                      imageUrl: item.dataUrl,
                      prompt: item.prompt,
                      styleId: item.styleId,
                      transparent: item.transparent,
                    })
                  }
                  onDelete={() => handleDeleteCreation(item.id)}
                />
              ))}
            </div>
          </section>
        )}

        {viewMode === 'explore' ? (
          <section aria-label="Curated showcase masonry" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">
                  Editorial Showcase
                </h3>
                <p className="text-xs text-muted-foreground">
                  <span className="[@media(hover:none)]:hidden">
                    Hover any artwork to use its prompt, remix instantly, or open in Edit mode.
                  </span>
                  <span className="hidden [@media(hover:none)]:inline">
                    Tap any artwork to preview, use its prompt, remix, or open in Edit mode.
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPLORE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setExploreFilter(f.id)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-medium transition',
                      exploreFilter === f.id
                        ? 'bg-foreground text-background'
                        : 'border border-border/70 bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              data-testid="masonry-showcase-grid"
              className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4"
            >
              {filteredShowcase.map((item) => (
                <MasonryShowcaseCard
                  key={item.id}
                  item={item}
                  onOpen={() => openShowcaseLightbox(item)}
                  onUsePrompt={() =>
                    handleUsePrompt({
                      prompt: item.prompt,
                      styleId: item.styleId,
                      aspectRatio: item.aspectRatio,
                      transparent: item.transparent,
                    })
                  }
                  onRemix={() =>
                    handleRemix({
                      prompt: item.prompt,
                      styleId: item.styleId,
                      aspectRatio: item.aspectRatio,
                      transparent: item.transparent,
                    })
                  }
                  onEdit={() =>
                    void handleEditSource({
                      imageUrl: item.imageUrl,
                      prompt: item.prompt,
                      styleId: item.styleId,
                      transparent: item.transparent,
                    })
                  }
                />
              ))}
            </div>
          </section>
        ) : (
          <section aria-label="My Creations masonry" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">My Creations</h3>
                <p className="text-xs text-muted-foreground">
                  Private to your account on this device · Click any piece for full-resolution preview.
                </p>
              </div>
            </div>

            {creations.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-muted/20 px-6 py-16 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1652f0]/10 text-[#1652f0]">
                  <ImagePlus className="h-6 w-6" />
                </div>
                <h4 className="text-base font-semibold text-foreground">Your studio gallery is ready</h4>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  Pick one of the 7 custom LoRA styles above and describe your vision, or remix a piece from Explore.
                </p>
                <button
                  type="button"
                  onClick={() => setViewMode('explore')}
                  className="mt-4 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background transition hover:opacity-90"
                >
                  Browse Showcase
                </button>
              </div>
            ) : (
              <div
                data-testid="masonry-creations-grid"
                className="columns-1 gap-4 sm:columns-2 lg:columns-3 xl:columns-4"
              >
                {creations.map((item) => (
                  <MasonryCreationCard
                    key={item.id}
                    item={item}
                    onOpen={() => openCreationLightbox(item)}
                    onUsePrompt={() =>
                      handleUsePrompt({
                        prompt: item.prompt,
                        styleId: item.styleId,
                        aspectRatio: inferAspectRatio(item.width, item.height),
                        transparent: item.transparent,
                      })
                    }
                    onRemix={() =>
                      handleRemix({
                        prompt: item.prompt,
                        styleId: item.styleId,
                        aspectRatio: inferAspectRatio(item.width, item.height),
                        transparent: item.transparent,
                      })
                    }
                    onEdit={() =>
                      void handleEditSource({
                        imageUrl: item.dataUrl,
                        prompt: item.prompt,
                        styleId: item.styleId,
                        transparent: item.transparent,
                      })
                    }
                    onDelete={() => handleDeleteCreation(item.id)}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Artwork preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="relative grid max-h-[92vh] w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-border/80 bg-card shadow-2xl md:grid-cols-[minmax(0,1.4fr)_340px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              aria-label="Close preview"
              className="absolute top-3 right-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm backdrop-blur-md transition hover:bg-background"
            >
              <X className="h-4 w-4" />
            </button>

            <div
              className={cn(
                'relative flex min-h-[280px] items-center justify-center overflow-auto p-4 sm:p-6',
                lightboxBackdrop === 'dark' && 'bg-slate-950',
                lightboxBackdrop === 'light' && 'bg-slate-50',
              )}
              style={lightboxBackdrop === 'checker' ? CHECKERBOARD_STYLE : undefined}
            >
              <img
                src={lightboxItem.imageUrl}
                alt={lightboxItem.prompt}
                className="max-h-[68vh] w-auto max-w-full rounded-xl object-contain shadow-lg"
              />
              {lightboxItem.transparent && (
                <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/90 p-1 text-[11px] font-medium shadow-xs backdrop-blur-md">
                  {(['checker', 'light', 'dark'] as const).map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setLightboxBackdrop(bg)}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 capitalize transition',
                        lightboxBackdrop === bg ? 'bg-foreground text-background' : 'text-muted-foreground',
                      )}
                    >
                      {bg}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-5 overflow-y-auto border-t border-border/70 p-5 md:border-t-0 md:border-l">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-1.5 pr-6">
                  <span className="rounded-full bg-[#1652f0]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1652f0]">
                    {lightboxItem.styleLabel}
                  </span>
                  {lightboxItem.lora && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Custom LoRA
                    </span>
                  )}
                  {lightboxItem.transparent && (
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Transparent PNG
                    </span>
                  )}
                  {lightboxItem.isEdit && (
                    <span className="rounded-full border border-[#1652f0]/25 bg-[#1652f0]/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#1652f0]">
                      Edited
                    </span>
                  )}
                </div>

                {lightboxItem.title && (
                  <h4 className="text-base font-semibold tracking-[-0.02em] text-foreground">
                    {lightboxItem.title}
                  </h4>
                )}

                <div className="space-y-1">
                  <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    Prompt
                  </div>
                  <p className="text-sm leading-relaxed text-foreground">{lightboxItem.prompt}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border/70 bg-muted/30 p-3 text-xs">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Aspect Ratio</div>
                    <div className="font-semibold text-foreground">{lightboxItem.aspectRatio}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Resolution</div>
                    <div className="font-semibold text-foreground">
                      {lightboxItem.width} × {lightboxItem.height}
                    </div>
                  </div>
                  {typeof lightboxItem.seed === 'number' && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Seed</div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-foreground">{lightboxItem.seed}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const targetSeed = lightboxItem.seed
                            setPrompt(lightboxItem.prompt)
                            setSelectedStyleId(lightboxItem.styleId)
                            setAspectRatio(lightboxItem.aspectRatio)
                            transparentManuallyToggledRef.current = false
                            setTransparent(Boolean(lightboxItem.transparent))
                            setReferenceImage(null)
                            setLightboxItem(null)
                            void handleGenerate({
                              prompt: lightboxItem.prompt,
                              styleId: lightboxItem.styleId,
                              aspectRatio: lightboxItem.aspectRatio,
                              count,
                              transparent: Boolean(lightboxItem.transparent),
                              referenceImage: null,
                              seed: targetSeed,
                            })
                          }}
                          className="rounded-full border border-border/80 bg-background px-1.5 py-0.2 text-[10px] font-medium text-[#1652f0] transition hover:border-[#1652f0]/40 hover:bg-[#1652f0]/[0.06]"
                        >
                          Reuse seed
                        </button>
                      </div>
                    </div>
                  )}
                  {typeof lightboxItem.elapsedMs === 'number' && lightboxItem.elapsedMs > 0 && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Render Time</div>
                      <div className="font-semibold text-foreground">
                        {(lightboxItem.elapsedMs / 1000).toFixed(1)}s
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleUsePrompt({
                      prompt: lightboxItem.prompt,
                      styleId: lightboxItem.styleId,
                      aspectRatio: lightboxItem.aspectRatio,
                      transparent: lightboxItem.transparent,
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#1652f0]" />
                  Use prompt
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleRemix({
                      prompt: lightboxItem.prompt,
                      styleId: lightboxItem.styleId,
                      aspectRatio: lightboxItem.aspectRatio,
                      transparent: lightboxItem.transparent,
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1652f0] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1245cc]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Remix
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleEditSource({
                      imageUrl: lightboxItem.imageUrl,
                      prompt: lightboxItem.prompt,
                      styleId: lightboxItem.styleId,
                      transparent: lightboxItem.transparent,
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      lightboxItem.imageUrl,
                      getImageDownloadFilename(lightboxItem.id, lightboxItem.imageUrl),
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                {lightboxItem.isCreation && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCreation(lightboxItem.id)}
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete creation
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MasonryShowcaseCard({
  item,
  onOpen,
  onUsePrompt,
  onRemix,
  onEdit,
}: {
  item: ShowcaseItem
  onOpen: () => void
  onUsePrompt: () => void
  onRemix: () => void
  onEdit: () => void
}) {
  return (
    <article
      data-aspect={item.aspectRatio}
      className="group relative mb-4 break-inside-avoid overflow-hidden rounded-2xl border border-border/75 bg-card shadow-[0_8px_30px_-18px_rgba(15,23,42,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_50px_-24px_rgba(15,23,42,0.3)]"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
        className="relative block w-full cursor-pointer overflow-hidden bg-muted/30"
      >
        <img
          src={item.imageUrl}
          alt={item.title}
          width={item.width}
          height={item.height}
          loading="lazy"
          className="block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        />

        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-white/25 bg-slate-950/60 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {item.styleLabel}
          </span>
          {item.transparent && (
            <span className="rounded-full border border-white/25 bg-[#1652f0]/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
              PNG
            </span>
          )}
        </div>

        <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md">
            {item.aspectRatio}
          </span>
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md">
            <Expand className="h-3 w-3" />
          </span>
        </div>

        <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:hidden">
          <p className="mb-2.5 line-clamp-2 text-xs leading-snug text-white/95">{item.prompt}</p>
          <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={onUsePrompt}
              className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 shadow-xs transition hover:bg-white"
            >
              <Sparkles className="h-3 w-3 text-[#1652f0]" />
              Use prompt
            </button>
            <button
              type="button"
              onClick={onRemix}
              className="inline-flex items-center gap-1 rounded-full bg-[#1652f0] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#1245cc]"
            >
              <RefreshCw className="h-3 w-3" />
              Remix
            </button>
            <button
              type="button"
              onClick={onEdit}
              title="Edit this image"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(item.imageUrl, getImageDownloadFilename(item.id, item.imageUrl))}
              title="Download"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Download className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div
          className="absolute right-2.5 bottom-2.5 hidden items-center gap-1 rounded-full border border-white/20 bg-slate-950/75 p-1 backdrop-blur-md [@media(hover:none)]:flex"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onUsePrompt}
            aria-label="Use prompt"
            title="Use prompt"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-slate-900"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#1652f0]" />
          </button>
          <button
            type="button"
            onClick={onRemix}
            aria-label="Remix"
            title="Remix"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1652f0] text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label="Edit this image"
            title="Edit this image"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(item.imageUrl, getImageDownloadFilename(item.id, item.imageUrl))}
            aria-label="Download"
            title="Download"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  )
}

function MasonryCreationCard({
  item,
  onOpen,
  onUsePrompt,
  onRemix,
  onEdit,
  onDelete,
}: {
  item: StoredCreation
  onOpen: () => void
  onUsePrompt: () => void
  onRemix: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const style = getStyleById(item.styleId)
  const ratio = inferAspectRatio(item.width, item.height)

  return (
    <article
      data-aspect={ratio}
      className="group relative mb-4 break-inside-avoid overflow-hidden rounded-2xl border border-border/75 bg-card shadow-[0_8px_30px_-18px_rgba(15,23,42,0.22)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_50px_-24px_rgba(15,23,42,0.3)]"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        style={item.transparent ? CHECKERBOARD_STYLE : undefined}
        className="relative block w-full cursor-pointer overflow-hidden bg-muted/30"
      >
        <img
          src={item.dataUrl}
          alt={item.prompt}
          width={item.width || 1024}
          height={item.height || 1024}
          className="block h-auto w-full transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        />

        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-white/25 bg-slate-950/60 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {style?.name ?? 'Transovo Studio'}
          </span>
          {item.transparent && (
            <span className="rounded-full border border-white/25 bg-[#1652f0]/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
              PNG
            </span>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-3 pt-12 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:hidden">
          <p className="mb-2.5 line-clamp-2 text-xs leading-snug text-white/95">{item.prompt}</p>
          <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={onUsePrompt}
              className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 transition hover:bg-white"
            >
              <Sparkles className="h-3 w-3 text-[#1652f0]" />
              Use prompt
            </button>
            <button
              type="button"
              onClick={onRemix}
              className="inline-flex items-center gap-1 rounded-full bg-[#1652f0] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#1245cc]"
            >
              <RefreshCw className="h-3 w-3" />
              Remix
            </button>
            <button
              type="button"
              onClick={onEdit}
              title="Edit"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Pencil className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(item.dataUrl, getImageDownloadFilename(item.id, item.dataUrl))}
              title="Download"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
            >
              <Download className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Delete"
              className="ml-auto inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white/25 bg-red-500/75 text-white backdrop-blur-md transition hover:bg-red-500"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div
          className="absolute right-2.5 bottom-2.5 hidden items-center gap-1 rounded-full border border-white/20 bg-slate-950/75 p-1 backdrop-blur-md [@media(hover:none)]:flex"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onRemix}
            aria-label="Remix"
            title="Remix"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1652f0] text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label="Edit"
            title="Edit"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(item.dataUrl, getImageDownloadFilename(item.id, item.dataUrl))}
            aria-label="Download"
            title="Download"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete"
            title="Delete"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-500/85 text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  )
}
