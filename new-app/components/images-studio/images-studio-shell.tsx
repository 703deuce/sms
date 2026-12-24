'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dices,
  ImagePlus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  ASPECT_RATIOS,
  AUTO_SURPRISE_PROMPTS,
  IMAGE_STYLES,
  LORA_STYLES,
  QUICK_EDIT_CHIPS,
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
  clearCreations,
  consumeStudioHandoff,
  deleteCreation,
  loadCreations,
  saveCreations,
  type StoredCreation,
} from '@/lib/image-gallery-db'
import { CustomerSafeImageError, toCustomerSafeImageError } from '@/lib/image-error-copy'
import { cn } from '@/lib/utils'
import {
  buildImageGeneratePayload,
  mergeStreamedImageBatch,
  resolveStudioUrlParams,
} from '@/lib/images-studio-protocol'
import {
  EXPLORE_FILTERS,
  inferAspectRatio,
  type ExploreFilter,
  type LightboxItem,
  type PendingGenerationJob,
} from '@/components/images-studio/images-studio-types'
import {
  GenerationSkeletonCard,
  MasonryCreationCard,
  MasonryShowcaseCard,
} from '@/components/images-studio/masonry-cards'
import { ImagesLightbox } from '@/components/images-studio/images-lightbox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

function CheckerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="1.5" y="1.5" width="13" height="13" rx="3" stroke="currentColor" strokeWidth="1.25" />
      <rect x="2.5" y="2.5" width="5.5" height="5.5" fill="currentColor" fillOpacity="0.28" />
      <rect x="8" y="8" width="5.5" height="5.5" fill="currentColor" fillOpacity="0.28" />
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
  return <span aria-hidden="true" className={cn('inline-block rounded-[2px] border-[1.5px] border-current', dims[ratio])} />
}

function StudioAtmosphere() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(64% 48% at 14% 0%, rgba(22, 82, 240, 0.085) 0%, rgba(22, 82, 240, 0) 68%), radial-gradient(52% 44% at 88% 6%, rgba(56, 189, 248, 0.09) 0%, rgba(56, 189, 248, 0) 66%), linear-gradient(180deg, #f8fbff 0%, #ffffff 34%, #fafcff 100%)',
        }}
      />
    </div>
  )
}

function showcaseToLightbox(item: ShowcaseItem): LightboxItem {
  return {
    id: item.id,
    imageUrl: item.imageUrl,
    prompt: item.prompt,
    styleId: item.styleId,
    styleLabel: item.styleLabel,
    lora: item.lora ?? null,
    width: item.width,
    height: item.height,
    aspectRatio: item.aspectRatio,
    transparent: item.transparent,
    title: item.title,
    isCreation: false,
  }
}

function creationToLightbox(item: StoredCreation): LightboxItem {
  const style = getStyleById(item.styleId)
  return {
    id: item.id,
    imageUrl: item.dataUrl,
    prompt: item.prompt,
    styleId: item.styleId,
    styleLabel: style?.name ?? (item.isEdit ? 'Edited Image' : 'Studio Creation'),
    lora: item.lora ?? style?.lora ?? null,
    width: item.width,
    height: item.height,
    aspectRatio: inferAspectRatio(item.width, item.height),
    transparent: item.transparent,
    seed: item.seed,
    elapsedMs: item.elapsedMs,
    isCreation: true,
    isEdit: item.isEdit,
  }
}

export function ImagesStudioShell({ userScope = 'guest' }: { userScope?: string }) {
  const [viewMode, setViewMode] = useState<'explore' | 'creations'>('explore')
  const [exploreFilter, setExploreFilter] = useState<ExploreFilter>('all')
  const [showcaseQuery, setShowcaseQuery] = useState('')
  const [creationsQuery, setCreationsQuery] = useState('')
  const [creationsFilter, setCreationsFilter] = useState<'all' | 'transparent'>('all')
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)

  // IMG-UX-002: Default to Auto (null) — never silently lock a style on fresh load
  const [prompt, setPrompt] = useState('')
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null)
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false)
  const [activeStyleTab, setActiveStyleTab] = useState<ImageStyleTab>('loras')
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('1:1')
  const [count, setCount] = useState<1 | 4 | 8>(1)
  const [transparent, setTransparent] = useState<boolean>(false)
  const [referenceImage, setReferenceImage] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [composerFocused, setComposerFocused] = useState(false)
  const [surpriseIndex, setSurpriseIndex] = useState(0)

  const [generating, setGenerating] = useState(false)
  const [pendingJob, setPendingJob] = useState<PendingGenerationJob | null>(null)
  const [progressPct, setProgressPct] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [activeResults, setActiveResults] = useState<StoredCreation[]>([])
  const [creations, setCreations] = useState<StoredCreation[]>([])
  const [lightboxContext, setLightboxContext] = useState<{ items: LightboxItem[]; index: number } | null>(null)

  const [styleScroll, setStyleScroll] = useState({ canLeft: false, canRight: true })
  const [heroVisible, setHeroVisible] = useState(true)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const dockInputRef = useRef<HTMLInputElement | null>(null)
  const heroComposerRef = useRef<HTMLDivElement | null>(null)
  const resultsRef = useRef<HTMLDivElement | null>(null)
  const styleStripRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const cancelRequestedRef = useRef(false)
  const transparentManuallyToggledRef = useRef(false)
  const creationsRef = useRef<StoredCreation[]>([])
  const activeResultsRef = useRef<StoredCreation[]>([])
  const pendingDeletesRef = useRef<
    Map<string, { timerId: number; item: StoredCreation; wasInResults: boolean }>
  >(new Map())

  creationsRef.current = creations
  activeResultsRef.current = activeResults

  const selectedStyle = useMemo(() => getStyleById(selectedStyleId), [selectedStyleId])
  const tabStyles = useMemo(() => getStylesForTab(activeStyleTab), [activeStyleTab])

  const ghostSuggestion = useMemo(() => {
    if (referenceImage) return QUICK_EDIT_CHIPS[0]?.prompt ?? ''
    if (selectedStyle) return selectedStyle.samplePrompt
    return AUTO_SURPRISE_PROMPTS[surpriseIndex % AUTO_SURPRISE_PROMPTS.length]
  }, [referenceImage, selectedStyle, surpriseIndex])

  const filteredShowcase = useMemo(() => {
    const q = showcaseQuery.trim().toLowerCase()
    return SHOWCASE_ITEMS.filter((item) => {
      if (exploreFilter !== 'all' && item.category !== exploreFilter) return false
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        item.styleLabel.toLowerCase().includes(q)
      )
    })
  }, [exploreFilter, showcaseQuery])

  const filteredCreations = useMemo(() => {
    const q = creationsQuery.trim().toLowerCase()
    return creations.filter((item) => {
      if (creationsFilter === 'transparent' && !item.transparent) return false
      if (!q) return true
      const styleName = getStyleById(item.styleId)?.name.toLowerCase() ?? ''
      const styleLabel = item.styleLabel?.toLowerCase() ?? ''
      return (
        item.prompt.toLowerCase().includes(q) ||
        styleName.includes(q) ||
        styleLabel.includes(q)
      )
    })
  }, [creations, creationsFilter, creationsQuery])

  useEffect(() => {
    let active = true
    loadCreations(userScope).then((items) => {
      if (active) setCreations(items)
    })
    return () => {
      active = false
    }
  }, [userScope])

  const pendingAutorunRef = useRef<{
    prompt: string
    styleId: string | null
    aspectRatio?: AspectRatioId
    transparent?: boolean
  } | null>(null)

  // Consume URL query params (?prompt=&style=&ratio=&transparent=&autorun=1&src=) OR studio handoff
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const parsed = resolveStudioUrlParams(window.location.search, getStyleById, ASPECT_RATIOS)
      if (parsed.hasUrlParams) {
        if (parsed.prompt) setPrompt(parsed.prompt)
        if (parsed.styleId) setSelectedStyleId(parsed.styleId)
        if (parsed.aspectRatio) setAspectRatio(parsed.aspectRatio)
        if (parsed.transparent) setTransparent(true)
        if (parsed.autorun && parsed.prompt) {
          pendingAutorunRef.current = {
            prompt: parsed.prompt,
            styleId: parsed.styleId,
            aspectRatio: parsed.aspectRatio,
            transparent: parsed.transparent,
          }
        }
        window.history.replaceState(null, '', '/images')
        return
      }
    }
    const handoff = consumeStudioHandoff()
    if (handoff) {
      if (handoff.prompt) setPrompt(handoff.prompt)
      if (handoff.imageUrl) setReferenceImage(handoff.imageUrl)
      if (typeof handoff.transparent === 'boolean') setTransparent(handoff.transparent)
      if (handoff.styleId) setSelectedStyleId(handoff.styleId)
    }
  }, [])

  // Active generation elapsed timer only (never runs when idle)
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

  // IMG-UX-008: Observe hero composer to toggle floating bottom composer dock
  useEffect(() => {
    const el = heroComposerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) setHeroVisible(entry.isIntersecting)
      },
      { threshold: 0.05 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = String(Math.min(el.scrollHeight, 128)) + 'px'
  }, [prompt])

  const syncStyleScroll = useCallback(() => {
    const el = styleStripRef.current
    if (!el) return
    setStyleScroll({
      canLeft: el.scrollLeft > 4,
      canRight: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    })
  }, [])

  useEffect(() => {
    syncStyleScroll()
    window.addEventListener('resize', syncStyleScroll)
    return () => window.removeEventListener('resize', syncStyleScroll)
  }, [syncStyleScroll, styleDrawerOpen])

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

  const scrollStyleStrip = useCallback((delta: number) => {
    styleStripRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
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

  const handleSurpriseMe = useCallback(() => {
    const nextIdx = surpriseIndex + 1
    setSurpriseIndex(nextIdx)
    if (selectedStyle) {
      const pool = [
        selectedStyle.samplePrompt,
        ...AUTO_SURPRISE_PROMPTS,
      ]
      setPrompt(pool[nextIdx % pool.length])
    } else {
      setPrompt(AUTO_SURPRISE_PROMPTS[nextIdx % AUTO_SURPRISE_PROMPTS.length])
    }
    textareaRef.current?.focus()
  }, [selectedStyle, surpriseIndex])

  const handleFilePicked = useCallback((file: File | null | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP image to edit.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setReferenceImage(String(reader.result || ''))
      setPrompt('')
      setErrorMsg(null)
      textareaRef.current?.focus()
    }
    reader.readAsDataURL(file)
  }, [])

  const handleCancelGeneration = useCallback(() => {
    cancelRequestedRef.current = true
    abortRef.current?.abort()
    setGenerating(false)
    setPendingJob(null)
    setProgressPct(0)
    setProgressText('')
    setErrorMsg(null)
    toast.message('Generation cancelled')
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
        setErrorMsg('Describe what you want to create, or tap Surprise me for inspiration.')
        if (heroVisible) textareaRef.current?.focus()
        else dockInputRef.current?.focus()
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
      cancelRequestedRef.current = false

      setErrorMsg(null)
      setGenerating(true)
      setPendingJob({
        count: targetCount,
        aspectRatio: targetAspect,
        prompt: effectivePrompt,
        styleName: targetStyle?.name ?? null,
      })
      setProgressPct(10)
      setProgressText(
        targetRef
          ? 'Preparing your reference image…'
          : targetStyle
            ? 'Preparing ' + targetStyle.name + '…'
            : 'Preparing studio…',
      )

      try {
        const res = await fetch('/api/images/generate?stream=1', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          body: JSON.stringify(
            buildImageGeneratePayload({
              prompt: effectivePrompt,
              style: targetStyle,
              aspectRatio: targetAspect,
              count: targetCount,
              transparent: targetTransparent,
              referenceImage: targetRef,
              seed: overrides?.seed,
            }),
          ),
          signal: controller.signal,
        })

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          throw new CustomerSafeImageError(
            typeof errData?.error === 'string'
              ? errData.error
              : 'Our image studio hit a brief snag. Please try again.',
          )
        }

        if (!res.body) {
          throw new CustomerSafeImageError('Connection interrupted while rendering. Please try again.')
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let eventName = 'message'
        let receivedImages: StoredCreation[] = []

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const rawLine of lines) {
            const line = rawLine.trimEnd()
            if (!line) {
              eventName = 'message'
              continue
            }
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
              continue
            }
            if (!line.startsWith('data:')) continue
            const jsonStr = line.slice(5).trim()
            if (!jsonStr) continue
            let payload: Record<string, unknown>
            try {
              payload = JSON.parse(jsonStr) as Record<string, unknown>
            } catch {
              continue
            }

            if (eventName === 'progress') {
              if (typeof payload.progress === 'number') setProgressPct(payload.progress)
              if (typeof payload.message === 'string') setProgressText(payload.message)
            } else if (eventName === 'partialImages') {
              const batch = Array.isArray(payload.images) ? (payload.images as StoredCreation[]) : []
              if (batch.length > 0) {
                const merged = mergeStreamedImageBatch(receivedImages, batch, true)
                receivedImages = merged.all
                if (merged.added.length > 0) {
                  setActiveResults((prev) => [...merged.added, ...prev].slice(0, 12))
                }
              }
            } else if (eventName === 'done') {
              const images = Array.isArray(payload.images) ? (payload.images as StoredCreation[]) : []
              const merged = mergeStreamedImageBatch(receivedImages, images, Boolean(payload.incremental))
              receivedImages = merged.all
              if (merged.added.length > 0) {
                setActiveResults((prev) => [...merged.added, ...prev].slice(0, 12))
              }
              setProgressPct(100)
            } else if (eventName === 'cancelled') {
              cancelRequestedRef.current = true
              throw new DOMException('Aborted', 'AbortError')
            } else if (eventName === 'error') {
              const msg = typeof payload.error === 'string' ? payload.error : ''
              if (msg.toLowerCase().includes('cancelled') || cancelRequestedRef.current) {
                cancelRequestedRef.current = true
                throw new DOMException('Aborted', 'AbortError')
              }
              throw new CustomerSafeImageError(
                msg || 'Unable to create your images right now. Please try again.',
              )
            }
          }
        }

        if (receivedImages.length === 0) {
          throw new CustomerSafeImageError('No images were returned. Please try again.')
        }

        const updated = await saveCreations(receivedImages, userScope)
        setCreations(updated)
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || cancelRequestedRef.current) {
          cancelRequestedRef.current = false
          return
        }
        setErrorMsg(toCustomerSafeImageError(err))
      } finally {
        setGenerating(false)
        setPendingJob(null)
        setProgressPct(0)
        setProgressText('')
      }
    },
    [aspectRatio, count, heroVisible, prompt, referenceImage, selectedStyleId, transparent, userScope],
  )

  useEffect(() => {
    const req = pendingAutorunRef.current
    if (!req) return
    pendingAutorunRef.current = null
    void handleGenerate({
      prompt: req.prompt,
      styleId: req.styleId,
      aspectRatio: req.aspectRatio,
      transparent: req.transparent,
    })
  }, [handleGenerate])

  const focusActiveComposer = useCallback(() => {
    if (!heroVisible && dockInputRef.current) {
      dockInputRef.current.focus()
      return
    }
    textareaRef.current?.focus()
  }, [heroVisible])

  const handleUsePrompt = useCallback(
    (opts: { prompt: string; styleId: string | null; aspectRatio: AspectRatioId; transparent?: boolean }) => {
      setPrompt(opts.prompt)
      setSelectedStyleId(opts.styleId)
      setAspectRatio(opts.aspectRatio)
      transparentManuallyToggledRef.current = false
      setTransparent(Boolean(opts.transparent))
      setReferenceImage(null)
      setLightboxContext(null)
      requestAnimationFrame(() => focusActiveComposer())
    },
    [focusActiveComposer],
  )

  const handleRemix = useCallback(
    (opts: { prompt: string; styleId: string | null; aspectRatio: AspectRatioId; transparent?: boolean }) => {
      setPrompt(opts.prompt)
      setSelectedStyleId(opts.styleId)
      setAspectRatio(opts.aspectRatio)
      transparentManuallyToggledRef.current = false
      setTransparent(Boolean(opts.transparent))
      setReferenceImage(null)
      setLightboxContext(null)
      void handleGenerate({
        prompt: opts.prompt,
        styleId: opts.styleId,
        aspectRatio: opts.aspectRatio,
        count,
        transparent: Boolean(opts.transparent),
        referenceImage: null,
      })
    },
    [count, handleGenerate],
  )

  // IMG-UX-009: Entering Edit mode clears the old generation prompt and shows Quick-Edit chips
  const handleEditSource = useCallback(
    async (opts: { imageUrl: string; prompt: string; styleId: string | null; transparent?: boolean }) => {
      let dataUrl = opts.imageUrl
      if (!dataUrl.startsWith('data:')) {
        try {
          const resp = await fetch(opts.imageUrl)
          const blob = await resp.blob()
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(blob)
          })
        } catch {
          setErrorMsg('Could not load that image for editing. Try uploading a local file instead.')
          return
        }
      }
      setReferenceImage(dataUrl)
      setPrompt('')
      setSelectedStyleId(opts.styleId)
      transparentManuallyToggledRef.current = false
      setTransparent(Boolean(opts.transparent))
      setLightboxContext(null)
      setHeroVisible(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      window.setTimeout(() => textareaRef.current?.focus(), 220)
    },
    [],
  )

  const handleDeleteCreation = useCallback(
    (id: string) => {
      const target =
        creationsRef.current.find((x) => x.id === id) ??
        activeResultsRef.current.find((x) => x.id === id)
      if (!target) return

      const wasInResults = activeResultsRef.current.some((x) => x.id === id)
      const existingPending = pendingDeletesRef.current.get(id)
      if (existingPending) {
        window.clearTimeout(existingPending.timerId)
        pendingDeletesRef.current.delete(id)
      }

      setCreations((prev) => prev.filter((x) => x.id !== id))
      setActiveResults((prev) => prev.filter((x) => x.id !== id))
      setLightboxContext((curr) => {
        if (!curr) return null
        const remaining = curr.items.filter((x) => x.id !== id)
        if (remaining.length === 0) return null
        return { items: remaining, index: Math.min(curr.index, remaining.length - 1) }
      })

      const timerId = window.setTimeout(() => {
        pendingDeletesRef.current.delete(id)
        void deleteCreation(id, userScope)
      }, 5000)

      pendingDeletesRef.current.set(id, { timerId, item: target, wasInResults })

      toast('Creation deleted', {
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
              return [pending.item, ...prev].sort((a, b) =>
                (b.createdAt || '').localeCompare(a.createdAt || ''),
              )
            })
            if (pending.wasInResults) {
              setActiveResults((prev) =>
                prev.some((x) => x.id === id) ? prev : [pending.item, ...prev],
              )
            }
          },
        },
      })
    },
    [userScope],
  )

  const handleClearAllCreations = useCallback(async () => {
    setConfirmClearOpen(false)
    setCreations([])
    setActiveResults([])
    setLightboxContext(null)
    await clearCreations(userScope)
    toast.success('All creations cleared')
  }, [userScope])

  const openShowcaseLightbox = useCallback(
    (item: ShowcaseItem) => {
      const items = filteredShowcase.map(showcaseToLightbox)
      const idx = Math.max(0, items.findIndex((x) => x.id === item.id))
      setLightboxContext({ items, index: idx })
    },
    [filteredShowcase],
  )

  const openCreationLightbox = useCallback((item: StoredCreation, list: StoredCreation[]) => {
    const items = list.map(creationToLightbox)
    const idx = Math.max(0, items.findIndex((x) => x.id === item.id))
    setLightboxContext({ items, index: idx })
  }, [])

  const showFloatingDock = !heroVisible && !lightboxContext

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

      {/* IMG-UX-010: Crisp opaque sticky header (zero scroll bleed) & IMG-UX-005 (no misleading mobile ↑ icon) */}
      <header
        data-testid="images-studio-header"
        className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md"
      >
        <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-14 sm:px-6">
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <SidebarTrigger className="lg:hidden max-md:size-11" />
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1652f0] to-[#3b82f6] text-white shadow-xs">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <h1 className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.02em] text-slate-900">
                Images<span className="hidden sm:inline"> Studio</span>
              </h1>
            </div>
          </div>

          <nav
            aria-label="Gallery view"
            className="flex shrink-0 items-center rounded-full border border-slate-200/90 bg-slate-100/80 p-0.5"
          >
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setViewMode('explore')}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-all max-md:inline-flex max-md:min-h-11 max-md:items-center sm:px-3.5',
                viewMode === 'explore'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              Explore
            </Button>
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setViewMode('creations')}
              className={cn(
                'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-all max-md:min-h-11 sm:gap-1.5 sm:px-3.5',
                viewMode === 'creations'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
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
            </Button>
          </nav>

          {/* Clean right balance on desktop; Upload moved inside composer [+] per IMG-UX-005 */}
          <div className="hidden shrink-0 items-center sm:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1652f0]/20 bg-[#f4f8ff] px-2.5 py-1 text-[11px] font-medium text-[#0f3fc4]">
              <Sparkles className="h-3 w-3" />
              <span>Free · Unlimited</span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 px-3 pt-2 pb-24 sm:gap-5 sm:px-6 sm:pt-3.5">
        {/* IMG-UX-001: Compact 1-line studio header + tight high-craft Harbor composer */}
        <section className="mx-auto w-full max-w-4xl space-y-2 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <h2 className="text-lg font-semibold tracking-[-0.025em] text-slate-900 sm:text-[22px]">
              Art-directed visuals in seconds.
            </h2>
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-2xs sm:inline-flex">
              <Sparkles className="h-3 w-3 text-[#1652f0]" />
              <span>Free · Native Transparent PNGs</span>
            </span>
          </div>

          <div
            ref={heroComposerRef}
            data-testid="hero-composer-card"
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
              'rounded-2xl border bg-white/95 p-2.5 shadow-[0_18px_46px_-26px_rgba(15,23,42,0.22)] backdrop-blur-xl transition-all sm:rounded-3xl sm:p-3.5',
              dragActive
                ? 'border-[#1652f0] ring-4 ring-[#1652f0]/15'
                : 'border-slate-200/90 focus-within:border-[#1652f0]/50 focus-within:ring-4 focus-within:ring-[#1652f0]/[0.08]',
            )}
          >
            {referenceImage && (
              <div className="mb-2.5 space-y-2">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1652f0]/20 bg-[#f4f8ff] p-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={referenceImage}
                      alt="Reference image to edit"
                      className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">Editing reference image</div>
                      <div className="truncate text-[11px] text-slate-600">
                        Describe your edit or tap a quick action below
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon-sm"
                    type="button"
                    onClick={() => setReferenceImage(null)}
                    aria-label="Remove reference image"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-white hover:text-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                {/* IMG-UX-009: 4 One-Tap Quick-Edit Chips */}
                <div className="flex flex-wrap items-center gap-1.5" data-testid="quick-edit-chips">
                  {QUICK_EDIT_CHIPS.map((chip) => (
                    <Button variant="outline"
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setPrompt(chip.prompt)
                        if (chip.transparent) {
                          transparentManuallyToggledRef.current = true
                          setTransparent(true)
                        }
                        textareaRef.current?.focus()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#1652f0]/20 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:border-[#1652f0]/45 hover:bg-[#f4f8ff] hover:text-[#0f3fc4] h-auto"
                    >
                      <Wand2 className="h-3 w-3 text-[#1652f0]" />
                      <span>{chip.label}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* Prompt Input Row with inline [+] Upload to Edit, Surprise Me & Create */}
            <div className="flex items-start gap-2">
              <Button variant="ghost"
                type="button"
                data-testid="composer-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload image to edit"
                title="Upload image to edit"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50/80 text-[#1652f0] transition hover:border-[#1652f0]/40 hover:bg-[#f4f8ff] sm:h-9 sm:w-9"
              >
                <ImagePlus className="h-4 w-4" />
              </Button>

              <div className="relative min-w-0 flex-1">
                <Textarea
                  ref={textareaRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onFocus={() => setComposerFocused(true)}
                  onBlur={() => setComposerFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab' && !prompt.trim() && ghostSuggestion) {
                      e.preventDefault()
                      setPrompt(ghostSuggestion)
                      return
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void handleGenerate()
                    }
                  }}
                  rows={1}
                  placeholder={
                    referenceImage
                      ? 'Describe what to change — e.g. "Change jacket to emerald green"…'
                      : selectedStyle
                        ? 'Try: ' + selectedStyle.samplePrompt
                        : 'Describe any image, product shot, or transparent logo…'
                  }
                  aria-label="Image prompt"
                  className="max-h-32 min-h-[40px] w-full resize-none bg-transparent py-2 text-[14px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-[15px] border-0 bg-transparent shadow-none focus-visible:ring-0"
                />
                {/* IMG-UX-009: Ideogram-style TAB ghost autocomplete hint */}
                {composerFocused && !prompt.trim() && ghostSuggestion && (
                  <div
                    data-testid="tab-ghost-hint"
                    className="pointer-events-none mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400"
                  >
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
                      Tab
                    </kbd>
                    <span className="truncate">Fill: &ldquo;{ghostSuggestion}&rdquo;</span>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button variant="outline"
                  type="button"
                  data-testid="surprise-me-btn"
                  onClick={handleSurpriseMe}
                  aria-label="Surprise me with a prompt"
                  title="Surprise me"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 transition hover:border-[#1652f0]/40 hover:bg-[#f4f8ff] hover:text-[#1652f0] sm:h-9 sm:w-9"
                >
                  <Dices className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm"
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerate()}
                  data-testid="composer-create-btn"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1652f0] px-4 text-xs font-semibold text-white shadow-[0_8px_20px_-8px_rgba(22,82,240,0.7)] transition hover:bg-[#1245cc] disabled:opacity-60 sm:h-9 sm:rounded-full sm:px-5 sm:text-sm"
                >
                  {generating ? (
                    <>
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-white" />
                      <span className="hidden sm:inline">Creating…</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>{referenceImage ? 'Apply Edit' : 'Create'}</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Signature Styles Rail + Deduplicated All Styles (19) Drawer (IMG-UX-002 & IMG-UX-005) */}
            <div className="mt-2 border-t border-slate-200/70 pt-2 sm:mt-2.5 sm:pt-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <Sparkles className="h-3 w-3 text-[#1652f0]" />
                  <span className="uppercase tracking-[0.08em]">Signature Styles</span>
                  {selectedStyle ? (
                    <span className="rounded-full bg-[#1652f0]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1652f0]">
                      {selectedStyle.name}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      Auto
                    </span>
                  )}
                </div>

                <Button variant="outline"
                  type="button"
                  data-testid="all-styles-toggle"
                  onClick={() => setStyleDrawerOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 max-md:min-h-11"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>All Styles ({IMAGE_STYLES.length})</span>
                  {styleDrawerOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </Button>
              </div>

              {/* IMG-UX-005: Hide horizontal quick carousel while All Styles (19) drawer is open so zero duplicate cards render */}
              {!styleDrawerOpen ? (
                <div className="relative">
                  {styleScroll.canLeft && (
                    <Button variant="outline" size="icon-xs"
                      type="button"
                      onClick={() => scrollStyleStrip(-260)}
                      aria-label="Scroll styles left"
                      className="absolute top-1/2 left-0 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-sm backdrop-blur-sm transition hover:bg-white sm:flex"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {styleScroll.canRight && (
                    <Button variant="outline" size="icon-xs"
                      type="button"
                      onClick={() => scrollStyleStrip(260)}
                      aria-label="Scroll styles right"
                      className="absolute top-1/2 right-0 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-sm backdrop-blur-sm transition hover:bg-white sm:flex"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  )}

                  <div
                    ref={styleStripRef}
                    onScroll={syncStyleScroll}
                    data-testid="signature-styles-rail"
                    className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    {/* IMG-UX-002: Auto (No Style) default first chip */}
                    <Button variant="outline"
                      type="button"
                      data-testid="style-chip-auto"
                      aria-pressed={selectedStyleId === null}
                      onClick={() => handleSelectStyle(null)}
                      className={cn('h-auto whitespace-normal', 
                        'flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition',
                        selectedStyleId === null
                          ? 'border-[#1652f0] bg-[#f4f8ff] shadow-[0_0_0_1px_rgba(22,82,240,0.18)]'
                          : 'border-slate-200/80 bg-white hover:border-slate-300',
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          selectedStyleId === null
                            ? 'bg-[#1652f0] text-white'
                            : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        <Sparkles className="h-4 w-4" />
                      </div>
                      <div className="pr-1">
                        <div className="text-xs font-semibold text-slate-900">Auto</div>
                        <div className="text-[10px] text-slate-500">No style</div>
                      </div>
                    </Button>

                    {LORA_STYLES.map((style) => {
                      const active = selectedStyleId === style.id
                      return (
                        <Button variant="outline"
                          key={style.id}
                          type="button"
                          data-signature-style={style.id}
                          aria-pressed={active}
                          onClick={() => handleSelectStyle(style)}
                          className={cn('whitespace-normal', 
                            'group flex shrink-0 items-center gap-2 rounded-xl border p-1 pr-2.5 text-left transition max-md:min-h-11',
                            active
                              ? 'border-[#1652f0] bg-[#f4f8ff] shadow-[0_0_0_1px_rgba(22,82,240,0.18)]'
                              : 'border-slate-200/80 bg-white hover:border-slate-300',
                          )}
                        >
                          <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                            <img
                              src={style.thumbnail}
                              alt={style.name}
                              className="h-full w-full object-cover"
                            />
                            {active && (
                              <span className="absolute inset-0 flex items-center justify-center bg-[#1652f0]/55 text-white">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="whitespace-nowrap text-xs font-semibold text-slate-900">
                              {style.name}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {style.autoTransparent ? 'Cutout PNG' : 'Signature'}
                            </div>
                          </div>
                        </Button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div
                  data-testid="all-styles-drawer"
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3"
                >
                  <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                    <Button variant="outline" size="sm"
                      type="button"
                      onClick={() => {
                        handleSelectStyle(null)
                        setStyleDrawerOpen(false)
                      }}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition max-md:min-h-11',
                        selectedStyleId === null
                          ? 'bg-[#1652f0] text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900',
                      )}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Auto (No Style)</span>
                    </Button>
                    {STYLE_TABS.map((tab) => (
                      <Button variant="default" size="sm"
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveStyleTab(tab.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition max-md:min-h-11',
                          activeStyleTab === tab.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-600 hover:text-slate-900',
                        )}
                      >
                        <span>{tab.label}</span>
                        {tab.pill && (
                          <span
                            className={cn(
                              'rounded-full px-1.5 py-0.2 text-[10px]',
                              activeStyleTab === tab.id
                                ? 'bg-white/20 text-white'
                                : 'bg-[#1652f0]/10 text-[#1652f0]',
                            )}
                          >
                            {tab.pill}
                          </span>
                        )}
                      </Button>
                    ))}
                  </div>
                  {/* IMG-UX-005: Wrap-friendly 2-line titles — zero mid-word truncation on mobile */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {tabStyles.map((style) => {
                      const active = selectedStyleId === style.id
                      return (
                        <Button variant="outline"
                          key={style.id}
                          type="button"
                          onClick={() => {
                            handleSelectStyle(style)
                            setStyleDrawerOpen(false)
                          }}
                          className={cn('h-auto whitespace-normal', 
                            'flex items-start gap-2 rounded-xl border p-2 text-left transition',
                            active
                              ? 'border-[#1652f0] bg-[#f4f8ff]'
                              : 'border-slate-200/80 bg-white hover:border-slate-300',
                          )}
                        >
                          <img
                            src={style.thumbnail}
                            alt={style.name}
                            className="h-10 w-10 shrink-0 rounded-lg object-cover"
                            loading="lazy"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 text-xs font-semibold leading-tight text-slate-900">
                              {style.name}
                            </div>
                            <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">
                              {style.shortDesc}
                            </div>
                          </div>
                        </Button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Aspect Ratio, Batch Count & Transparent PNG Row */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/70 pt-2 sm:mt-2.5 sm:gap-2 sm:pt-2.5">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Aspect ratio">
                {ASPECT_RATIOS.map((ar) => {
                  const active = aspectRatio === ar.id
                  return (
                    <Button variant="default" size="sm"
                      key={ar.id}
                      type="button"
                      onClick={() => setAspectRatio(ar.id)}
                      title={ar.label + ' ' + ar.hint + ' (' + ar.width + '×' + ar.height + ')'}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition max-md:min-h-11 max-md:min-w-11 max-md:justify-center sm:text-xs',
                        active
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'bg-slate-100/90 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900',
                      )}
                    >
                      <RatioGlyph ratio={ar.id} />
                      <span>{ar.label}</span>
                    </Button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-100/70 p-0.5">
                  {([1, 4, 8] as const).map((n) => (
                    <Button variant="ghost" size="sm"
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-medium transition max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center max-md:justify-center sm:text-xs',
                        count === n
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {n}×
                    </Button>
                  ))}
                </div>

                <Button variant="outline" size="sm"
                  type="button"
                  onClick={() => {
                    transparentManuallyToggledRef.current = true
                    setTransparent((v) => !v)
                  }}
                  aria-pressed={transparent}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition max-md:min-h-11 sm:text-xs',
                    transparent
                      ? 'border-[#1652f0]/40 bg-[#f4f8ff] text-[#0f3fc4]'
                      : 'border-slate-200/80 bg-white text-slate-600 hover:text-slate-900',
                  )}
                >
                  <CheckerIcon className="h-3.5 w-3.5" />
                  <span>Transparent PNG</span>
                </Button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <span>{errorMsg}</span>
                <Button variant="ghost" className="h-auto" type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* IMG-UX-006: Live Shimmering Aspect-Ratio Skeleton Cards in Grid During Generation */}
        {generating && pendingJob && (
          <section aria-label="Creating now" data-testid="creating-now-section" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#1652f0]" />
                <h3 className="text-sm font-semibold tracking-[-0.01em] text-slate-900">Creating now</h3>
                <span className="text-xs text-slate-500">
                  {pendingJob.styleName ?? 'Auto'} · {pendingJob.aspectRatio} · {pendingJob.count}×
                </span>
              </div>
              <span className="font-mono text-xs font-medium tabular-nums text-slate-500">
                {Math.max(10, Math.min(100, progressPct))}% · {elapsedSec}s
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3 lg:grid-cols-4 lg:gap-3.5">
              {Array.from({ length: pendingJob.count }).map((_, idx) => (
                <GenerationSkeletonCard
                  key={idx}
                  index={idx}
                  total={pendingJob.count}
                  aspectRatio={pendingJob.aspectRatio}
                  stageText={progressText}
                  elapsedSec={elapsedSec}
                  onCancel={handleCancelGeneration}
                />
              ))}
            </div>
          </section>
        )}

        {viewMode === 'explore' && activeResults.length > 0 && (
          <section ref={resultsRef} aria-label="Latest creations" className="space-y-2.5 animate-in fade-in duration-300">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full bg-[#1652f0]" />
                <h3 className="text-sm font-semibold tracking-[-0.01em] text-slate-900">Just Created</h3>
                <span className="text-xs text-slate-500">Saved to My Creations</span>
              </div>
              <Button variant="ghost" size="sm"
                type="button"
                onClick={() => setViewMode('creations')}
                className="text-xs font-medium text-[#1652f0] hover:underline h-auto"
              >
                View all ({creations.length})
              </Button>
            </div>
            <div className="columns-2 gap-2.5 md:columns-3 md:gap-3 lg:columns-4 lg:gap-3.5">
              {activeResults.map((item) => (
                <MasonryCreationCard
                  key={item.id}
                  item={item}
                  onOpen={() => openCreationLightbox(item, activeResults)}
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
          <section aria-label="Curated showcase masonry" className="space-y-2.5 sm:space-y-3">
            {/* IMG-UX-010: Filter Pills + Keyword Search */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {EXPLORE_FILTERS.map((f) => (
                  <Button variant="default" size="sm"
                    key={f.id}
                    type="button"
                    onClick={() => setExploreFilter(f.id)}
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition max-md:inline-flex max-md:min-h-11 max-md:items-center',
                      exploreFilter === f.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'border border-slate-200/80 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
                    )}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>

              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  value={showcaseQuery}
                  onChange={(e) => setShowcaseQuery(e.target.value)}
                  placeholder="Search prompts & styles…"
                  aria-label="Search showcase prompts and styles"
                  data-testid="showcase-search-input"
                  className="h-8 w-full rounded-full border border-slate-200/80 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1652f0]/50 focus:outline-none max-md:h-11"
                />
              </div>
            </div>

            {/* IMG-UX-003: True 2-Col Mobile / 3-Col Tablet / 4-Col Desktop Mixed-Aspect Masonry */}
            {filteredShowcase.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">No showcase pieces match &ldquo;{showcaseQuery}&rdquo;.</p>
                <Button variant="default" size="sm"
                  type="button"
                  onClick={() => {
                    setShowcaseQuery('')
                    setExploreFilter('all')
                  }}
                  className="mt-3 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white h-auto"
                >
                  Reset filters
                </Button>
              </div>
            ) : (
              <div
                data-testid="masonry-showcase-grid"
                className="columns-2 gap-2.5 md:columns-3 md:gap-3 lg:columns-4 lg:gap-3.5"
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
            )}
          </section>
        ) : (
          <section aria-label="My Creations masonry" className="space-y-3">
            {/* IMG-UX-010: My Creations Search, Filter (All / Transparent PNG), & Clear All */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold tracking-[-0.02em] text-slate-900 sm:text-lg">
                  My Creations
                </h3>
                {creations.length > 0 && (
                  <div className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-100/70 p-0.5 text-[11px] font-medium">
                    <Button variant="ghost"
                      type="button"
                      onClick={() => setCreationsFilter('all')}
                      className={cn('h-auto', 
                        'rounded-full px-2.5 py-0.5 transition',
                        creationsFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600',
                      )}
                    >
                      All
                    </Button>
                    <Button variant="ghost"
                      type="button"
                      onClick={() => setCreationsFilter('transparent')}
                      className={cn('h-auto', 
                        'rounded-full px-2.5 py-0.5 transition',
                        creationsFilter === 'transparent' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600',
                      )}
                    >
                      Transparent PNG
                    </Button>
                  </div>
                )}
              </div>

              {creations.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-48 sm:w-56">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="search"
                      value={creationsQuery}
                      onChange={(e) => setCreationsQuery(e.target.value)}
                      placeholder="Search creations…"
                      aria-label="Search my creations"
                      data-testid="creations-search-input"
                      className="h-8 w-full rounded-full border border-slate-200/80 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1652f0]/50 focus:outline-none max-md:h-11"
                    />
                  </div>

                  {confirmClearOpen ? (
                    <div className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 p-0.5 pl-2.5 text-[11px]">
                      <span className="font-medium text-red-700">Clear all?</span>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => void handleClearAllCreations()}
                        className="rounded-full bg-red-600 px-2.5 py-0.5 font-semibold text-white hover:bg-red-700 h-auto"
                      >
                        Confirm
                      </Button>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => setConfirmClearOpen(false)}
                        className="rounded-full px-2 py-0.5 font-medium text-slate-600 hover:text-slate-900 h-auto"
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button variant="destructive" size="sm"
                      type="button"
                      onClick={() => setConfirmClearOpen(true)}
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear all</span>
                    </Button>
                  )}
                </div>
              )}
            </div>

            {creations.length === 0 ? (
              /* IMG-UX-010: Compact empty state so Browse Showcase CTA fits 100% above fold on 390×844 */
              <div
                data-testid="my-creations-empty-state"
                className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300/80 bg-white/75 px-5 py-7 text-center sm:rounded-3xl sm:py-12"
              >
                <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1652f0]/10 text-[#1652f0]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 sm:text-base">Your studio gallery is ready</h4>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Pick a Signature Style or stay in Auto mode above and describe your vision, or remix a piece from Explore.
                </p>
                <Button variant="default" size="sm"
                  type="button"
                  data-testid="browse-showcase-cta"
                  onClick={() => setViewMode('explore')}
                  className="mt-3.5 inline-flex h-11 items-center justify-center rounded-full bg-slate-900 px-5 text-xs font-semibold text-white transition hover:opacity-90 sm:h-9"
                >
                  Browse Showcase
                </Button>
              </div>
            ) : filteredCreations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-8 text-center">
                <p className="text-xs font-medium text-slate-600">No creations match your filter.</p>
                <Button variant="default" size="sm"
                  type="button"
                  onClick={() => {
                    setCreationsQuery('')
                    setCreationsFilter('all')
                  }}
                  className="mt-2.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white h-auto"
                >
                  Show all creations
                </Button>
              </div>
            ) : (
              <div
                data-testid="masonry-creations-grid"
                className="columns-2 gap-2.5 md:columns-3 md:gap-3 lg:columns-4 lg:gap-3.5"
              >
                {filteredCreations.map((item) => (
                  <MasonryCreationCard
                    key={item.id}
                    item={item}
                    onOpen={() => openCreationLightbox(item, filteredCreations)}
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

      {/* IMG-UX-008: Sticky Floating Bottom Composer Dock on Scroll (FLUX Studio Pattern) */}
      <div
        data-testid="floating-composer-dock"
        aria-hidden={!showFloatingDock}
        className={cn(
          'fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 w-[calc(100%-24px)] max-w-[680px] -translate-x-1/2 transition-all duration-200 ease-out',
          showFloatingDock
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-4 opacity-0',
        )}
      >
        <div className="flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/92 p-1.5 shadow-[0_18px_48px_-16px_rgba(15,23,42,0.28)] backdrop-blur-xl sm:gap-2">
          <Button variant="ghost"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload image to edit"
            title="Upload image to edit"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100/90 text-[#1652f0] transition hover:bg-[#f4f8ff] sm:h-9 sm:w-9"
          >
            <ImagePlus className="h-4 w-4" />
          </Button>

          <Input
            ref={dockInputRef}
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void handleGenerate()
              }
            }}
            placeholder="Describe any image to create…"
            aria-label="Floating prompt input"
            className="min-w-0 flex-1 bg-transparent px-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none max-md:min-h-11 border-0 bg-transparent shadow-none focus-visible:ring-0"
          />

          <Button variant="ghost"
            type="button"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' })
              setStyleDrawerOpen(true)
            }}
            className="hidden shrink-0 items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-[#1652f0]/40 hover:text-[#1652f0] sm:inline-flex h-auto"
          >
            <span className="max-w-[110px] truncate">{selectedStyle ? selectedStyle.name : 'Auto'}</span>
            <span className="text-slate-400">·</span>
            <span>{aspectRatio}</span>
          </Button>

          <Button variant="ghost" size="sm"
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            aria-label="Create image"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-full bg-[#1652f0] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1245cc] disabled:opacity-60 sm:h-9"
          >
            <span>{generating ? 'Creating…' : 'Create'}</span>
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* IMG-UX-004, IMG-UX-011, IMG-UX-012: Upgraded Lightbox */}
      {lightboxContext && (
        <ImagesLightbox
          items={lightboxContext.items}
          index={lightboxContext.index}
          onIndexChange={(nextIndex) =>
            setLightboxContext((curr) => (curr ? { ...curr, index: nextIndex } : null))
          }
          onClose={() => setLightboxContext(null)}
          onUsePrompt={(item) =>
            handleUsePrompt({
              prompt: item.prompt,
              styleId: item.styleId,
              aspectRatio: item.aspectRatio,
              transparent: item.transparent,
            })
          }
          onRemix={(item) =>
            handleRemix({
              prompt: item.prompt,
              styleId: item.styleId,
              aspectRatio: item.aspectRatio,
              transparent: item.transparent,
            })
          }
          onEdit={(item) =>
            void handleEditSource({
              imageUrl: item.imageUrl,
              prompt: item.prompt,
              styleId: item.styleId,
              transparent: item.transparent,
            })
          }
          onReuseSeed={(item) => {
            setPrompt(item.prompt)
            setSelectedStyleId(item.styleId)
            setAspectRatio(item.aspectRatio)
            transparentManuallyToggledRef.current = false
            setTransparent(Boolean(item.transparent))
            setReferenceImage(null)
            setLightboxContext(null)
            void handleGenerate({
              prompt: item.prompt,
              styleId: item.styleId,
              aspectRatio: item.aspectRatio,
              count,
              transparent: Boolean(item.transparent),
              referenceImage: null,
              seed: item.seed,
            })
          }}
          onDelete={(id) => handleDeleteCreation(id)}
        />
      )}
    </div>
  )
}
