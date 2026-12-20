'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import { MarkdownTableScroll } from '@/components/free-chat/markdown-table-scroll'
import remarkGfm from 'remark-gfm'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  Globe,
  GraduationCap,
  Hammer,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquareText,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Video,
  Volume2,
  X,
} from 'lucide-react'
import { MarketingLogo } from '@/components/marketing/logo'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  FREE_CHAT_DELETE_EVENT,
  FREE_CHAT_NEW_EVENT,
  FREE_CHAT_SELECT_EVENT,
  getActiveFreeChatThreadId,
  getFreeChatThread,
  saveFreeChatThread,
  setActiveFreeChatThreadId,
  setFreeChatThreadServerChatId,
} from '@/lib/free-chat-threads'
import {
  InlineCitationLink,
  SourceEvidenceProvider,
  SourceEvidenceStrip,
} from '@/components/shared/source-evidence'
import {
  CsvArtifactCard,
  ReportArtifactCard,
  splitMessageArtifacts,
} from '@/components/free-chat/free-chat-artifacts'
import {
  DesktopResearchRail,
  MobileResearchBar,
  type ResearchImageItem,
} from '@/components/free-chat/research-rail'
import { InstantWidgetCard } from '@/components/free-chat/instant-widget-card'
import {
  sanitizeSiteDomain,
  type FreeChatDepth,
  type FreeChatFocus,
  type FreeChatVideo,
  type FreeChatWidget,
} from '@/lib/free-chat-types'
import type { SourceEvidenceItem } from '@/lib/source-evidence'
import { asCitationMap, type CitationMap } from '@/lib/citation-binding'
import { hrefs } from '@/components/marketing/links'
import { loadCreationsByIds, saveCreation, saveStudioHandoff } from '@/lib/image-gallery-db'
import { CustomerSafeImageError, toCustomerSafeImageError } from '@/lib/image-error-copy'
import { cn } from '@/lib/utils'
import { SHOW_PHASE2_NAV_SURFACES } from '@/lib/sidebar-nav'
import { useDialogDismiss } from '@/components/free-chat/use-dialog-dismiss'

type ActivityStep = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  done: boolean
}

type SourceItem = SourceEvidenceItem

type ChatAttachmentBadge = {
  name: string
  kind: 'image' | 'video' | 'audio' | 'file'
  previewUrl?: string
  sizeLabel: string
}

type PendingAttachment = {
  id: string
  file: File
  name: string
  kind: 'image' | 'video' | 'audio' | 'file'
  previewUrl?: string
  sizeLabel: string
}

function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  attachments?: ChatAttachmentBadge[]
  activities?: ActivityStep[]
  sources?: SourceItem[]
  /** Deterministic per-citation evidence keyed by citationId ([N](#cite-cK)). */
  citations?: CitationMap
  images?: ResearchImageItem[]
  videos?: FreeChatVideo[]
  widget?: FreeChatWidget | null
  followUps?: string[]
  streaming?: boolean
  elapsedMs?: number
  error?: string
  imageProgress?: string
  generatedImage?: {
    id: string
    creationId?: string
    dataUrl?: string
    prompt: string
    transparent: boolean
    width: number
    height: number
  }
}

type ProMode = 'agent' | 'builder' | null

const FOCUS_OPTIONS: Array<{ id: FreeChatFocus; label: string; shortLabel: string; icon: typeof Globe }> = [
  { id: 'web', label: 'Web', shortLabel: 'Web', icon: Globe },
  { id: 'discussions', label: 'Discussions', shortLabel: 'Discussions', icon: MessageSquareText },
  { id: 'academic', label: 'Academic', shortLabel: 'Academic', icon: GraduationCap },
  { id: 'videos', label: 'Videos', shortLabel: 'Videos', icon: Video },
  { id: 'site', label: 'Specific site', shortLabel: 'Site', icon: BookOpen },
]

// Deuce 2-tier search depth spec: Standard (balanced, 10 candidates) and Deep (20 candidates).
// The 5-result 'speed' tier is no longer offered in the UI; legacy links map to Standard.
const DEPTH_OPTIONS: Array<{ id: FreeChatDepth; label: string }> = [
  { id: 'balanced', label: 'Standard' },
  { id: 'deep', label: 'Deep' },
]

function normalizeDepthParam(raw: string | null | undefined): FreeChatDepth | null {
  const v = raw?.trim().toLowerCase()
  if (!v) return null
  if (v === 'deep') return 'deep'
  if (v === 'balanced' || v === 'standard' || v === 'speed') return 'balanced'
  return null
}

const STARTER_PROMPTS = [
  {
    tag: 'Compare',
    title: 'Compare Stripe vs Adyen pricing & developer experience in 2026',
    prompt: 'Compare Stripe vs Adyen pricing, payout speeds, and developer experience in 2026 with sources.',
  },
  {
    tag: 'Research',
    title: 'Latest NIST post-quantum encryption standards explained',
    prompt: 'What are the latest finalized NIST post-quantum encryption standards and which algorithms should engineering teams adopt first?',
  },
  {
    tag: 'Write',
    title: 'Draft a crisp launch post for a new AI assistant feature',
    prompt: 'Write a sharp, Stripe-style 1-page launch announcement for a new AI assistant feature in a SaaS product.',
  },
  {
    tag: 'Plan',
    title: 'Design a high-converting pricing page for an AI platform',
    prompt: 'Outline the structure, tier breakdown, and copy for a modern 3-tier SaaS pricing page for an AI Agent & Builder platform.',
  },
] as const

const PRO_MODES = {
  agent: {
    badge: 'Transovo Agent',
    icon: Bot,
    title: 'Autonomous AI Agent with its own computer',
    subtitle: 'Go beyond chat. Hand off real multi-step work and watch Transovo Agent execute it end to end.',
    bullets: [
      'Own sandboxed Linux computer, terminal, files, and real browser',
      'Runs parallel research legs, writes & tests code, and delivers finished files',
      'Connects to your tools with live push updates and zero polling',
    ],
    cta: 'Launch Transovo Agent',
    href: hrefs.app,
  },
  builder: {
    badge: 'Transovo Builder',
    icon: Hammer,
    title: 'High-craft websites & web apps, live in minutes',
    subtitle: 'Describe what you want. Transovo Builder designs, builds, previews, and publishes production web apps.',
    bullets: [
      'Crafted UI design systems, responsive layouts, and real application shells',
      'Instant live previews you can click through and iterate on in plain English',
      'Seamless handoff to Transovo Agent for backends, APIs, and automations',
    ],
    cta: 'Open Transovo Builder',
    href: hrefs.builderApp,
  },
} as const

type EmptyStatePillar =
  | { kind: 'modal'; key: string; mode: Exclude<ProMode, null>; icon: typeof Bot; title: string; body: string }
  | { kind: 'link'; key: string; href: string; icon: typeof Bot; title: string; body: string }

const EMPTY_STATE_PILLARS: EmptyStatePillar[] = [
  {
    kind: 'modal',
    key: 'agent',
    mode: 'agent',
    icon: Bot,
    title: 'The Agent',
    body: 'Full autonomous execution with its own computer, browser, terminal, files, and tools.',
  },
  {
    kind: 'modal',
    key: 'builder',
    mode: 'builder',
    icon: Hammer,
    title: 'The Builder',
    body: 'Production websites and web apps designed with craft, live previews, and instant publishing.',
  },
  {
    kind: 'link',
    key: 'images',
    href: hrefs.images,
    icon: ImageIcon,
    title: 'Images',
    body: 'Free image creation and editing in Images Studio, with styles, variations, and transparent PNGs.',
  },
]

type FreeChatHistoryTurn = { role: 'user' | 'assistant'; text: string }

/** Regenerate/Retry target: re-answer `userMessageId` and replace `replaceAssistantId` in place. */
type RegenerateTarget = { replaceAssistantId: string; userMessageId: string }

const HISTORY_MAX_TURNS = 12
const HISTORY_MAX_CHARS_PER_TURN = 2000
const HISTORY_MAX_TOTAL_CHARS = 16000

/**
 * Bounded prior turns for POST /api/free-chat/message (shared FE/BE contract):
 * last 12 non-empty user/assistant turns before `endIndex`, max 2,000 chars per turn,
 * max 16,000 chars total (oldest dropped first).
 */
function buildBoundedHistory(messages: ChatMessage[], endIndex: number): FreeChatHistoryTurn[] {
  const prior = messages
    .slice(0, Math.max(0, endIndex))
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && m.text.trim().length > 0)
    .map((m) => ({ role: m.role, text: m.text.trim().slice(0, HISTORY_MAX_CHARS_PER_TURN) }))
  const turns = prior.slice(-HISTORY_MAX_TURNS)
  let total = turns.reduce((sum, t) => sum + t.text.length, 0)
  while (turns.length > 0 && total > HISTORY_MAX_TOTAL_CHARS) {
    total -= turns[0].text.length
    turns.shift()
  }
  return turns
}

function FreeChatRibbon() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[34rem] overflow-hidden">
      <div className="tv-fc-band absolute inset-0">
        <div className="tv-fc-band-fill absolute -inset-[25%]" />
      </div>
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-b from-transparent to-background" />
      <style>{`
        .tv-fc-band {
          clip-path: polygon(54% 0, 100% 0, 100% 48%, 62% 72%);
          opacity: 0.78;
        }
        @media (max-width: 1023px) {
          .tv-fc-band { clip-path: polygon(38% 0, 100% 0, 100% 32%, 12% 52%); opacity: 0.45; }
        }
        @media (max-width: 639px) {
          .tv-fc-band { clip-path: polygon(52% 0, 100% 0, 100% 18%); opacity: 0.5; }
        }
        .tv-fc-band-fill {
          background:
            radial-gradient(28% 38% at 30% 42%, #1e3a8a 0%, transparent 72%),
            radial-gradient(30% 40% at 52% 30%, #2563eb 0%, transparent 72%),
            radial-gradient(28% 36% at 64% 52%, #38bdf8 0%, transparent 72%),
            radial-gradient(26% 34% at 78% 34%, #2dd4bf 0%, transparent 72%),
            radial-gradient(30% 40% at 86% 58%, #a7f3d0 0%, transparent 72%),
            linear-gradient(120deg, #3b82f6, #38bdf8 55%, #5eead4);
          animation: tv-fc-drift 18s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate;
          will-change: transform;
        }
        @keyframes tv-fc-drift {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          50% { transform: translate3d(-5%, 3%, 0) rotate(3deg) scale(1.05); }
          100% { transform: translate3d(4%, -2%, 0) rotate(-2deg) scale(1.02); }
        }
        @media (prefers-reduced-motion: reduce) { .tv-fc-band-fill { animation: none; } }
      `}</style>
    </div>
  )
}

function ActivityRail({
  activities,
  streaming,
  elapsedMs,
  sourceCount,
}: {
  activities: ActivityStep[]
  streaming?: boolean
  elapsedMs?: number
  sourceCount: number
}) {
  const [open, setOpen] = useState(false)
  if (!activities.length) return null

  const activeStep = [...activities].reverse().find((a) => !a.done) ?? activities[activities.length - 1]
  const searchSteps = activities.filter((a) => a.kind === 'search' || a.kind === 'fetch')
  const secs = elapsedMs ? `${(elapsedMs / 1000).toFixed(1)}s` : null

  const summaryLabel = streaming
    ? activeStep.label
    : searchSteps.length > 0
      ? `Researched ${searchSteps.length} ${searchSteps.length === 1 ? 'search' : 'searches'}${sourceCount > 0 ? ` · ${sourceCount} sources` : ''}${secs ? ` · ${secs}` : ''}`
      : `Answered directly${secs ? ` · ${secs}` : ''}`

  return (
    <div className="mb-3" data-testid="research-progress-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          'inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
          streaming
            ? 'border-[#1652f0]/30 bg-[#f2f6ff] text-[#0f3fc4] shadow-[0_2px_10px_-4px_rgba(22,82,240,0.28)]'
            : 'border-[#dce5f0] bg-[#f8fafd] text-[#475569] hover:border-[#1652f0]/30 hover:text-[#0b1f33]',
        )}
      >
        {streaming ? (
          <span className="relative flex size-3.5 shrink-0 items-center justify-center">
            <span className="absolute inline-flex size-3 animate-ping rounded-full bg-[#1652f0]/35" />
            <Loader2 className="relative size-3.5 animate-spin text-[#1652f0]" aria-hidden />
          </span>
        ) : searchSteps.length > 0 ? (
          <Search className="size-3.5 shrink-0 text-[#1652f0]" aria-hidden />
        ) : (
          <Sparkles className="size-3.5 shrink-0 text-[#1652f0]" aria-hidden />
        )}
        <span className="max-w-[230px] truncate sm:max-w-[460px]">{summaryLabel}</span>
        {streaming && sourceCount > 0 && (
          <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#0f3fc4]">
            {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
          </span>
        )}
        <ChevronDown className={cn('size-3.5 shrink-0 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-[#dce5f0] bg-[#f8fafd] px-3.5 py-2.5 text-xs">
          <ul className="space-y-1.5">
            {activities.map((step) => (
              <li key={step.id} className="flex items-center gap-2 text-[#475569]">
                {step.done ? (
                  <Check className="size-3.5 shrink-0 text-[#0e8a5f]" aria-hidden />
                ) : (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-[#1652f0]" aria-hidden />
                )}
                <span className={cn('truncate', !step.done && 'font-medium text-[#0b1f33]')}>{step.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Calculator answers: the instant calculator card already shows the result, and the model usually replies with just
 * that bare number (e.g. "4"), which used to print a duplicate result line under the card. Hide the text only when it
 * is nothing more than the result (optionally wrapped in markdown emphasis/code or ending in "=" / punctuation).
 * Any real explanation beyond the bare number is kept.
 */
function isBareCalculatorEcho(widget: FreeChatWidget | null | undefined, text: string): boolean {
  if (!widget || widget.kind !== 'calculator') return false
  const unwrap = (value: string) => {
    let out = value.trim()
    for (const mark of ['**', '__', '`', '*', '_']) {
      while (out.length > mark.length * 2 && out.startsWith(mark) && out.endsWith(mark)) {
        out = out.slice(mark.length, out.length - mark.length).trim()
      }
    }
    while (out.length > 0 && '.!='.includes(out[out.length - 1])) out = out.slice(0, -1).trim()
    if (out.startsWith('=')) out = out.slice(1).trim()
    return out
  }
  const answer = unwrap(text)
  return answer.length > 0 && answer === unwrap(widget.result)
}

function MarkdownAnswer({
  text,
  sources,
  citations,
  onSelectSource,
}: {
  text: string
  sources?: SourceItem[]
  citations?: CitationMap
  onSelectSource?: (sourceNumber: number, source: SourceItem) => void
}) {
  const segments = splitMessageArtifacts(text)
  return (
    <SourceEvidenceProvider sources={sources} citations={citations} onSelectSource={onSelectSource}>
      <div className="fc-md min-w-0 max-w-full text-[15px] leading-[1.68] text-[#0b1f33]">
        {segments.map((seg, idx) => {
          if (seg.type === 'csv') {
            return (
              <CsvArtifactCard
                key={`csv-${idx}`}
                title={seg.title}
                filename={seg.filename}
                content={seg.content}
              />
            )
          }
          if (seg.type === 'report') {
            return (
              <ReportArtifactCard
                key={`report-${idx}`}
                title={seg.title}
                content={seg.content}
                sources={sources}
                citations={citations}
              />
            )
          }
          return (
            <ReactMarkdown
              key={`md-${idx}`}
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => (
                  <InlineCitationLink href={href} variant="free-chat">
                    {children}
                  </InlineCitationLink>
                ),
                table: ({ children }) => (
                  <MarkdownTableScroll>
                    <table>{children}</table>
                  </MarkdownTableScroll>
                ),
              }}
            >
              {seg.content}
            </ReactMarkdown>
          )
        })}
      </div>
    </SourceEvidenceProvider>
  )
}

function ProModeModal({ mode, onClose }: { mode: Exclude<ProMode, null>; onClose: () => void }) {
  const info = PRO_MODES[mode]
  const Icon = info.icon
  const panelRef = useDialogDismiss<HTMLDivElement>(true, onClose)
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f33]/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-white shadow-[0_24px_64px_-16px_rgba(11,31,51,0.28)] focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-1.5 w-full"
          style={{ background: 'linear-gradient(120deg, #1e3a8a 0%, #2563eb 35%, #38bdf8 68%, #2dd4bf 100%)' }}
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
        <div className="p-6 sm:p-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#eaf1ff] px-3 py-1 text-xs font-medium text-[#0f3fc4]">
            <Icon className="size-3.5" aria-hidden />
            {info.badge}
          </div>
          <h2 id="pro-modal-title" className="mt-4 text-2xl font-light tracking-[-0.025em] text-foreground">
            {info.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{info.subtitle}</p>
          <ul className="mt-5 space-y-2.5 text-sm text-foreground">
            {info.bullets.map((b) => (
              <li key={b} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#eaf1ff] text-[#1652f0]">
                  <Check className="size-3" aria-hidden />
                </span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href={info.href}
              className="group inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#1652f0] px-5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0f3fc4]"
            >
              {info.cta}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Keep using Free Chat
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function FreeChatShell({ userScope = 'guest' }: { userScope?: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [webSearch, setWebSearch] = useState(true)
  const [proModal, setProModal] = useState<ProMode>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [imageMode, setImageMode] = useState(false)
  const [imageTransparent, setImageTransparent] = useState(false)
  const [imageAspectRatio, setImageAspectRatio] = useState<'1:1' | '16:9' | '9:16' | '3:4' | '4:3'>('1:1')
  const [focus, setFocus] = useState<FreeChatFocus>('web')
  const [depth, setDepth] = useState<FreeChatDepth>('balanced')
  const [siteDomain, setSiteDomain] = useState('')
  const [focusMenuOpen, setFocusMenuOpen] = useState(false)
  const focusMenuRef = useRef<HTMLDivElement | null>(null)
  const urlQueryRanRef = useRef(false)
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [selectedResearchMsgId, setSelectedResearchMsgId] = useState<string | null>(null)
  const [focusedSourceNumber, setFocusedSourceNumber] = useState<number | null>(null)
  const [focusedOverride, setFocusedOverride] = useState<SourceItem | null>(null)
  const [focusTick, setFocusTick] = useState(0)
  const [threadId, setThreadId] = useState<string>(() => `chat-${Date.now().toString(36)}`)

  // iOS Chrome/Safari: the layout viewport can stay taller than the visible area while the
  // bottom browser toolbar is shown, so a sticky bottom-0 composer slides under that toolbar.
  // Track how much of the layout viewport is hidden below the visual viewport and lift the
  // composer by that amount (0 on desktop and whenever the two viewports match).
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const update = () => {
      const hidden = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      root.style.setProperty('--fc-vv-bottom', `${Math.round(hidden)}px`)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      root.style.removeProperty('--fc-vv-bottom')
    }
  }, [])
  // Server harness chat id for the active thread (DEF-005). The ref keeps async SSE callbacks fresh.
  const [serverChatId, setServerChatIdState] = useState<string | undefined>(undefined)
  const serverChatIdRef = useRef<string | undefined>(undefined)
  const threadIdRef = useRef(threadId)
  threadIdRef.current = threadId
  const messagesRef = useRef<ChatMessage[]>([])
  const setServerChatId = useCallback((next: string | undefined) => {
    serverChatIdRef.current = next
    setServerChatIdState(next)
  }, [])
  const [attachments, setAttachments] = useState<PendingAttachment[]>([])
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList)
    if (!incoming.length) return
    setUploadError(null)
    setAttachments((prev) => {
      const next = [...prev]
      for (const file of incoming) {
        if (next.length >= 5) {
          setUploadError('Up to 5 files can be attached per message.')
          break
        }
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)
        const isVideo = !isImage && (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mpeg|mpg|avi)$/i.test(file.name))
        const isAudio = !isImage && !isVideo && (file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|flac|aac)$/i.test(file.name))
        const kind: PendingAttachment['kind'] = isImage ? 'image' : isVideo ? 'video' : isAudio ? 'audio' : 'file'
        const maxBytes = isImage ? 5 * 1024 * 1024 : isVideo ? 20 * 1024 * 1024 : isAudio ? 15 * 1024 * 1024 : 10 * 1024 * 1024
        if (file.size > maxBytes) {
          setUploadError(`"${file.name}" is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`)
          continue
        }
        next.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          name: file.name || (isImage ? 'pasted-image.png' : 'attachment.txt'),
          kind,
          previewUrl: isImage ? URL.createObjectURL(file) : undefined,
          sizeLabel: formatAttachmentSize(file.size),
        })
      }
      return next
    })
  }, [])

  messagesRef.current = messages

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((a) => a.id !== id)
    })
  }, [])

  useEffect(() => {
    if (messages.length === 0) return
    const firstUser = messages.find((m) => m.role === 'user')?.text?.trim() || 'New chat'
    const title = firstUser.length > 64 ? firstUser.slice(0, 64) + '…' : firstUser
    saveFreeChatThread({
      id: threadId,
      title,
      updatedAt: new Date().toISOString(),
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        sources: m.sources,
        citations: m.citations,
        images: m.images,
        videos: m.videos,
        widget: m.widget,
        followUps: m.followUps,
        elapsedMs: m.elapsedMs,
        generatedImage: m.generatedImage,
      })),
      serverChatId: serverChatIdRef.current,
    })
  }, [messages, threadId, serverChatId])

  useEffect(() => {
    const onSelect = (ev: Event) => {
      const id = (ev as CustomEvent<{ id?: string }>).detail?.id
      if (!id) return
      const found = getFreeChatThread(id)
      if (!found) return
      abortRef.current?.abort()
      setStreaming(false)
      setThreadId(found.id)
      setActiveFreeChatThreadId(found.id)
      const restored = found.messages as ChatMessage[]
      setMessages(restored)
      hydrateThreadImages(restored)
      setServerChatId(found.serverChatId)
      setSelectedResearchMsgId(null)
      setFocusedSourceNumber(null)
      setFocusedOverride(null)
    }
    const onNew = () => {
      startFreshThread()
    }
    const onDelete = (ev: Event) => {
      const id = (ev as CustomEvent<{ id?: string }>).detail?.id
      if (id && id === threadIdRef.current) startFreshThread()
    }
    window.addEventListener(FREE_CHAT_SELECT_EVENT, onSelect)
    window.addEventListener(FREE_CHAT_NEW_EVENT, onNew)
    window.addEventListener(FREE_CHAT_DELETE_EVENT, onDelete)
    return () => {
      window.removeEventListener(FREE_CHAT_SELECT_EVENT, onSelect)
      window.removeEventListener(FREE_CHAT_NEW_EVENT, onNew)
      window.removeEventListener(FREE_CHAT_DELETE_EVENT, onDelete)
    }
    // startFreshThread is stable (defined with useCallback below; referenced only when events fire)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const composerBarRef = useRef<HTMLDivElement | null>(null)
  const composerCardRef = useRef<HTMLDivElement | null>(null)

  // Mobile (< md / 768px) collapsible composer: compact single-line bar while idle, full composer while in use.
  // Desktop (md+) always shows the full composer, so every compact style below is scoped with max-md:.
  const [mobileComposerExpanded, setMobileComposerExpanded] = useState(false)
  const mobileComposerExpandedRef = useRef(false)
  const pointerGestureRef = useRef(false)
  mobileComposerExpandedRef.current = mobileComposerExpanded
  // Starts false on server and first client render (no hydration mismatch); synced from matchMedia in an effect.
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => setIsMobileViewport(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  const composerHasContent = input.trim().length > 0 || attachments.length > 0
  const mobileComposerCollapsed = !mobileComposerExpanded && !composerHasContent

  const expandMobileComposer = useCallback((focusTextarea: boolean) => {
    if (!isMobileViewport) return
    setMobileComposerExpanded(true)
    if (focusTextarea) {
      // Synchronous focus inside the tap gesture so iOS opens the keyboard on the first tap.
      const el = textareaRef.current
      if (el && document.activeElement !== el) el.focus({ preventScroll: true })
    }
  }, [isMobileViewport])

  const collapseMobileComposer = useCallback((blur: boolean) => {
    setMobileComposerExpanded(false)
    setFocusMenuOpen(false)
    if (blur) {
      const active = document.activeElement
      if (active instanceof HTMLElement && composerCardRef.current?.contains(active)) active.blur()
    }
  }, [])

  // Tap / focus outside the composer collapses it when it is empty (text or attachments keep it open).
  useEffect(() => {
    const insideComposer = (node: EventTarget | null) =>
      node instanceof Node && Boolean(composerCardRef.current?.contains(node))
    const onPointerDown = (e: PointerEvent) => {
      if (!mobileComposerExpandedRef.current || insideComposer(e.target)) return
      setMobileComposerExpanded(false)
      setFocusMenuOpen(false)
    }
    const onFocusIn = (e: FocusEvent) => {
      // Focus falling back to <body> (e.g. the tapped [+] button unmounted while expanding) is not an outside focus.
      if (e.target === document.body || e.target === document.documentElement) return
      // A control that unmounted during the expand re-render can re-fire focusin while detached; not an outside focus.
      if (e.target instanceof Node && !e.target.isConnected) return
      if (!mobileComposerExpandedRef.current || insideComposer(e.target)) return
      setMobileComposerExpanded(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])

  // Focus moving into the composer (tap, Tab, programmatic) expands it on mobile.
  const handleComposerFocus = useCallback(() => {
    // Pointer/touch taps expand on click instead (see onClickCapture); keyboard focus (Tab) expands right away.
    if (pointerGestureRef.current) return
    if (isMobileViewport) setMobileComposerExpanded(true)
  }, [isMobileViewport])

  useEffect(() => {
    const clear = () => {
      // Focus events for a tap can arrive after pointerup but before the click, so keep the guard until the
      // click (onClickCapture clears it) or, if no click follows, for a short grace period.
      window.setTimeout(() => {
        pointerGestureRef.current = false
      }, 400)
    }
    window.addEventListener('pointerup', clear, true)
    window.addEventListener('pointercancel', clear, true)
    return () => {
      window.removeEventListener('pointerup', clear, true)
      window.removeEventListener('pointercancel', clear, true)
    }
  }, [])

  const hydrateThreadImages = useCallback(
    (restoredMessages: ChatMessage[]) => {
      const ids = restoredMessages
        .map((m) => (m.generatedImage && !m.generatedImage.dataUrl ? m.generatedImage.creationId || m.generatedImage.id : null))
        .filter((id): id is string => Boolean(id))
      if (ids.length === 0) return
      void loadCreationsByIds(ids, userScope).then((foundMap) => {
        if (foundMap.size === 0) return
        setMessages((prev) =>
          prev.map((m) => {
            if (!m.generatedImage || m.generatedImage.dataUrl) return m
            const key = m.generatedImage.creationId || m.generatedImage.id
            const stored = key ? foundMap.get(key) : undefined
            if (!stored) return m
            return {
              ...m,
              generatedImage: {
                ...m.generatedImage,
                id: stored.id,
                creationId: stored.id,
                dataUrl: stored.dataUrl,
                width: m.generatedImage.width || stored.width,
                height: m.generatedImage.height || stored.height,
                transparent: m.generatedImage.transparent ?? stored.transparent,
              },
            }
          }),
        )
      })
    },
    [userScope],
  )

  const hasMessages = messages.length > 0

  const activeResearchMsg = useMemo(() => {
    const withResearch = messages.filter(
      (m) =>
        m.role === 'assistant' &&
        ((m.sources?.length ?? 0) > 0 || (m.images?.length ?? 0) > 0 || (m.videos?.length ?? 0) > 0),
    )
    if (withResearch.length === 0) return null
    if (selectedResearchMsgId) {
      const explicit = withResearch.find((m) => m.id === selectedResearchMsgId)
      if (explicit) return explicit
    }
    return withResearch[withResearch.length - 1]
  }, [messages, selectedResearchMsgId])

  const handleSelectInlineSource = useCallback(
    (msgId: string, sourceNumber: number, source: SourceItem) => {
      setSelectedResearchMsgId(msgId)
      setRailCollapsed(false)
      setFocusedSourceNumber(sourceNumber)
      setFocusedOverride(source)
      setFocusTick((t) => t + 1)
    },
    [],
  )

  useEffect(() => {
    void fetch('/api/free-chat/status', { cache: 'no-store' }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!hasMessages) return
    const el = composerBarRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement
    const sync = () => {
      const h = Math.ceil(el.getBoundingClientRect().height)
      if (h > 0) root.style.setProperty('--fc-composer-h', `${h}px`)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--fc-composer-h')
    }
  }, [hasMessages])

  useEffect(() => {
    if (hasMessages) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages, hasMessages])

  const autoResize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    // Compact mobile idle bar: one line, fixed by CSS (max-md:h-10); drop any inline height from earlier typing.
    if (mobileComposerCollapsed && isMobileViewport) {
      el.style.height = ''
      return
    }
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [mobileComposerCollapsed, isMobileViewport])

  // Re-fit the textarea whenever the composer switches between compact and expanded (or the viewport crosses md).
  useEffect(() => {
    autoResize()
  }, [autoResize, input])

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    )
  }, [])

  /** Single composer reset shared by every New chat path and active-thread deletion. */
  const resetComposerState = useCallback(() => {
    setInput('')
    setImageMode(false)
    setImageTransparent(false)
    setImageAspectRatio('1:1')
    setAttachments((prev) => {
      for (const a of prev) if (a.previewUrl) URL.revokeObjectURL(a.previewUrl)
      return prev.length ? [] : prev
    })
    setUploadError(null)
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }, [])

  /** Start a brand-new empty thread and rotate the server chat id. Used by header, sidebar, and delete. */
  const startFreshThread = useCallback(() => {
    handleStop()
    const freshThreadId = `chat-${Date.now().toString(36)}`
    setThreadId(freshThreadId)
    threadIdRef.current = freshThreadId
    setActiveFreeChatThreadId(null)
    setMessages([])
    setServerChatId(undefined)
    setSelectedResearchMsgId(null)
    setFocusedSourceNumber(null)
    setFocusedOverride(null)
    setRailCollapsed(false)
    resetComposerState()
    void fetch('/api/free-chat/reset', { method: 'POST' })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as { chatId?: unknown } | null
        if (data && typeof data.chatId === 'string' && data.chatId && threadIdRef.current === freshThreadId) {
          setServerChatId(data.chatId)
        }
      })
      .catch(() => {})
  }, [handleStop, resetComposerState, setServerChatId])

  const handleNewChat = useCallback(async () => {
    startFreshThread()
  }, [startFreshThread])

  const sendMessage = useCallback(
    async (overrideText?: string, regenerate?: RegenerateTarget, depthOverride?: FreeChatDepth) => {
      // URL auto-run (?q=...&depth=...) passes the depth explicitly: setDepth() from the same effect has not
      // flushed yet, so the closed-over `depth` would still be the default.
      const requestDepth = depthOverride ?? depth
      const snapshot = messagesRef.current
      let regenerateUser: ChatMessage | null = null
      let regenerateAssistant: ChatMessage | null = null
      if (regenerate) {
        regenerateUser = snapshot.find((m) => m.id === regenerate.userMessageId && m.role === 'user') ?? null
        regenerateAssistant =
          snapshot.find((m) => m.id === regenerate.replaceAssistantId && m.role === 'assistant') ?? null
        if (!regenerateUser || !regenerateAssistant) return
      }
      const rawText = (regenerateUser ? regenerateUser.text : (overrideText ?? input)).trim()
      const currentAttachments = overrideText || regenerate ? [] : attachments
      const hasFiles = currentAttachments.length > 0
      if ((!rawText && !hasFiles) || streaming) return
      const text = rawText || 'Please analyze the attached file(s).'

      // Prior turns only: for Regenerate/Retry, strictly before the regenerated user message.
      const historyEnd = regenerateUser ? snapshot.findIndex((m) => m.id === regenerateUser!.id) : snapshot.length
      const history = buildBoundedHistory(snapshot, historyEnd)
      const requestThreadId = threadIdRef.current
      const requestChatId = serverChatIdRef.current

      /** Append a new user+assistant turn, or reset the regenerated assistant in place and drop later turns. */
      const placeAssistantTurn = (asstMsg: ChatMessage) => {
        if (!regenerate) {
          setMessages((prev) => [...prev, userMsg, asstMsg])
          return
        }
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === regenerate.replaceAssistantId)
          if (idx === -1) return prev
          return [...prev.slice(0, idx), asstMsg]
        })
      }


      if (!regenerate) setInput('')
      setUploadError(null)
      // Mobile: collapse back to the compact bar after sending so the response gets the full screen height.
      if (!regenerate && isMobileViewport) {
        setMobileComposerExpanded(false)
        setFocusMenuOpen(false)
        const active = document.activeElement
        if (active instanceof HTMLElement && composerCardRef.current?.contains(active)) active.blur()
      }
      if (!overrideText && !regenerate && hasFiles) setAttachments([])
      if (textareaRef.current) textareaRef.current.style.height = 'auto'

      const wantsImage = regenerateAssistant ? Boolean(regenerateAssistant.generatedImage) : imageMode && !hasFiles
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: rawText || (hasFiles ? `Attached ${currentAttachments.map((a) => a.name).join(', ')}` : text),
        attachments: hasFiles
          ? currentAttachments.map((a) => ({
              name: a.name,
              kind: a.kind,
              previewUrl: a.previewUrl,
              sizeLabel: a.sizeLabel,
            }))
          : undefined,
      }
      if (wantsImage) {
        const asstId = regenerate ? regenerate.replaceAssistantId : `a-${Date.now() + 1}`
        const asstMsg: ChatMessage = {
          id: asstId,
          role: 'assistant',
          text: '',
          imageProgress: 'Setting up your studio…',
          streaming: true,
        }
        placeAssistantTurn(asstMsg)
        setStreaming(true)
        const ctrl = new AbortController()
        abortRef.current = ctrl
        const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
          setMessages((prev) => prev.map((m) => (m.id === asstId ? fn(m) : m)))
        }
        try {
          const res = await fetch('/api/images/generate?stream=1', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
            body: JSON.stringify({
              prompt: text,
              count: 1,
              aspectRatio: imageAspectRatio,
              transparent: imageTransparent,
            }),
            signal: ctrl.signal,
          })
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}))
            throw new CustomerSafeImageError(errData.error || 'Could not create your image right now.')
          }
          if (!res.body) throw new CustomerSafeImageError('Connection hiccup while rendering your images. Please try again.')
          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          let ev = 'message'
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split('\n')
            buffer = lines.pop() ?? ''
            for (const raw of lines) {
              const line = raw.trimEnd()
              if (line.startsWith('event:')) ev = line.slice(6).trim()
              else if (line.startsWith('data:')) {
                const payloadStr = line.slice(5).trim()
                if (!payloadStr) continue
                const payload = JSON.parse(payloadStr)
                if (ev === 'progress' && typeof payload.message === 'string') {
                  patchAssistant((m) => ({ ...m, imageProgress: payload.message }))
                } else if (ev === 'done' && Array.isArray(payload.images) && payload.images[0]) {
                  const im = payload.images[0]
                  const creationId = String(im.id || `chat-img-${Date.now()}`)
                  void saveCreation(
                    {
                      id: creationId,
                      dataUrl: im.dataUrl,
                      width: Number(im.width) || 1024,
                      height: Number(im.height) || 1024,
                      transparent: Boolean(im.transparent),
                      seed: typeof im.seed === 'number' ? im.seed : 0,
                      styleId: im.styleId ?? null,
                      lora: im.lora ?? null,
                      prompt: typeof im.prompt === 'string' && im.prompt.trim() ? im.prompt : text,
                      elapsedMs: typeof im.elapsedMs === 'number' ? im.elapsedMs : Number(payload.elapsedMs) || 0,
                      createdAt: typeof im.createdAt === 'string' ? im.createdAt : new Date().toISOString(),
                      isEdit: Boolean(im.isEdit),
                    },
                    userScope,
                  )
                  patchAssistant((m) => ({
                    ...m,
                    streaming: false,
                    imageProgress: undefined,
                    elapsedMs: payload.elapsedMs,
                    text: im.transparent
                      ? 'Here is your transparent PNG — ready to drop onto any design or open in Images Studio.'
                      : 'Here is your image — download it as PNG or open it in Images Studio to edit or make variations.',
                    generatedImage: {
                      id: creationId,
                      creationId,
                      dataUrl: im.dataUrl,
                      prompt: text,
                      transparent: Boolean(im.transparent),
                      width: Number(im.width) || 1024,
                      height: Number(im.height) || 1024,
                    },
                  }))
                } else if (ev === 'error') {
                  throw new CustomerSafeImageError(payload.error || 'Unable to create your image right now.')
                }
              }
            }
          }
        } catch (err) {
          if (!(err instanceof Error && err.name === 'AbortError')) {
            patchAssistant((m) => ({
              ...m,
              streaming: false,
              imageProgress: undefined,
              error: toCustomerSafeImageError(err),
            }))
          }
        } finally {
          setStreaming(false)
          abortRef.current = null
        }
        return
      }
      const asstId = regenerate ? regenerate.replaceAssistantId : `a-${Date.now() + 1}`
      const asstMsg: ChatMessage = {
        id: asstId,
        role: 'assistant',
        text: '',
        activities: [{ id: 'think', kind: 'thinking', label: 'Understanding your question…', done: false }],
        sources: [],
        streaming: true,
      }

      placeAssistantTurn(asstMsg)
      setStreaming(true)

      const ctrl = new AbortController()
      abortRef.current = ctrl

      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        setMessages((prev) => prev.map((m) => (m.id === asstId ? fn(m) : m)))
      }

      try {
        let res: Response
        if (hasFiles) {
          const fd = new FormData()
          fd.append('message', text)
          fd.append('focus', focus)
          fd.append('depth', requestDepth)
          fd.append('webSearch', String(webSearch))
          try { fd.append('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone || '') } catch {}
          if (focus === 'site') fd.append('siteDomain', sanitizeSiteDomain(siteDomain))
          if (requestChatId) fd.append('chatId', requestChatId)
          if (history.length > 0) fd.append('history', JSON.stringify(history))
          for (const a of currentAttachments) fd.append('files', a.file, a.name)
          res = await fetch('/api/free-chat/message', {
            method: 'POST',
            body: fd,
            signal: ctrl.signal,
          })
        } else {
          res = await fetch('/api/free-chat/message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: text,
              focus,
              depth: requestDepth,
              webSearch,
              timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } })(),
              siteDomain: focus === 'site' ? sanitizeSiteDomain(siteDomain) : undefined,
              chatId: requestChatId || undefined,
              history: history.length > 0 ? history : undefined,
            }),
            signal: ctrl.signal,
          })
        }

        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}))
          patchAssistant((m) => ({
            ...m,
            streaming: false,
            activities: [],
            error: data.error || 'Could not reach Transovo AI right now. Please try again.',
          }))
          setStreaming(false)
          return
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        const processFrame = (block: string) => {
          let eventName = 'message'
          const dataLines: string[] = []
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
          }
          if (!dataLines.length) return
          let payload: any
          try {
            payload = JSON.parse(dataLines.join('\n'))
          } catch {
            return
          }

          if (eventName === 'meta') {
            // Remember this thread's server chat id so switching back restores its model memory.
            if (typeof payload.chatId === 'string' && payload.chatId && threadIdRef.current === requestThreadId) {
              setServerChatId(payload.chatId)
              setFreeChatThreadServerChatId(requestThreadId, payload.chatId)
            }
          } else if (eventName === 'activity') {
            const step = payload as ActivityStep
            patchAssistant((m) => {
              const list = [...(m.activities ?? [])]
              const idx = list.findIndex((a) => a.id === step.id)
              if (idx >= 0) list[idx] = step
              else list.push(step)
              return { ...m, activities: list }
            })
          } else if (eventName === 'sources' || eventName === 'source') {
            // Server sends the full ranked, deduped, capped (<= 8) snapshot each time sources change.
            const list: SourceItem[] = Array.isArray(payload.sources) ? payload.sources : [payload as SourceItem]
            setSelectedResearchMsgId(asstId)
            const citations = asCitationMap(payload.citations)
            patchAssistant((m) => ({ ...m, sources: list, citations: citations ?? m.citations }))
          } else if (eventName === 'images') {
            const imgs: ResearchImageItem[] = Array.isArray(payload.images) ? payload.images : []
            if (imgs.length > 0) {
              setSelectedResearchMsgId(asstId)
              patchAssistant((m) => ({ ...m, images: imgs }))
            }
          } else if (eventName === 'videos') {
            const vids: FreeChatVideo[] = Array.isArray(payload.videos) ? payload.videos : []
            if (vids.length > 0) {
              setSelectedResearchMsgId(asstId)
              patchAssistant((m) => ({ ...m, videos: vids }))
            }
          } else if (eventName === 'widget') {
            if (payload.widget && typeof payload.widget === 'object') {
              patchAssistant((m) => ({ ...m, widget: payload.widget as FreeChatWidget }))
            }
          } else if (eventName === 'delta') {
            if (typeof payload.text === 'string') {
              patchAssistant((m) => ({ ...m, text: payload.text }))
            }
          } else if (eventName === 'done') {
            patchAssistant((m) => ({
              ...m,
              text: typeof payload.text === 'string' && payload.text ? payload.text : m.text,
              sources: Array.isArray(payload.sources) ? payload.sources : m.sources,
              citations: asCitationMap(payload.citations) ?? m.citations,
              images: Array.isArray(payload.images) && payload.images.length ? payload.images : m.images,
              videos: Array.isArray(payload.videos) && payload.videos.length ? payload.videos : m.videos,
              widget: payload.widget ?? m.widget,
              followUps: Array.isArray(payload.followUps) ? payload.followUps : m.followUps,
              elapsedMs: typeof payload.elapsedMs === 'number' ? payload.elapsedMs : m.elapsedMs,
              streaming: false,
            }))
          } else if (eventName === 'error') {
            patchAssistant((m) => ({
              ...m,
              streaming: false,
              error: payload.message || 'Something went wrong. Please try again.',
            }))
          }
        }

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const parts = buffer.split('\n\n')
          buffer = parts.pop() ?? ''
          for (const part of parts) {
            if (part.trim()) processFrame(part)
          }
        }
        if (buffer.trim()) processFrame(buffer)
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          patchAssistant((m) => ({
            ...m,
            streaming: false,
            error: 'Connection interrupted. Please try sending your question again.',
          }))
        }
      } finally {
        abortRef.current = null
        setStreaming(false)
        patchAssistant((m) => (m.streaming ? { ...m, streaming: false } : m))
      }
    },
    [input, attachments, streaming, webSearch, imageMode, imageTransparent, imageAspectRatio, focus, depth, siteDomain, setServerChatId, userScope, isMobileViewport],
  )

  /** Regenerate and Retry share one in-place path: replace this assistant response, never append a duplicate turn. */
  const regenerateAssistantResponse = useCallback(
    (assistantId: string) => {
      const list = messagesRef.current
      const idx = list.findIndex((m) => m.id === assistantId)
      if (idx <= 0 || list[idx].role !== 'assistant') return
      const prevUser = [...list.slice(0, idx)].reverse().find((m) => m.role === 'user')
      if (!prevUser || !prevUser.text.trim()) return
      void sendMessage(undefined, { replaceAssistantId: assistantId, userMessageId: prevUser.id })
    },
    [sendMessage],
  )

  const handleCopy = useCallback((id: string, text: string) => {
    const markCopied = () => {
      setCopiedId(id)
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800)
    }
    const fallbackCopy = () => {
      try {
        const el = document.createElement('textarea')
        el.value = text
        el.setAttribute('readonly', '')
        el.style.position = 'fixed'
        el.style.opacity = '0'
        document.body.appendChild(el)
        el.select()
        document.execCommand('copy')
        document.body.removeChild(el)
        markCopied()
      } catch {
        // Ignore clipboard denial in restricted contexts
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(markCopied).catch(fallbackCopy)
    } else {
      fallbackCopy()
    }
  }, [])
  // Close Focus menu on outside click
  useEffect(() => {
    if (!focusMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (focusMenuRef.current && !focusMenuRef.current.contains(e.target as Node)) {
        setFocusMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [focusMenuOpen])

  // Restore the active thread after a reload (DEF-010). Runs in an effect so SSR markup is untouched.
  // Skipped when /chat?q=... auto-runs a new question, which starts its own conversation.
  const restoredActiveThreadRef = useRef(false)
  useEffect(() => {
    if (restoredActiveThreadRef.current || typeof window === 'undefined') return
    restoredActiveThreadRef.current = true
    const q = new URLSearchParams(window.location.search).get('q')?.trim()
    if (q) return
    const activeId = getActiveFreeChatThreadId()
    if (!activeId) return
    const found = getFreeChatThread(activeId)
    if (!found || found.messages.length === 0) return
    const restored = found.messages as ChatMessage[]
    setThreadId(found.id)
    setMessages(restored)
    hydrateThreadImages(restored)
    setServerChatId(found.serverChatId)
  }, [hydrateThreadImages, setServerChatId])

  // /chat URL query params: ?depth= applies on load with or without ?q=; ?q=... auto-runs once
  // (normalizes URL immediately so refresh never loops)
  useEffect(() => {
    if (urlQueryRanRef.current || typeof window === 'undefined') return
    urlQueryRanRef.current = true
    const sp = new URLSearchParams(window.location.search)

    const dParam = normalizeDepthParam(sp.get('depth'))
    if (dParam) setDepth(dParam)

    const q = sp.get('q')?.trim()
    if (!q) return

    const fParam = sp.get('focus')?.trim().toLowerCase()
    if (fParam && ['web', 'discussions', 'academic', 'videos', 'site'].includes(fParam)) {
      setFocus(fParam as FreeChatFocus)
    }
    const sParam = sp.get('site')?.trim()
    if (sParam) setSiteDomain(sanitizeSiteDomain(sParam))

    // Normalize URL right away so reload does not loop
    window.history.replaceState(null, '', '/chat')
    void sendMessage(q, undefined, dParam ?? undefined)
  }, [sendMessage])


  const renderComposer = (compact: boolean) => (
    <div
      ref={composerCardRef}
      data-testid="chat-composer"
      data-mobile-collapsed={mobileComposerCollapsed ? 'true' : 'false'}
      onFocusCapture={handleComposerFocus}
      onPointerDownCapture={() => {
        pointerGestureRef.current = true
      }}
      onClickCapture={(e) => {
        pointerGestureRef.current = false
        if (!mobileComposerCollapsed || !isMobileViewport) return
        const target = e.target as HTMLElement
        // The compact Send button sends (or does nothing while disabled) without opening the full composer.
        if (target.closest('[data-compact-send]')) return
        // Expand on click (not pointerdown/focus): expanding earlier moves the layout under the finger, so the
        // click that ends the tap would land on whatever control moved into that spot (e.g. the Agent tab).
        // [+] must focus the textarea here: expanding unmounts [+], and React flushes that before its own onClick.
        const onExpandButton = Boolean(target.closest('[data-testid="composer-expand-btn"]'))
        expandMobileComposer(onExpandButton || !target.closest('button, a, input'))
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files)
      }}
      className={cn(
        'w-full max-w-full border bg-white shadow-[0_14px_40px_-18px_rgba(11,31,51,0.16)] transition-[border-radius,box-shadow,border-color] duration-200 focus-within:border-[#1652f0]/50 focus-within:shadow-[0_16px_44px_-16px_rgba(22,82,240,0.22)]',
        mobileComposerCollapsed ? 'rounded-2xl max-md:rounded-[28px]' : 'rounded-2xl',
        dragOver ? 'border-[#1652f0] ring-2 ring-[#1652f0]/20' : 'border-[#d5dfea]',
      )}
    >
      {/* Mode switcher bar */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-2.5 py-2.5 sm:px-3.5',
          mobileComposerCollapsed && 'max-md:hidden',
        )}
      >
        <div className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-xl bg-[#f2f5fa] p-1 sm:gap-1" role="tablist" aria-label="Transovo modes">
          <button
            type="button"
            role="tab"
            aria-selected="true"
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-[#0b1f33] shadow-xs sm:gap-1.5 sm:px-3"
          >
            <Sparkles className="size-3.5 text-[#1652f0]" aria-hidden />
            <span>Chat</span>
            <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#0f3fc4]">Free</span>
          </button>
          {SHOW_PHASE2_NAV_SURFACES && (
          <button
            type="button"
            role="tab"
            aria-selected="false"
            onClick={() => setProModal('agent')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground sm:gap-1.5 sm:px-3"
          >
            <Bot className="size-3.5" aria-hidden />
            <span>Agent</span>
          </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected="false"
            onClick={() => setProModal('builder')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground sm:gap-1.5 sm:px-3"
          >
            <Hammer className="size-3.5" aria-hidden />
            <span>Builder</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {imageMode ? (
            <Link
              href={hrefs.images}
              data-testid="chat-open-images-studio-top"
              className="inline-flex items-center gap-1 rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-1 text-[11px] font-medium text-[#0f3fc4] transition-colors hover:bg-[#dce8ff]"
            >
              <span>Open Images Studio ↗</span>
            </Link>
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={webSearch}
              data-testid="live-web-search-toggle"
              onClick={() => setWebSearch((v) => !v)}
              title={webSearch ? 'Click to turn off live web search for direct answers' : 'Click to turn on live web search'}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
                webSearch
                  ? 'bg-[#eaf7f1] text-[#0e6b4a] hover:bg-[#dbf2e7]'
                  : 'bg-[#f1f5f9] text-[#64748b] hover:bg-[#e2e8f0]',
              )}
            >
              <span className={cn('size-1.5 rounded-full', webSearch ? 'bg-[#0e8a5f]' : 'bg-[#94a3b8]')} />
              {webSearch ? 'Live web search' : 'Web search off'}
            </button>
          )}
        </div>
      </div>

      {/* Pending attachments */}
      {(attachments.length > 0 || uploadError) && (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3" data-testid="chat-attachment-chips">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="inline-flex items-center gap-2 rounded-xl border border-[#dce6fb] bg-[#f5f8ff] py-1 pr-1.5 pl-2 text-xs text-[#0b1f33]"
            >
              {att.kind === 'image' && att.previewUrl ? (
                <img src={att.previewUrl} alt={att.name} className="size-7 rounded-md object-cover" />
              ) : att.kind === 'video' ? (
                <Video className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
              ) : att.kind === 'audio' ? (
                <Volume2 className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
              ) : (
                <FileText className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
              )}
              <span className="max-w-[160px] truncate font-medium">{att.name}</span>
              <span className="text-[10px] text-[#64748b]">{att.sizeLabel}</span>
              <button
                type="button"
                onClick={() => removeAttachment(att.id)}
                aria-label={`Remove ${att.name}`}
                className="inline-flex size-5 items-center justify-center rounded-md text-[#64748b] hover:bg-white hover:text-[#0b1f33]"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          ))}
          {uploadError && <span className="text-xs font-medium text-destructive">{uploadError}</span>}
        </div>
      )}

      {/* Textarea (single element; on mobile it doubles as the compact idle bar's input) */}
      <div
        className={cn(
          'px-4 pt-3 pb-2',
          mobileComposerCollapsed && 'max-md:flex max-md:items-center max-md:gap-1.5 max-md:py-2 max-md:pr-2 max-md:pl-2',
        )}
      >
        {mobileComposerCollapsed && (
          <button
            type="button"
            aria-label="Expand composer options"
            data-testid="composer-expand-btn"
            onClick={() => expandMobileComposer(true)}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f2f5fa] text-[#334155] transition-colors hover:bg-[#eaf1ff] hover:text-[#0f3fc4] md:hidden"
          >
            <Plus className="size-5" aria-hidden />
          </button>
        )}
        <textarea
          ref={textareaRef}
          rows={mobileComposerCollapsed && isMobileViewport ? 1 : hasMessages ? 1 : 2}
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            autoResize()
          }}
          onPaste={(e) => {
            const items = e.clipboardData?.items
            if (!items) return
            const pastedFiles: File[] = []
            for (const item of Array.from(items)) {
              if (item.kind === 'file') {
                const f = item.getAsFile()
                if (f) pastedFiles.push(f)
              }
            }
            if (pastedFiles.length > 0) addFiles(pastedFiles)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void sendMessage()
            }
          }}
          placeholder={
            mobileComposerCollapsed && isMobileViewport
              ? imageMode
                ? 'Describe your image...'
                : 'Ask anything...'
              : imageMode
                ? 'Describe the image or transparent logo you want to create…'
                : 'Ask anything — compare products, research live facts, draft, or plan…'
          }
          aria-label="Ask Transovo AI"
          className={cn(
            'w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#0b1f33] placeholder:text-[#56677e] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
            mobileComposerCollapsed && 'max-md:h-10 max-md:min-w-0 max-md:flex-1 max-md:overflow-hidden max-md:py-2 max-md:leading-6',
          )}
        />
        {mobileComposerCollapsed && (
          <div className="flex shrink-0 items-center md:hidden" data-compact-send>
            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop generating"
                className="inline-flex size-10 items-center justify-center rounded-full bg-[#0b1f33] text-white transition-colors hover:bg-[#1e3a8a]"
              >
                <Square className="size-3 fill-current" aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className="inline-flex size-10 items-center justify-center rounded-full bg-[#1652f0] text-white shadow-xs transition-all duration-200 hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#d5dfea] disabled:text-white"
              >
                <ArrowUp className="size-4" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mobile-only collapse control row (expanded state) */}
      {!mobileComposerCollapsed && (
        <div className="flex justify-end px-2.5 pt-1.5 md:hidden">
          <button
            type="button"
            aria-label="Collapse composer"
            data-testid="composer-collapse-btn"
            onClick={() => collapseMobileComposer(true)}
            className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-[#64748b] transition-colors hover:bg-[#f2f5fa] hover:text-[#0b1f33]"
          >
            <ChevronUp className="size-3.5" aria-hidden />
            <span>Collapse</span>
          </button>
        </div>
      )}

      {/* Bottom toolbar: stays on one row when the desktop Research rail narrows the composer (compact). */}
      <div
        className={cn(
          'flex flex-nowrap items-end justify-between gap-2 px-3.5 pb-3 pt-1',
          mobileComposerCollapsed && 'max-md:hidden',
        )}
      >
        <div
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted-foreground',
            // Below lg the mobile Research Bar is inline, so keep wrapping and never clip controls.
            compact ? 'flex-wrap lg:flex-nowrap lg:overflow-hidden' : 'flex-wrap',
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.css,.js,.ts,.tsx,.jsx,.py,.sql,.log"
            data-testid="chat-file-input"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            data-testid="chat-attach-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={streaming}
            aria-label="Attach files or images"
            title="Attach images, video, audio, PDFs, or text/CSV/code files"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-[#f8fafc] px-2.5 text-xs font-medium text-[#334155] transition-all hover:border-[#1652f0]/35 hover:text-[#0f3fc4] disabled:opacity-50"
          >
            <Paperclip className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">Attach</span>
          </button>
          {!imageMode && (
            <>
              {/* Quiet Focus selector */}
              <div className="relative" ref={focusMenuRef}>
                <button
                  type="button"
                  data-testid="focus-selector-btn"
                  onClick={() => setFocusMenuOpen((v) => !v)}
                  aria-haspopup="listbox"
                  aria-expanded={focusMenuOpen}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all',
                    focus !== 'web'
                      ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4]'
                      : 'border-border bg-[#f8fafc] text-[#334155] hover:border-[#1652f0]/35 hover:text-[#0f3fc4]',
                  )}
                >
                  {(() => {
                    const ActiveIcon = FOCUS_OPTIONS.find((o) => o.id === focus)?.icon ?? Globe
                    return <ActiveIcon className="size-3.5 shrink-0" aria-hidden />
                  })()}
                  <span>{FOCUS_OPTIONS.find((o) => o.id === focus)?.label ?? 'Web'}</span>
                  <ChevronDown className={cn('size-3 transition-transform', focusMenuOpen && 'rotate-180')} aria-hidden />
                </button>
                {focusMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Search focus"
                    data-testid="focus-selector-menu"
                    className="absolute bottom-full left-0 z-50 mb-1.5 w-48 overflow-hidden rounded-xl border border-[#dce5f0] bg-white p-1 shadow-[0_12px_32px_-12px_rgba(11,31,51,0.22)]"
                  >
                    {FOCUS_OPTIONS.map((opt) => {
                      const Icon = opt.icon
                      const active = focus === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setFocus(opt.id)
                            setFocusMenuOpen(false)
                          }}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors',
                            active
                              ? 'bg-[#eaf1ff] text-[#0f3fc4]'
                              : 'text-[#334155] hover:bg-[#f4f7fb] hover:text-[#0b1f33]',
                          )}
                        >
                          <Icon className="size-3.5 shrink-0" aria-hidden />
                          <span className="flex-1">{opt.label}</span>
                          {active && <Check className="size-3.5 text-[#1652f0]" aria-hidden />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {focus === 'site' && (
                <input
                  type="text"
                  value={siteDomain}
                  onChange={(e) => setSiteDomain(e.target.value)}
                  placeholder="e.g. reuters.com"
                  aria-label="Specific website domain"
                  data-testid="focus-site-input"
                  className="h-8 w-36 rounded-lg border border-[#1652f0]/35 bg-white px-2.5 text-xs text-[#0b1f33] placeholder:text-[#94a3b8] focus:border-[#1652f0] focus:outline-none"
                />
              )}

              {/* Quiet research depth pill (Standard / Deep) */}
              <div
                role="group"
                aria-label="Research depth"
                data-testid="depth-selector"
                className="inline-flex h-8 items-center rounded-lg border border-border bg-[#f8fafc] p-0.5"
              >
                <Gauge className="ml-1.5 mr-1 hidden size-3 text-[#64748b] sm:inline-block" aria-hidden />
                {DEPTH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={depth === opt.id}
                    onClick={() => setDepth(opt.id)}
                    className={cn(
                      'rounded-md px-2 py-1 text-[11px] font-medium transition-all',
                      depth === opt.id
                        ? 'bg-white text-[#0f3fc4] shadow-2xs'
                        : 'text-[#52657a] hover:text-[#0b1f33]',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setImageMode((v) => !v)}
            aria-pressed={imageMode}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all',
              imageMode
                ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4] shadow-xs'
                : 'border-border bg-[#f8fafc] text-[#334155] hover:border-[#1652f0]/35 hover:text-[#0f3fc4]',
            )}
          >
            <ImageIcon className="size-3.5" aria-hidden />
            <span>Create image</span>
          </button>
          {imageMode && (
            <>
              <button
                type="button"
                data-testid="chat-image-transparent-toggle"
                onClick={() => setImageTransparent((v) => !v)}
                aria-pressed={imageTransparent}
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-all',
                  imageTransparent
                    ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4]'
                    : 'border-border bg-white text-muted-foreground hover:text-foreground',
                )}
              >
                <span>{imageTransparent ? 'Transparent PNG on' : 'Transparent PNG'}</span>
              </button>
              <label className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-[#334155]">
                <span className="text-[#64748b]">Ratio</span>
                <select
                  aria-label="Image aspect ratio"
                  data-testid="chat-image-ratio-select"
                  value={imageAspectRatio}
                  onChange={(e) => setImageAspectRatio(e.target.value as '1:1' | '16:9' | '9:16' | '3:4' | '4:3')}
                  className="bg-transparent font-semibold text-[#0b1f33] focus:outline-none"
                >
                  <option value="1:1">1:1</option>
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="3:4">3:4</option>
                  <option value="4:3">4:3</option>
                </select>
              </label>
            </>
          )}
          {!compact && (
            <span className="hidden sm:inline">
              {imageMode ? (
                <>
                  Free image creation · Need 19 styles or batch?{' '}
                  <Link href={hrefs.images} className="font-medium text-[#1652f0] hover:underline">
                    Open Images Studio ↗
                  </Link>
                </>
              ) : webSearch ? (
                'Free unlimited chat · Clickable web citations · Enter to send'
              ) : (
                'Free unlimited chat · Direct Muse Ember 1.1 · Enter to send'
              )}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 self-end">
          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop generating"
              className="inline-flex h-11 sm:h-9 items-center gap-1.5 rounded-xl bg-[#0b1f33] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1e3a8a]"
            >
              <Square className="size-3 fill-current" aria-hidden />
              Stop
            </button>
          ) : (
            <button
              type="button"
              data-testid="chat-send-btn"
              onClick={() => void sendMessage()}
              disabled={!input.trim() && attachments.length === 0}
              aria-label="Send message"
              className="inline-flex size-11 sm:size-9 items-center justify-center rounded-xl bg-[#1652f0] text-white shadow-xs transition-all duration-200 hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#d5dfea] disabled:text-white"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div data-marketing className="relative flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      <style>{`@media (min-width: 768px) { html:has([data-marketing]) { font-size: 100%; } }`}</style>

      {/* Top Navigation matching transovo.ai */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-1.5 px-3 sm:gap-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <SidebarTrigger className="sm:-ml-1" aria-label="Toggle navigation sidebar" />
            <MarketingLogo className="max-sm:[&_[role=img]]:text-[1.05rem]" />
            <span className="hidden rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4] sm:inline-flex">
              Free Chat
            </span>
          </div>

          <nav aria-label="Transovo Pillars" className="hidden items-center gap-1 md:flex">
            <Link
              href={hrefs.images}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Images
            </Link>
            {SHOW_PHASE2_NAV_SURFACES && (
            <button
              type="button"
              onClick={() => setProModal('agent')}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Agent
            </button>
            )}
            <button
              type="button"
              onClick={() => setProModal('builder')}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Builder
            </button>

          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href={hrefs.images}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-white px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted md:hidden"
            >
              <ImageIcon className="size-3.5 text-[#1652f0] max-[379px]:hidden" aria-hidden />
              Images
            </Link>
            {hasMessages && (
              <button
                type="button"
                onClick={() => void handleNewChat()}
                aria-label="New chat"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-white px-2 text-xs font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted sm:px-3"
              >
                <Plus className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">New chat</span>
              </button>
            )}
            <Link
              href={hrefs.app}
              className="hidden h-9 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              Log in
            </Link>
            <Link
              href={hrefs.app}
              className="group inline-flex h-9 shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium whitespace-nowrap text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4] sm:gap-1.5 sm:px-4 sm:text-sm"
            >
              Get started
              <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main" className="relative flex flex-1 flex-col">
        {!hasMessages && <FreeChatRibbon />}

        {!hasMessages ? (
          /* Empty State Hero */
          <div className="relative mx-auto flex w-full max-w-[1024px] flex-1 flex-col items-center justify-center px-6 pt-14 pb-20 sm:pt-20 lg:px-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-white/85 py-1 pr-3.5 pl-1.5 text-xs font-medium text-foreground/85 shadow-xs backdrop-blur">
              <span className="rounded-full bg-[#1652f0] px-2 py-0.5 text-[11px] font-semibold text-white">Free</span>
              Live search-backed answers · No sign-up required
            </div>

            <h1 className="mt-6 max-w-3xl text-center text-balance text-4xl font-light leading-[1.06] tracking-[-0.035em] text-[#0b1f33] sm:text-6xl">
              Ask anything. Get cited answers in seconds.
            </h1>

            <p className="mt-4 max-w-2xl text-center text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Instant web research and clear problem-solving for free. When you want AI to actually do the work, switch
              to Transovo <strong className="font-medium text-foreground">Agents</strong>,{' '}
              <strong className="font-medium text-foreground">Images</strong>, and{' '}
              <strong className="font-medium text-foreground">Builder</strong>.
            </p>

            {/* Centered Flagship Composer */}
            <div className="mt-9 w-full max-w-[960px]">{renderComposer(false)}</div>

            {/* Starter Prompt Chips */}
            <div className="mt-6 grid w-full max-w-[960px] grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => void sendMessage(item.prompt)}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-border bg-white/85 px-4 py-3 text-left backdrop-blur transition-all duration-200 hover:border-[#1652f0]/35 hover:bg-white hover:shadow-xs"
                >
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1652f0]">
                      {item.tag}
                    </span>
                    <div className="mt-0.5 text-sm font-medium leading-snug text-foreground group-hover:text-[#0f3fc4]">
                      {item.title}
                    </div>
                  </div>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-[#1652f0]" aria-hidden />
                </button>
              ))}
            </div>

            {/* 3-Pillar Strip (Stripe-style hairline dividers): Agent, Builder, Images */}
            <div className={cn('mt-16 grid w-full max-w-[960px] grid-cols-1 gap-6 border-t border-border pt-10', SHOW_PHASE2_NAV_SURFACES ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
              {EMPTY_STATE_PILLARS.filter((p) => SHOW_PHASE2_NAV_SURFACES || p.key !== 'agent').map((p) => {
                const Icon = p.icon
                const content = (
                  <>
                    <span className="flex size-9 items-center justify-center rounded-lg bg-[#eaf1ff] text-[#1652f0]">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <h2 className="mt-3 text-sm font-semibold text-foreground group-hover:text-[#0f3fc4]">{p.title}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                  </>
                )
                const className =
                  'group flex flex-col items-start rounded-xl p-2 text-left transition-colors hover:bg-[#f6f9fc]'
                return p.kind === 'link' ? (
                  <Link key={p.key} href={p.href} className={className}>
                    {content}
                  </Link>
                ) : (
                  <button key={p.key} type="button" onClick={() => setProModal(p.mode)} className={className}>
                    {content}
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          /* Active Conversation Layout */
          <>
            <div
              style={{
                paddingBottom:
                  'calc(var(--fc-composer-h, 180px) + 32px + env(safe-area-inset-bottom, 0px) + var(--fc-vv-bottom, 0px))',
              }}
              className={cn(
                'mx-auto w-full flex-1 px-6 pt-8 lg:px-8',
                activeResearchMsg ? 'max-w-[1240px] lg:flex lg:items-start lg:gap-7' : 'max-w-[960px]',
              )}
            >
              <div className="min-w-0 flex-1 space-y-8">
                {messages.map((msg) => (
                  <div key={msg.id} className="min-w-0 max-w-full">
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] space-y-2 break-words rounded-2xl border border-[#dce6fb] bg-[#f2f6ff] px-4 py-3 text-[15px] leading-relaxed text-[#0b1f33]">
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {msg.attachments.map((att, idx) => (
                                <div
                                  key={`${att.name}-${idx}`}
                                  className="inline-flex items-center gap-2 rounded-xl border border-[#cfe0fb] bg-white px-2.5 py-1.5 text-xs text-[#0b1f33]"
                                >
                                  {att.kind === 'image' && att.previewUrl ? (
                                    <img src={att.previewUrl} alt={att.name} className="size-10 rounded-md object-cover" />
                                  ) : att.kind === 'video' ? (
                                    <Video className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
                                  ) : att.kind === 'audio' ? (
                                    <Volume2 className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
                                  ) : (
                                    <FileText className="size-4 shrink-0 text-[#1652f0]" aria-hidden />
                                  )}
                                  <span className="max-w-[180px] truncate font-medium">{att.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          <div>{msg.text}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0 max-w-full space-y-1">
                        <ActivityRail
                          activities={msg.activities ?? []}
                          streaming={msg.streaming}
                          elapsedMs={msg.elapsedMs}
                          sourceCount={msg.sources?.length ?? 0}
                        />
                        {msg.sources && msg.sources.length > 0 && (
                          <div className="hidden lg:block">
                            <SourceEvidenceStrip sources={msg.sources} />
                          </div>
                        )}
                        {((msg.sources && msg.sources.length > 0) ||
                          (msg.images && msg.images.length > 0) ||
                          (msg.videos && msg.videos.length > 0)) && (
                          <MobileResearchBar
                            sources={msg.sources ?? []}
                            images={msg.images ?? []}
                            videos={msg.videos ?? []}
                          />
                        )}
                        {msg.widget && <InstantWidgetCard widget={msg.widget} />}
                        {msg.imageProgress && msg.streaming && (
                          <div className="my-2 max-w-md rounded-2xl border border-[#1652f0]/20 bg-white px-4 py-3 shadow-xs">
                            <div className="flex items-center gap-2.5 text-sm font-medium text-[#0b1f33]">
                              <span className="inline-block size-2 animate-pulse rounded-full bg-[#1652f0]" />
                              <span>{msg.imageProgress}</span>
                            </div>
                            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#eef2f8]">
                              <div
                                className="h-full w-2/3 animate-pulse rounded-full"
                                style={{ background: 'linear-gradient(90deg, #1652f0 0%, #38bdf8 60%, #2dd4bf 100%)' }}
                              />
                            </div>
                          </div>
                        )}
                        {msg.generatedImage && msg.generatedImage.dataUrl && (
                          <div className="my-3 max-w-md overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
                            <div
                              style={
                                msg.generatedImage.transparent
                                  ? {
                                      backgroundColor: '#f8fafc',
                                      backgroundImage:
                                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                                      backgroundSize: '18px 18px',
                                      backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px',
                                    }
                                  : undefined
                              }
                              className="relative aspect-square w-full bg-[#f8fafc]"
                            >
                              <img
                                src={msg.generatedImage.dataUrl}
                                alt={msg.generatedImage.prompt}
                                onLoad={() => {
                                  endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
                                }}
                                className={cn(
                                  'size-full',
                                  msg.generatedImage.transparent ? 'object-contain p-4' : 'object-cover',
                                )}
                              />
                              {msg.generatedImage.transparent && (
                                <span className="absolute top-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4] shadow-xs">
                                  Transparent PNG
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3.5 py-2.5">
                              <a
                                href={msg.generatedImage.dataUrl}
                                download={`transovo-${msg.generatedImage.id}.png`}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#eaf1ff] px-3 text-xs font-semibold text-[#0f3fc4] hover:bg-[#dce8ff]"
                              >
                                <Download className="size-3.5" aria-hidden />
                                Download PNG
                              </a>
                              <Link
                                href={hrefs.images}
                                onClick={() =>
                                  saveStudioHandoff({
                                    prompt: msg.generatedImage!.prompt,
                                    imageUrl: msg.generatedImage!.dataUrl,
                                    transparent: msg.generatedImage!.transparent,
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-white px-3 text-xs font-medium text-[#0b1f33] hover:bg-muted"
                              >
                                Open in Images Studio
                                <ArrowRight className="size-3.5" aria-hidden />
                              </Link>
                            </div>
                          </div>
                        )}
                        {msg.error ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#df1b41]/25 bg-[#df1b41]/5 px-4 py-3 text-sm text-[#0b1f33]">
                            <span>{msg.error}</span>
                            <button
                              type="button"
                              data-testid="chat-regenerate-btn"
                              disabled={streaming}
                              onClick={() => regenerateAssistantResponse(msg.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#df1b41]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#0b1f33] hover:bg-[#fef2f2] disabled:opacity-50"
                            >
                              <RefreshCw className="size-3.5" aria-hidden />
                              Retry
                            </button>
                          </div>
                        ) : msg.text ? (
                          <>
                          {!isBareCalculatorEcho(msg.widget, msg.text) ? (
                          <MarkdownAnswer
                            text={msg.text}
                            sources={msg.sources}
                            citations={msg.citations}
                            onSelectSource={(num, src) => handleSelectInlineSource(msg.id, num, src)}
                          />
                          ) : null}
                          </>
                        ) : msg.streaming ? (
                          <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                            <span className="inline-block size-2 animate-pulse rounded-full bg-[#1652f0]" />
                            <span>Working on your answer…</span>
                          </div>
                        ) : null}

                        {!msg.streaming && msg.followUps && msg.followUps.length > 0 && !msg.error && (
                          <div className="mt-4 pt-3 border-t border-[#e8eff7]" data-testid="follow-up-questions">
                            <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748b]">
                              Related follow-ups
                            </div>
                            <div className="flex flex-col gap-1.5">
                              {msg.followUps.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  disabled={streaming}
                                  onClick={() => void sendMessage(q)}
                                  className="group flex items-center justify-between gap-3 rounded-xl border border-[#e2ebf5] bg-[#f8fafd] px-3.5 py-2.5 text-left text-[13.5px] font-medium text-[#0b1f33] transition-all hover:border-[#1652f0]/35 hover:bg-[#f2f6ff] hover:text-[#0f3fc4] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <span className="min-w-0 flex-1">{q}</span>
                                  <ArrowUpRight className="size-3.5 shrink-0 text-[#64748b] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1652f0]" aria-hidden />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {!msg.streaming && msg.text && !msg.error && (
                          <div className="mt-2 flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.text)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="size-3.5 text-[#0e8a5f]" aria-hidden />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3.5" aria-hidden />
                                  Copy
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              data-testid="chat-regenerate-btn"
                              disabled={streaming}
                              onClick={() => regenerateAssistantResponse(msg.id)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                            >
                              <RefreshCw className="size-3.5" aria-hidden />
                              Regenerate
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                <div
                  ref={endRef}
                  className="h-px w-full"
                  style={{
                    scrollMarginBottom:
                      'calc(var(--fc-composer-h, 180px) + 28px + env(safe-area-inset-bottom, 0px) + var(--fc-vv-bottom, 0px))',
                  }}
                />
              </div>

              {activeResearchMsg && (
                <DesktopResearchRail
                  messageId={activeResearchMsg.id}
                  sources={activeResearchMsg.sources ?? []}
                  images={activeResearchMsg.images ?? []}
                  videos={activeResearchMsg.videos ?? []}
                  collapsed={railCollapsed}
                  onCollapsedChange={setRailCollapsed}
                  focusedSourceNumber={focusedSourceNumber}
                  focusedOverride={focusedOverride}
                  focusTick={focusTick}
                />
              )}
            </div>

            {/* Sticky Bottom Composer */}
            <div
              ref={composerBarRef}
              className="pointer-events-none sticky bottom-0 z-30 mt-auto w-full bg-gradient-to-t from-background via-background/95 to-transparent pt-6 pb-[calc(0.75rem+env(safe-area-inset-bottom)+var(--fc-vv-bottom,0px))]"
            >
              <div
                className={cn(
                  'mx-auto w-full px-5 sm:px-6 lg:px-8',
                  activeResearchMsg ? 'max-w-[1240px] lg:flex lg:items-end lg:gap-7' : 'max-w-[960px]',
                )}
              >
                <div className="pointer-events-auto min-w-0 flex-1">{renderComposer(Boolean(activeResearchMsg && !railCollapsed))}</div>
                {activeResearchMsg && !railCollapsed && <div className="hidden w-[280px] shrink-0 lg:block" aria-hidden />}
              </div>
            </div>
          </>
        )}
      </main>

      {proModal && <ProModeModal mode={proModal} onClose={() => setProModal(null)} />}
    </div>
  )
}
