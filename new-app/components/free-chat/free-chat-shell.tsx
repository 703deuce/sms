'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import { MarkdownTableScroll } from '@/components/free-chat/markdown-table-scroll'
import remarkGfm from 'remark-gfm'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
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
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Video,
  Volume2,
  X,
} from 'lucide-react'
import { MarketingLogo } from '@/components/marketing/logo'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import {
  FREE_CHAT_DELETE_EVENT,
  FREE_CHAT_NEW_EVENT,
  FREE_CHAT_PRO_MODAL_EVENT,
  FREE_CHAT_SELECT_EVENT,
  getActiveFreeChatThreadId,
  countThreadsWithServerChatId,
  getFreeChatThread,
  listFreeChatThreads,
  requestOpenFreeChatSearch,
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
  MobileSourcesCard,
  MOBILE_SOURCES_OPEN_EVENT,
  type MobileSourcesOpenDetail,
  StackedSourceBadge,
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
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type ActivityStep = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  query?: string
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
  /** Saved mid-answer so reload can recover from the harness session. */
  answerPending?: boolean
  elapsedMs?: number
  feedback?: 'up' | 'down'
  /** Saved assistant drafts for 1/N Regenerate navigation (UX-009). */
  versions?: ChatMessage[]
  activeVersion?: number
  error?: string
  stopped?: boolean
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
    label: 'Stripe vs Adyen pricing in 2026',
    prompt: 'Compare Stripe vs Adyen pricing, payout speeds, and developer experience in 2026 with sources.',
  },
  {
    tag: 'Research',
    label: 'NIST post-quantum encryption standards',
    prompt: 'What are the latest finalized NIST post-quantum encryption standards and which algorithms should engineering teams adopt first?',
  },
  {
    tag: 'Write',
    label: 'Launch post for a new AI feature',
    prompt: 'Write a sharp, Stripe-style 1-page launch announcement for a new AI assistant feature in a SaaS product.',
  },
  {
    tag: 'Plan',
    label: '3-tier SaaS pricing page outline',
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

type FreeChatHistoryTurn = { role: 'user' | 'assistant'; text: string }

/** Regenerate/Retry target: re-answer `userMessageId` and replace `replaceAssistantId` in place. */
type RegenerateTarget = { replaceAssistantId: string; userMessageId: string; editedUserText?: string }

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
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[30rem] overflow-hidden">
      <div className="tv-fc-wash absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-background" />
      <style>{`
        .tv-fc-wash {
          background:
            radial-gradient(ellipse 65% 45% at 50% 0%, rgba(37, 99, 235, 0.085) 0%, transparent 70%),
            radial-gradient(ellipse 42% 36% at 80% 10%, rgba(56, 189, 248, 0.07) 0%, transparent 68%),
            radial-gradient(ellipse 38% 32% at 18% 14%, rgba(45, 212, 191, 0.055) 0%, transparent 66%);
          animation: tv-fc-breathe 16s ease-in-out infinite alternate;
          will-change: transform, opacity;
        }
        @keyframes tv-fc-breathe {
          0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0.9; }
          100% { transform: translate3d(0, -6px, 0) scale(1.03); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) { .tv-fc-wash { animation: none; } }
      `}</style>
    </div>
  )
}

/** UX-006: plain-English step formatting using startsWith/slice only (zero regex on free text). */
function formatActivityStepLabel(step: ActivityStep): string {
  const rawQuery = (step.query ?? step.detail ?? '').trim()
  if (step.kind === 'search' && rawQuery) {
    const shortQ = rawQuery.length > 72 ? rawQuery.slice(0, 72) + '…' : rawQuery
    return step.done ? `Searched "${shortQ}"` : `Searching "${shortQ}"…`
  }
  const lbl = step.label || ''
  if (lbl.startsWith('Calculated on the server:')) {
    return 'Verified calculation:' + lbl.slice('Calculated on the server:'.length)
  }
  if (lbl.startsWith('Calculating on the server')) {
    return 'Verifying calculation…'
  }
  return lbl
}

function ActivityRail({
  activities,
  streaming,
  answerPending,
  elapsedMs,
  sourceCount,
  trailing,
}: {
  activities: ActivityStep[]
  streaming?: boolean
  answerPending?: boolean
  elapsedMs?: number
  sourceCount: number
  trailing?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  if (!activities.length) return null

  const activeStep = [...activities].reverse().find((a) => !a.done) ?? activities[activities.length - 1]
  const searchSteps = activities.filter((a) => a.kind === 'search' || a.kind === 'fetch')
  const secs = elapsedMs ? `${(elapsedMs / 1000).toFixed(1)}s` : null

  const desktopLabel = streaming
    ? formatActivityStepLabel(activeStep)
    : answerPending
      ? 'Recovering answer…'
      : searchSteps.length > 0
        ? `Researched ${searchSteps.length} ${searchSteps.length === 1 ? 'search' : 'searches'}${sourceCount > 0 ? ` · ${sourceCount} sources` : ''}${secs ? ` · ${secs}` : ''}`
        : `Answered directly${secs ? ` · ${secs}` : ''}`

  const mobileLabel = streaming
    ? formatActivityStepLabel(activeStep)
    : answerPending
      ? 'Recovering…'
      : searchSteps.length > 0
        ? `Researched${sourceCount > 0 ? ` · ${sourceCount} sources` : ''}${secs ? ` · ${secs}` : ''}`
        : `Answered${secs ? ` · ${secs}` : ''}`

  return (
    <div className="mb-2.5" data-testid="research-progress-card">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm"
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(
            'inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-all max-md:min-h-11',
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
          <span className="hidden sm:inline">{desktopLabel}</span>
          <span className="sm:hidden">{mobileLabel}</span>
          {streaming && sourceCount > 0 && (
            <span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#0f3fc4]">
              {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
            </span>
          )}
          <ChevronDown className={cn('size-3.5 shrink-0 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
        </Button>
        {trailing}
      </div>

      {open && (
        <div className="mt-2 rounded-xl border border-[#dce5f0] bg-[#f8fafd] px-3.5 py-2.5 text-xs">
          <ul className="space-y-1.5">
            {activities.map((step) => (
              <li key={step.id} className="flex items-start gap-2 text-[#475569]">
                {step.done ? (
                  <Check className="mt-0.5 size-3.5 shrink-0 text-[#0e8a5f]" aria-hidden />
                ) : (
                  <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-[#1652f0]" aria-hidden />
                )}
                <span className={cn('min-w-0 break-words', !step.done && 'font-medium text-[#0b1f33]')}>
                  {formatActivityStepLabel(step)}
                </span>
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

function extractNodeText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractNodeText).join('')
  if (node && typeof node === 'object' && 'props' in (node as { props?: { children?: React.ReactNode } })) {
    return extractNodeText((node as { props?: { children?: React.ReactNode } }).props?.children)
  }
  return ''
}

function extractCodeLanguage(node: React.ReactNode): string {
  const first = Array.isArray(node) ? node[0] : node
  if (!first || typeof first !== 'object' || !('props' in (first as { props?: { className?: string } }))) return ''
  const cls = (first as { props?: { className?: string } }).props?.className ?? ''
  for (const token of cls.split(' ')) {
    if (token.startsWith('language-')) return token.slice('language-'.length).trim()
  }
  return ''
}

function CodeBlockFrame({ children }: { children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false)
  const lang = extractCodeLanguage(children)
  const handleCopy = () => {
    const raw = extractNodeText(children)
    if (!raw) return
    const mark = () => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(raw).then(mark).catch(() => {})
    }
  }
  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-[#1e3a5f] bg-[#0b1f33] shadow-xs" data-testid="code-block-frame">
      <div className="flex items-center justify-between border-b border-[#1e3a5f]/90 bg-[#102944] px-3.5 py-1.5 text-[11px] font-medium text-[#cbd5e1]">
        <span className="font-mono tracking-wide uppercase">{lang || 'code'}</span>
        <Button variant="ghost"
          type="button"
          onClick={handleCopy}
          data-testid="code-block-copy-btn"
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white h-auto whitespace-normal"
        >
          {copied ? (
            <>
              <Check className="size-3 text-[#34d399]" aria-hidden />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3" aria-hidden />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre className="!m-0 !rounded-none !border-0">{children}</pre>
    </div>
  )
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
                pre: ({ children }) => <CodeBlockFrame>{children}</CodeBlockFrame>,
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
        <Button variant="ghost" size="icon-sm"
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </Button>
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
            <Button variant="outline"
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Keep using Free Chat
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function FreeChatShell({ userScope = 'guest' }: { userScope?: string }) {
  const { open: sidebarOpen, isMobile: sidebarIsMobile } = useSidebar()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [webSearch, setWebSearch] = useState(true)
  const [proModal, setProModal] = useState<ProMode>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sharedId, setSharedId] = useState<string | null>(null)
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [showScrollDown, setShowScrollDown] = useState(false)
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
        const isDocOrText =
          !isImage &&
          !isVideo &&
          !isAudio &&
          (file.type === 'application/pdf' ||
            file.type === 'application/json' ||
            file.type === 'application/xml' ||
            file.type === 'text/xml' ||
            file.type.startsWith('text/') ||
            /\.(pdf|txt|md|csv|tsv|json|xml|yaml|yml|html|css|js|ts|tsx|jsx|py|sql|log)$/i.test(file.name))
        if (!isImage && !isVideo && !isAudio && !isDocOrText) {
          setUploadError(`"${file.name}" isn't a supported file type. Attach images, video, audio, PDFs, or text/CSV/code files.`)
          continue
        }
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
    const storedThread = getFreeChatThread(threadId)
    const firstUser = messages.find((m) => m.role === 'user')?.text?.trim() || 'New chat'
    const autoTitle = firstUser.length > 64 ? firstUser.slice(0, 64) + '…' : firstUser
    const freshThread = getFreeChatThread(threadId)
    const title =
      freshThread?.titleCustom && freshThread.title
        ? freshThread.title
        : storedThread?.titleCustom && storedThread.title
          ? storedThread.title
          : autoTitle
    saveFreeChatThread({
      id: threadId,
      title,
      titleCustom: freshThread?.titleCustom ?? storedThread?.titleCustom,
      updatedAt: new Date().toISOString(),
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        attachments: m.attachments?.map(({ name, kind, sizeLabel }) => ({ name, kind, sizeLabel })),
        answerPending: Boolean(m.answerPending || m.streaming),
        activities: m.activities,
        sources: m.sources,
        citations: m.citations,
        images: m.images,
        videos: m.videos,
        widget: m.widget,
        followUps: m.followUps,
        elapsedMs: m.elapsedMs,
        feedback: m.feedback,
        versions: m.versions?.map((v) => ({
          id: v.id,
          role: v.role,
          text: v.text,
          activities: v.activities,
          sources: v.sources,
          citations: v.citations,
          images: v.images,
          videos: v.videos,
          widget: v.widget,
          followUps: v.followUps,
          elapsedMs: v.elapsedMs,
          feedback: v.feedback,
          generatedImage: v.generatedImage,
        })),
        activeVersion: m.activeVersion,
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
      tryRecoverPendingAssistant(restored, found.serverChatId)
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
  const recoverAbortRef = useRef<AbortController | null>(null)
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
      // Mobile/tablet (< lg): open that answer's Sources sheet with the tapped [n] source expanded.
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        const detail: MobileSourcesOpenDetail = { messageId: msgId, sourceNumber, override: source }
        window.dispatchEvent(new CustomEvent<MobileSourcesOpenDetail>(MOBILE_SOURCES_OPEN_EVENT, { detail }))
        return
      }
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
    recoverAbortRef.current?.abort()
    recoverAbortRef.current = null
    const harnessChatId = serverChatIdRef.current
    if (harnessChatId) {
      void fetch('/api/free-chat/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: harnessChatId }),
      }).catch(() => {})
    }
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
    setMessages((prev) =>
      prev.flatMap((m) => {
        if (!m.streaming && !m.answerPending) return [m]
        const cleared = {
          ...m,
          streaming: false,
          answerPending: false,
          text: '',
          activities: undefined,
          sources: undefined,
          citations: undefined,
          images: undefined,
          videos: undefined,
          widget: undefined,
          followUps: undefined,
          imageProgress: undefined,
          generatedImage: undefined,
          error: undefined,
          stopped: true as const,
        }
        const hasContent =
          Boolean(cleared.text?.trim()) ||
          Boolean(cleared.widget) ||
          Boolean(cleared.generatedImage) ||
          Boolean(cleared.error)
        if (!hasContent) return []
        return [cleared]
      }),
    )
    setSelectedResearchMsgId(null)
    setFocusedSourceNumber(null)
    setFocusedOverride(null)
  }, [])

  /** Single composer reset shared by every New chat path and active-thread deletion. */
  const resetComposerState = useCallback(() => {
    setInput('')
    setImageMode(false)
    setImageTransparent(false)
    setImageAspectRatio('1:1')
    setFocus('web')
    setDepth('balanced')
    setSiteDomain('')
    setFocusMenuOpen(false)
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
    // Rotate visitor session cookie only; per-thread harness ids are allocated on first send.
    void fetch('/api/free-chat/reset', { method: 'POST' }).catch(() => {})
  }, [handleStop, resetComposerState, setServerChatId])

  const handleNewChat = useCallback(async () => {
    startFreshThread()
  }, [startFreshThread])

  const recoverAssistantAnswer = useCallback(
    async (assistantId: string, harnessChatId: string) => {
      recoverAbortRef.current?.abort()
      const ctrl = new AbortController()
      recoverAbortRef.current = ctrl
      setStreaming(true)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, streaming: true, answerPending: true, error: undefined } : m,
        ),
      )

      const finalizeRecoveredAssistant = () => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  streaming: false,
                  answerPending: false,
                  error: m.text?.trim() ? undefined : 'Answer was interrupted before it finished. Try again.',
                }
              : m,
          ),
        )
      }

      const readRecoverPushStream = async (): Promise<'still_running' | 'finished'> => {
        const res = await fetch('/api/free-chat/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId: harnessChatId }),
          signal: ctrl.signal,
        })
        if (!res.ok || !res.body) {
          throw new Error('recover failed')
        }
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let stillRunning = false
        const processFrame = (block: string) => {
          let eventName = 'message'
          const dataLines: string[] = []
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim()
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
          }
          if (!dataLines.length) return
          let payload: {
            text?: string
            message?: string
            stillRunning?: boolean
            sources?: SourceItem[]
            citations?: Record<string, import('@/lib/source-evidence').VerifiedCitation>
          }
          try {
            payload = JSON.parse(dataLines.join('\n'))
          } catch {
            return
          }
          if (eventName === 'sources' || eventName === 'source') {
            const list: SourceItem[] = Array.isArray(payload.sources) ? payload.sources : []
            const citations = payload.citations
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, sources: list, citations: citations ?? m.citations } : m,
              ),
            )
          } else if (eventName === 'delta' && typeof payload.text === 'string') {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: payload.text! } : m)),
            )
          } else if (eventName === 'activity' || eventName === 'progress') {
            const raw = payload as Partial<ActivityStep> & { step?: string; label?: string }
            const step: ActivityStep = {
              id: typeof raw.id === 'string' && raw.id ? raw.id : `recover-${Date.now()}`,
              kind: raw.kind ?? 'thinking',
              label: raw.label ?? raw.step ?? 'Recovering answer…',
              detail: raw.detail,
              query: raw.query,
              done: Boolean(raw.done),
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, activities: [step] } : m)),
            )
          } else if (eventName === 'done') {
            if (payload.stillRunning) {
              stillRunning = true
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, streaming: true, answerPending: true, error: undefined }
                    : m,
                ),
              )
              return
            }
            if (typeof payload.text === 'string' && payload.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text: payload.text!,
                        streaming: false,
                        answerPending: false,
                        activities: undefined,
                        error: undefined,
                        sources: Array.isArray(payload.sources) ? payload.sources : m.sources,
                        citations: payload.citations ?? m.citations,
                      }
                    : m,
                ),
              )
            }
          } else if (eventName === 'error') {
            throw new Error(payload.message || 'recover failed')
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
        return stillRunning ? 'still_running' : 'finished'
      }

      let recoverLeavePending = false
      const maxRecoverChains = 120
      let recoverChains = 0
      try {
        while (!ctrl.signal.aborted) {
          if (recoverChains >= maxRecoverChains) {
            recoverLeavePending = true
            break
          }
          recoverChains += 1
          const outcome = await readRecoverPushStream()
          if (outcome === 'still_running') {
            recoverLeavePending = true
            continue
          }
          recoverLeavePending = false
          if (!ctrl.signal.aborted) {
            const asst = messagesRef.current.find((m) => m.id === assistantId)
            if (!asst?.text?.trim()) finalizeRecoveredAssistant()
          }
          break
        }
      } catch (err: unknown) {
        recoverLeavePending = false
        if ((err as { name?: string })?.name !== 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    streaming: false,
                    answerPending: false,
                    error: 'Could not recover that answer. Try sending your question again.',
                  }
                : m,
            ),
          )
        }
      } finally {
        recoverAbortRef.current = null
        if (!recoverLeavePending) {
          setStreaming(false)
        }
      }
    },
    [],
  )

  const tryRecoverPendingAssistant = useCallback(
    (restored: ChatMessage[], harnessChatId: string | undefined) => {
      if (!harnessChatId) return
      const last = restored[restored.length - 1]
      if (last?.role !== 'assistant' || !last.answerPending) return
      void recoverAssistantAnswer(last.id, harnessChatId)
    },
    [recoverAssistantAnswer],
  )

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
      const rawText = (regenerate?.editedUserText ?? (regenerateUser ? regenerateUser.text : (overrideText ?? input))).trim()
      const currentAttachments = overrideText || regenerate ? [] : attachments
      const hasFiles = currentAttachments.length > 0
      if ((!rawText && !hasFiles) || streaming) return
      const text = rawText || 'Please analyze the attached file(s).'

      // Prior turns only: for Regenerate/Retry, strictly before the regenerated user message.
      const historyEnd = regenerateUser ? snapshot.findIndex((m) => m.id === regenerateUser!.id) : snapshot.length
      const history = buildBoundedHistory(snapshot, historyEnd)
      const requestThreadId = threadIdRef.current
      let requestChatId = serverChatIdRef.current
      if (!requestChatId) {
        requestChatId = crypto.randomUUID()
        setServerChatId(requestChatId)
        setFreeChatThreadServerChatId(requestThreadId, requestChatId)
      }
      const threadHasPendingAnswer = snapshot.some(
        (m) => m.role === 'assistant' && Boolean(m.streaming || (m.answerPending && !m.text?.trim())),
      )
      if (!regenerate && !threadHasPendingAnswer && countThreadsWithServerChatId(requestChatId) > 1) {
        requestChatId = crypto.randomUUID()
        setServerChatId(requestChatId)
        setFreeChatThreadServerChatId(requestThreadId, requestChatId)
      }

      // UX-009: Preserve previous assistant drafts so users can step 1/N across regenerations.
      const priorVersions: ChatMessage[] = (() => {
        if (!regenerate || regenerate.editedUserText || !regenerateAssistant) return []
        const strip = (m: ChatMessage): ChatMessage => {
          const { versions: _v, activeVersion: _av, ...rest } = m
          return rest
        }
        if (regenerateAssistant.versions && regenerateAssistant.versions.length > 0) {
          const curIdx = regenerateAssistant.activeVersion ?? regenerateAssistant.versions.length - 1
          return regenerateAssistant.versions.map((v, i) => (i === curIdx ? strip(regenerateAssistant) : strip(v)))
        }
        if (regenerateAssistant.text && !regenerateAssistant.error) return [strip(regenerateAssistant)]
        return []
      })()

      const withVersionSync = (m: ChatMessage): ChatMessage => {
        if (priorVersions.length === 0) return m
        const { versions: _v, activeVersion: _av, ...snap } = m
        return {
          ...m,
          versions: [...priorVersions, snap],
          activeVersion: priorVersions.length,
        }
      }

      /** Append a new user+assistant turn, or reset the regenerated assistant in place and drop later turns. */
      const placeAssistantTurn = (asstMsg: ChatMessage) => {
        const placed = withVersionSync(asstMsg)
        if (!regenerate) {
          setMessages((prev) => [...prev, userMsg, placed])
          return
        }
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === regenerate.replaceAssistantId)
          if (idx === -1) {
            // Edited user message that had no assistant reply yet
            const uIdx = prev.findIndex((m) => m.id === regenerate.userMessageId)
            if (uIdx === -1) return prev
            const updatedUser = regenerate.editedUserText
              ? { ...prev[uIdx], text: regenerate.editedUserText }
              : prev[uIdx]
            return [...prev.slice(0, uIdx), updatedUser, placed]
          }
          const updatedPrev = regenerate.editedUserText
            ? prev.slice(0, idx).map((m) => (m.id === regenerate.userMessageId ? { ...m, text: regenerate.editedUserText! } : m))
            : prev.slice(0, idx)
          return [...updatedPrev, placed]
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
        answerPending: true,
      }

      placeAssistantTurn(asstMsg)
      setStreaming(true)

      const ctrl = new AbortController()
      abortRef.current = ctrl

      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        setMessages((prev) => prev.map((m) => (m.id === asstId ? withVersionSync(fn(m)) : m)))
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
          } else if (eventName === 'activity' || eventName === 'progress') {
            const raw = payload as Partial<ActivityStep> & { query?: string; step?: string }
            const step: ActivityStep = {
              id: typeof raw.id === 'string' && raw.id ? raw.id : `step-${Date.now()}`,
              kind: raw.kind ?? (raw.query ? 'search' : 'thinking'),
              label: raw.label ?? raw.step ?? 'Working…',
              detail: raw.detail ?? raw.query,
              query: raw.query,
              done: Boolean(raw.done),
            }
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
              answerPending: false,
            }))
          } else if (eventName === 'error') {
            patchAssistant((m) => ({
              ...m,
              streaming: false,
              answerPending: false,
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
  const handleShare = useCallback((id: string, text: string) => {
    const markShared = () => {
      setSharedId(id)
      window.setTimeout(() => setSharedId((cur) => (cur === id ? null : cur)), 1800)
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && window.innerWidth < 768) {
      void navigator.share({ title: 'Transovo AI Answer', text }).then(markShared).catch(() => handleCopy(id, text))
      return
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(markShared).catch(() => handleCopy(id, text))
    } else {
      handleCopy(id, text)
    }
  }, [handleCopy])

  const handleFeedback = useCallback((id: string, value: 'up' | 'down') => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, feedback: m.feedback === value ? undefined : value } : m)),
    )
  }, [])

  const switchAssistantVersion = useCallback((assistantId: string, delta: -1 | 1) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== assistantId || !m.versions || m.versions.length < 2) return m
        const cur = m.activeVersion ?? m.versions.length - 1
        const nextIdx = Math.max(0, Math.min(m.versions.length - 1, cur + delta))
        if (nextIdx === cur) return m
        const chosen = m.versions[nextIdx]
        return {
          ...chosen,
          id: m.id,
          versions: m.versions,
          activeVersion: nextIdx,
        }
      }),
    )
  }, [])

  const handleSaveEditedPrompt = useCallback(
    (userMsgId: string) => {
      const trimmed = editDraft.trim()
      if (!trimmed || streaming) return
      const list = messagesRef.current
      const uIdx = list.findIndex((m) => m.id === userMsgId && m.role === 'user')
      if (uIdx < 0) return
      const nextAsst = list[uIdx + 1]?.role === 'assistant' ? list[uIdx + 1] : null
      setEditingMsgId(null)
      setEditDraft('')
      void sendMessage(undefined, {
        replaceAssistantId: nextAsst ? nextAsst.id : `a-${Date.now() + 1}`,
        userMessageId: userMsgId,
        editedUserText: trimmed,
      })
    },
    [editDraft, streaming, sendMessage],
  )

  // UX-002: Listen for sidebar Builder Pro card event
  useEffect(() => {
    const onPro = (e: Event) => {
      const mode = (e as CustomEvent<{ mode?: ProMode }>).detail?.mode
      if (mode === 'builder' || mode === 'agent') setProModal(mode)
    }
    window.addEventListener(FREE_CHAT_PRO_MODAL_EVENT, onPro)
    return () => window.removeEventListener(FREE_CHAT_PRO_MODAL_EVENT, onPro)
  }, [])

  // UX-009: Passive scroll listener for Scroll-to-bottom FAB (>160px above bottom, zero polling)
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement
      const distFromBottom = doc.scrollHeight - (window.scrollY + window.innerHeight)
      setShowScrollDown(distFromBottom > 160)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [messages.length])

  // UX-011: Global keyboard shortcuts (/, Cmd/Ctrl+K, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable),
      )

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (listFreeChatThreads().length > 0) {
          requestOpenFreeChatSearch()
        } else {
          void handleNewChat()
          textareaRef.current?.focus()
        }
        return
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !inEditable) {
        e.preventDefault()
        if (isMobileViewport) setMobileComposerExpanded(true)
        textareaRef.current?.focus()
        return
      }

      if (e.key === 'Escape') {
        if (proModal) {
          setProModal(null)
          return
        }
        if (focusMenuOpen) {
          setFocusMenuOpen(false)
          return
        }
        if (editingMsgId) {
          setEditingMsgId(null)
          return
        }
        // Let open dialogs/popovers handle their own Escape first
        if (document.querySelector('[role="dialog"]')) return
        if (isMobileViewport && mobileComposerExpandedRef.current) {
          collapseMobileComposer(true)
          return
        }
        if (streaming) {
          handleStop()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [proModal, focusMenuOpen, editingMsgId, isMobileViewport, streaming, handleNewChat, handleStop, collapseMobileComposer])

  // Focus menu outside-click & Escape dismissal are handled natively by shadcn Popover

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
    tryRecoverPendingAssistant(restored, found.serverChatId)
  }, [hydrateThreadImages, setServerChatId, tryRecoverPendingAssistant])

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


  const renderComposer = (compact: boolean) => {
    const inThread = hasMessages
    return (
      <div
        ref={composerCardRef}
        data-testid="chat-composer"
        data-mobile-collapsed={mobileComposerCollapsed ? 'true' : 'false'}
        data-in-thread={inThread ? 'true' : 'false'}
        onFocusCapture={handleComposerFocus}
        onPointerDownCapture={() => {
          pointerGestureRef.current = true
        }}
        onClickCapture={(e) => {
          pointerGestureRef.current = false
          if (!mobileComposerCollapsed || !isMobileViewport) return
          const target = e.target as HTMLElement
          if (target.closest('[data-compact-send]')) return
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
          'w-full max-w-full border bg-white/95 backdrop-blur-md shadow-[0_14px_40px_-18px_rgba(11,31,51,0.18)] transition-[border-radius,box-shadow,border-color] duration-200 focus-within:border-[#1652f0]/55 focus-within:shadow-[0_16px_44px_-16px_rgba(22,82,240,0.24)]',
          mobileComposerCollapsed ? 'rounded-2xl max-md:rounded-[28px]' : 'rounded-2xl',
          dragOver ? 'border-[#1652f0] ring-2 ring-[#1652f0]/20' : 'border-[#d5dfea]',
        )}
      >
        {/* Mode switcher bar: shown on Welcome screen only; hidden in active threads to keep desktop composer <=92px (UX-003) */}
        {!inThread && (
          <div
            className={cn(
              'hidden md:flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2',
            )}
          >
            <div className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-xl bg-[#f2f5fa] p-1 sm:gap-1" role="tablist" aria-label="Transovo modes">
              <Button variant="ghost" size="sm"
                type="button"
                role="tab"
                aria-selected="true"
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#0b1f33] shadow-xs sm:gap-1.5 sm:px-3 h-auto"
              >
                <Sparkles className="size-3.5 text-[#1652f0]" aria-hidden />
                <span>Chat</span>
                <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#0f3fc4]">Free</span>
              </Button>
              {SHOW_PHASE2_NAV_SURFACES && (
                <Button variant="ghost" size="sm"
                  type="button"
                  role="tab"
                  aria-selected="false"
                  onClick={() => setProModal('agent')}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground sm:gap-1.5 sm:px-3 h-auto"
                >
                  <Bot className="size-3.5" aria-hidden />
                  <span>Agent</span>
                </Button>
              )}
              <Button variant="ghost" size="sm"
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => setProModal('builder')}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground sm:gap-1.5 sm:px-3 h-auto"
              >
                <Hammer className="size-3.5" aria-hidden />
                <span>Builder</span>
              </Button>
            </div>

            {imageMode ? (
              <Link
                href={hrefs.images}
                data-testid="chat-open-images-studio-top"
                className="inline-flex items-center gap-1 rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-1 text-[11px] font-medium text-[#0f3fc4] transition-colors hover:bg-[#dce8ff]"
              >
                <span>Open Images Studio ↗</span>
              </Link>
            ) : (
              <Button variant="ghost"
                type="button"
                role="switch"
                aria-checked={webSearch}
                data-testid="live-web-search-toggle"
                onClick={() => setWebSearch((v) => !v)}
                title={webSearch ? 'Click to turn off live web search for direct answers' : 'Click to turn on live web search'}
                className={cn('h-auto', 
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
                  webSearch
                    ? 'bg-[#eaf7f1] text-[#0e6b4a] hover:bg-[#dbf2e7]'
                    : 'bg-[#f1f5f9] text-[#64748b] hover:bg-[#e2e8f0]',
                )}
              >
                <span className={cn('size-1.5 rounded-full', webSearch ? 'bg-[#0e8a5f]' : 'bg-[#94a3b8]')} />
                {webSearch ? 'Live web search' : 'Direct answer (web search off)'}
              </Button>
            )}
          </div>
        )}

        {/* Pending attachments */}
        {(attachments.length > 0 || uploadError) && (
          <div className="flex flex-wrap items-center gap-2 px-3.5 pt-2.5" data-testid="chat-attachment-chips">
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
                <Button variant="ghost"
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="inline-flex size-5 items-center justify-center rounded-md text-[#64748b] hover:bg-white hover:text-[#0b1f33] max-md:size-11"
                >
                  <X className="size-3" aria-hidden />
                </Button>
              </div>
            ))}
            {uploadError && <span className="text-xs font-medium text-destructive">{uploadError}</span>}
          </div>
        )}

        {/* Row 1: Textarea + mobile top-right Collapse chevron (keeps expanded mobile composer <=180px) */}
        <div
          className={cn(
            'flex items-start gap-1.5',
            mobileComposerCollapsed
              ? 'max-md:items-center max-md:py-2 max-md:pr-2 max-md:pl-2 md:px-3.5 md:pt-2.5 md:pb-1'
              : inThread
                ? 'px-3.5 pt-2.5 pb-1'
                : 'px-3.5 pt-3 pb-1.5',
          )}
        >
          {mobileComposerCollapsed && (
            <Button variant="ghost"
              type="button"
              aria-label="Expand composer options"
              data-testid="composer-expand-btn"
              onClick={() => expandMobileComposer(true)}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#f2f5fa] text-[#334155] transition-colors hover:bg-[#eaf1ff] hover:text-[#0f3fc4] md:hidden"
            >
              <Plus className="size-5" aria-hidden />
            </Button>
          )}
          <Textarea
            ref={textareaRef}
            rows={mobileComposerCollapsed && isMobileViewport ? 1 : inThread ? 1 : 2}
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
                  : inThread
                    ? 'Ask a follow-up…'
                    : 'Ask anything — compare products, research live facts, draft, or plan…'
            }
            aria-label="Ask Transovo AI"
            className={cn('border-0 bg-transparent shadow-none focus-visible:ring-0', 
              'min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-[#0b1f33] placeholder:text-[#56677e] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
              mobileComposerCollapsed && 'max-md:h-11 max-md:overflow-hidden max-md:py-2 max-md:leading-6',
            )}
          />
          {!mobileComposerCollapsed && (
            <Button variant="ghost"
              type="button"
              aria-label="Collapse composer"
              data-testid="composer-collapse-btn"
              onClick={() => collapseMobileComposer(true)}
              className="mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#f2f5fa] hover:text-[#0b1f33] md:hidden"
            >
              <ChevronUp className="size-4" aria-hidden />
            </Button>
          )}
          {mobileComposerCollapsed && (
            <div className="flex shrink-0 items-center md:hidden" data-compact-send>
              {streaming ? (
                <Button variant="ghost"
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop generating"
                  className="inline-flex size-11 items-center justify-center rounded-full bg-[#0b1f33] text-white transition-colors hover:bg-[#1e3a8a]"
                >
                  <Square className="size-3 fill-current" aria-hidden />
                </Button>
              ) : (
                <Button variant="ghost"
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={!input.trim() && attachments.length === 0}
                  aria-label="Send message"
                  className="inline-flex size-11 items-center justify-center rounded-full bg-[#1652f0] text-white shadow-xs transition-all duration-200 hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#d5dfea] disabled:text-white"
                >
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Row 2: Single-row compact toolbar — horizontal pill scroller on left + Send button pinned bottom-right! (UX-003) */}
        <div
          className={cn(
            'flex items-center justify-between gap-2 px-3 pb-2.5 pt-1 max-md:items-end',
            mobileComposerCollapsed && 'max-md:hidden',
          )}
        >
          <div className="fc-no-scrollbar flex min-w-0 flex-1 flex-wrap items-center gap-1.5 overflow-x-visible text-xs text-muted-foreground md:flex-nowrap md:overflow-x-auto">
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
            <Button variant="ghost" size="sm"
              type="button"
              data-testid="chat-attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming}
              aria-label="Attach files or images"
              title="Attach images, video, audio, PDFs, or text/CSV/code files"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-[#f8fafc] px-2.5 text-xs font-medium text-[#334155] transition-all hover:border-[#1652f0]/35 hover:text-[#0f3fc4] disabled:opacity-50 max-md:h-11 max-md:min-w-11 max-md:justify-center"
            >
              <Paperclip className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">Attach</span>
            </Button>
            {!imageMode && (
              <>
                {/* Quiet Focus selector (portaled Popover so it never clips behind textarea) */}
                <div className="relative shrink-0" ref={focusMenuRef}>
                  <Popover open={focusMenuOpen} onOpenChange={setFocusMenuOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          data-testid="focus-selector-btn"
                          aria-haspopup="listbox"
                          aria-expanded={focusMenuOpen}
                          className={cn(
                            'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all max-md:h-11',
                            focus !== 'web'
                              ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4]'
                              : 'border-border bg-[#f8fafc] text-[#334155] hover:border-[#1652f0]/35 hover:text-[#0f3fc4]',
                          )}
                        />
                      }
                    >
                      {(() => {
                        const ActiveIcon = FOCUS_OPTIONS.find((o) => o.id === focus)?.icon ?? Globe
                        return <ActiveIcon className="size-3.5 shrink-0" aria-hidden />
                      })()}
                      <span>{FOCUS_OPTIONS.find((o) => o.id === focus)?.shortLabel ?? 'Web'}</span>
                      <ChevronDown className={cn('size-3 transition-transform', focusMenuOpen && 'rotate-180')} aria-hidden />
                    </PopoverTrigger>
                    <PopoverContent
                      side="top"
                      align="start"
                      sideOffset={8}
                      role="listbox"
                      aria-label="Search focus"
                      data-testid="focus-selector-menu"
                      className="z-50 w-52 gap-0.5 rounded-xl border border-[#dce5f0] bg-white p-1 shadow-[0_12px_32px_-12px_rgba(11,31,51,0.22)] ring-0"
                    >
                      {FOCUS_OPTIONS.map((opt) => {
                        const Icon = opt.icon
                        const active = focus === opt.id
                        return (
                          <Button
                            variant="ghost"
                            size="sm"
                            key={opt.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setFocus(opt.id)
                              setFocusMenuOpen(false)
                            }}
                            className={cn(
                              'flex w-full justify-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium whitespace-normal transition-colors max-md:min-h-11',
                              active
                                ? 'bg-[#eaf1ff] text-[#0f3fc4] hover:bg-[#eaf1ff] hover:text-[#0f3fc4]'
                                : 'text-[#334155] hover:bg-[#f4f7fb] hover:text-[#0b1f33]',
                            )}
                          >
                            <Icon className="size-3.5 shrink-0" aria-hidden />
                            <span className="flex-1">{opt.label}</span>
                            {active && <Check className="size-3.5 shrink-0 text-[#1652f0]" aria-hidden />}
                          </Button>
                        )
                      })}
                    </PopoverContent>
                  </Popover>
                </div>

                {focus === 'site' && (
                  <Input
                    type="text"
                    value={siteDomain}
                    onChange={(e) => setSiteDomain(e.target.value)}
                    placeholder="e.g. reuters.com"
                    aria-label="Specific website domain"
                    data-testid="focus-site-input"
                    className="h-8 w-32 shrink-0 rounded-lg border border-[#1652f0]/35 bg-white px-2.5 text-xs text-[#0b1f33] placeholder:text-[#94a3b8] focus:border-[#1652f0] focus:outline-none max-md:h-11"
                  />
                )}

                {/* Quiet research depth pill (Standard / Deep) */}
                <div
                  role="group"
                  aria-label="Research depth"
                  data-testid="depth-selector"
                  className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border bg-[#f8fafc] p-0.5 max-md:h-11"
                >
                  <Gauge className="ml-1.5 mr-1 hidden size-3 text-[#64748b] sm:inline-block" aria-hidden />
                  {DEPTH_OPTIONS.map((opt) => (
                    <Button variant="ghost"
                      key={opt.id}
                      type="button"
                      aria-pressed={depth === opt.id}
                      onClick={() => setDepth(opt.id)}
                      className={cn(
                        'rounded-md px-2 py-1 text-[11px] font-medium transition-all max-md:min-h-11 max-md:min-w-11',
                        depth === opt.id
                          ? 'bg-white text-[#0f3fc4] shadow-2xs'
                          : 'text-[#52657a] hover:text-[#0b1f33]',
                      )}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </>
            )}

            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => setImageMode((v) => !v)}
              aria-pressed={imageMode}
              className={cn(
                'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-all max-md:h-11',
                imageMode
                  ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4] shadow-xs'
                  : 'border-border bg-[#f8fafc] text-[#334155] hover:border-[#1652f0]/35 hover:text-[#0f3fc4]',
              )}
            >
              <ImageIcon className="size-3.5" aria-hidden />
              <span>Create image</span>
            </Button>

            {imageMode && (
              <>
                <Button variant="outline" size="sm"
                  type="button"
                  data-testid="chat-image-transparent-toggle"
                  onClick={() => setImageTransparent((v) => !v)}
                  aria-pressed={imageTransparent}
                  className={cn(
                    'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-all max-md:h-11',
                    imageTransparent
                      ? 'border-[#1652f0]/40 bg-[#eaf1ff] text-[#0f3fc4]'
                      : 'border-border bg-white text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>{imageTransparent ? 'Transparent on' : 'Transparent PNG'}</span>
                </Button>
                <label className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-[#334155] max-md:h-11">
                  <span className="text-[#64748b]">Ratio</span>
                  <Select
                    value={imageAspectRatio}
                    onValueChange={(val) => {
                      if (val) setImageAspectRatio(val as '1:1' | '16:9' | '9:16' | '3:4' | '4:3')
                    }}
                  >
                    <SelectTrigger
                      aria-label="Image aspect ratio"
                      data-testid="chat-image-ratio-select"
                      size="sm"
                      className="h-7 border-0 bg-transparent px-1.5 text-xs font-semibold text-[#0b1f33] shadow-none focus-visible:ring-0 max-md:min-h-11 max-md:min-w-11"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1:1">1:1</SelectItem>
                      <SelectItem value="16:9">16:9</SelectItem>
                      <SelectItem value="9:16">9:16</SelectItem>
                      <SelectItem value="3:4">3:4</SelectItem>
                      <SelectItem value="4:3">4:3</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
                {/* Images 11/10: reachable on mobile and inside threads, where the desktop welcome mode bar is hidden */}
                <Link
                  href={hrefs.images}
                  data-testid="chat-open-images-studio-toolbar"
                  className={cn(
                    'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#1652f0]/20 bg-[#eaf1ff] px-2 text-[11px] font-medium text-[#0f3fc4] transition-colors hover:bg-[#dce8ff] max-md:h-11',
                    !inThread && 'md:hidden',
                  )}
                >
                  <span>Images Studio ↗</span>
                </Link>
              </>
            )}

            {/* Compact Live web search toggle inside toolbar (always on mobile, and on desktop when inThread) */}
            {!imageMode && (
              <Button variant="ghost" size="sm"
                type="button"
                role="switch"
                aria-checked={webSearch}
                data-testid={inThread ? 'live-web-search-toggle' : 'mobile-web-search-toggle'}
                onClick={() => setWebSearch((v) => !v)}
                title={webSearch ? 'Live web search is on — click for direct answers' : 'Direct answer (web search off) — click to turn on live web search'}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors max-md:h-11',
                  !inThread && 'md:hidden',
                  webSearch
                    ? 'border-[#0e8a5f]/25 bg-[#eaf7f1] text-[#0e6b4a] hover:bg-[#dbf2e7]'
                    : 'border-border bg-[#f1f5f9] text-[#64748b] hover:bg-[#e2e8f0]',
                )}
              >
                <span className={cn('size-1.5 rounded-full', webSearch ? 'bg-[#0e8a5f]' : 'bg-[#94a3b8]')} />
                <span>{webSearch ? 'Live search' : 'Direct'}</span>
              </Button>
            )}

            {imageMode
              ? null
              : !inThread &&
                !compact &&
                !webSearch && (
                  <span className="hidden text-[11px] text-[#64748b] lg:inline">Direct answer (web search off)</span>
                )}
          </div>

          {/* Send / Stop button pinned bottom-right (44x44 thumb target on mobile, 36x36 on desktop) */}
          <div className="flex shrink-0 items-center gap-2">
            {streaming ? (
              <Button variant="ghost" size="sm"
                type="button"
                onClick={handleStop}
                aria-label="Stop generating"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0b1f33] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1e3a8a] max-md:h-11 md:h-9"
              >
                <Square className="size-3 fill-current" aria-hidden />
                Stop
              </Button>
            ) : (
              <Button variant="ghost" size="icon"
                type="button"
                onClick={() => void sendMessage()}
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                data-testid="composer-send-btn"
                title="Send message (Enter to send · Shift+Enter for new line)"
                className="inline-flex size-11 items-center justify-center rounded-xl bg-[#1652f0] text-white shadow-xs transition-all duration-200 hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#d5dfea] disabled:text-white md:size-9"
              >
                <ArrowUp className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const desktopSidebarExpanded = !sidebarIsMobile && sidebarOpen

  return (
    <div data-marketing className="relative flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground">
      <style>{`@media (min-width: 768px) { html:has([data-marketing]) { font-size: 100%; } }`}</style>

      {/* Top Header (UX-001): zero duplicate sidebar chrome on desktop; clean 3-item mobile header */}
      <header className="sticky top-0 z-40 border-b border-border/55 bg-background/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger className="sm:-ml-1 max-md:size-11" aria-label="Toggle navigation sidebar" />
            {/* Show wordmark on mobile OR when desktop sidebar is collapsed */}
            <div className={cn('flex items-center gap-2', desktopSidebarExpanded && 'md:hidden')}>
              <MarketingLogo className="max-sm:[&_[role=img]]:text-[1.05rem] max-md:min-h-11 max-md:items-center" />
            </div>
            <span className="hidden rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4] md:inline-flex">
              Free Chat
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {hasMessages && (
              <Button variant="outline" size="sm"
                type="button"
                onClick={() => void handleNewChat()}
                aria-label="New chat"
                data-testid="header-new-chat-btn"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-foreground whitespace-nowrap transition-colors hover:bg-muted max-md:h-11 sm:px-3"
              >
                <Plus className="size-3.5" aria-hidden />
                <span>New</span>
                <span className="hidden sm:inline">chat</span>
              </Button>
            )}
            <Link
              href={hrefs.app}
              className="hidden h-9 items-center rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
            >
              Log in
            </Link>
            {/* On mobile active threads, keep header to 3 clean items ([Sidebar] Transovo AI [+ New]); show Get started on welcome + desktop */}
            <Link
              href={hrefs.app}
              className={cn(
                'group inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-medium whitespace-nowrap text-primary-foreground shadow-xs transition-all hover:bg-[#0f3fc4] max-md:h-11 sm:gap-1.5 sm:px-4 sm:text-sm',
                hasMessages && 'max-md:hidden',
              )}
            >
              Get started
              <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content (AppMain provides the single <main id="main"> landmark) */}
      <div className="relative flex flex-1 flex-col">
        {!hasMessages && <FreeChatRibbon />}

        {!hasMessages ? (
          /* Empty State Hero (UX-002: calm Harbor zen canvas, 100% above the fold on 1280x800, 390x844, 375x812) */
          <div className="relative mx-auto flex w-full max-w-[820px] flex-1 flex-col items-center justify-center px-4 pt-8 pb-12 sm:px-6 sm:pt-12 sm:pb-16">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#dce6f7] bg-white/90 py-1 pr-3 pl-1.5 text-xs font-medium whitespace-nowrap text-[#334155] shadow-2xs backdrop-blur">
              <span className="rounded-full bg-[#1652f0] px-2 py-0.5 text-[10.5px] font-semibold text-white">Free</span>
              <span>Live search-backed answers</span>
            </div>

            <h1 className="mt-5 max-w-2xl text-center text-balance text-3xl font-light leading-[1.1] tracking-[-0.035em] text-[#0b1f33] sm:text-5xl">
              Ask anything. Verified answers in seconds.
            </h1>

            <p className="mt-3 max-w-xl text-center text-pretty text-sm leading-relaxed text-[#52657a] sm:text-[15px]">
              Live web research with highlighted source proof · Free, no sign-up required
            </p>

            {/* Centered Flagship Composer */}
            <div className="mt-7 w-full max-w-[780px]">{renderComposer(false)}</div>

            {/* Compact Single-Row Starter Prompt Chips (2x2 on desktop, fits 100% above fold) */}
            <div className="mt-4 grid w-full max-w-[780px] grid-cols-1 gap-2 sm:grid-cols-2" data-testid="starter-prompt-chips">
              {STARTER_PROMPTS.map((item) => (
                <Button variant="outline"
                  key={item.label}
                  type="button"
                  onClick={() => void sendMessage(item.prompt)}
                  aria-label={item.prompt}
                  className="group flex min-h-11 items-center justify-between gap-2.5 rounded-xl border border-[#dce5f0] bg-white/90 px-3.5 py-2.5 text-left shadow-2xs backdrop-blur transition-all duration-150 hover:border-[#1652f0]/40 hover:bg-[#f7faff] hover:shadow-xs whitespace-normal"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-md bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#0f3fc4]">
                      {item.tag}
                    </span>
                    <span className="truncate text-[13px] font-medium text-[#0b1f33] group-hover:text-[#0f3fc4]">
                      {item.label}
                    </span>
                  </div>
                  <ArrowRight className="size-3.5 shrink-0 text-[#94a3b8] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1652f0]" aria-hidden />
                </Button>
              ))}
            </div>
          </div>
        ) : (
          /* Active Conversation Layout */
          <>
            <div
              style={{
                paddingBottom:
                  'calc(var(--fc-composer-h, 110px) + 36px + env(safe-area-inset-bottom, 0px) + var(--fc-vv-bottom, 0px))',
              }}
              className={cn(
                'mx-auto w-full flex-1 px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8',
                activeResearchMsg ? 'max-w-[1240px] lg:flex lg:items-stretch lg:gap-7' : 'max-w-[920px]',
              )}
            >
              <div className="min-w-0 flex-1 space-y-7">
                {messages.map((msg) => {
                  const isActiveRailMsg = Boolean(activeResearchMsg && activeResearchMsg.id === msg.id && !railCollapsed)
                  const versionCount = msg.versions?.length ?? 0
                  const activeVersionIdx = msg.activeVersion ?? (versionCount > 0 ? versionCount - 1 : 0)

                  return (
                    <div key={msg.id} className="min-w-0 max-w-full">
                      {msg.role === 'user' ? (
                        <div className="group/user flex flex-col items-end gap-1">
                          {editingMsgId === msg.id ? (
                            <div className="w-full max-w-[85%] rounded-2xl border border-[#1652f0]/40 bg-white p-3 shadow-sm">
                              <Textarea
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                rows={2}
                                aria-label="Edit your prompt"
                                data-testid="edit-prompt-textarea"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault()
                                    handleSaveEditedPrompt(msg.id)
                                  }
                                  if (e.key === 'Escape') setEditingMsgId(null)
                                }}
                                className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#0b1f33] focus:outline-none"
                              />
                              <div className="mt-2 flex items-center justify-end gap-2">
                                <Button variant="ghost" size="sm"
                                  type="button"
                                  onClick={() => setEditingMsgId(null)}
                                  className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-muted h-auto"
                                >
                                  Cancel
                                </Button>
                                <Button variant="ghost" size="sm"
                                  type="button"
                                  disabled={!editDraft.trim() || streaming}
                                  onClick={() => handleSaveEditedPrompt(msg.id)}
                                  data-testid="edit-prompt-save-btn"
                                  className="rounded-lg bg-[#1652f0] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0f3fc4] disabled:opacity-50 h-auto"
                                >
                                  Save &amp; resend
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="max-w-[88%] space-y-2 break-words rounded-2xl border border-[#dce6fb] bg-[#f2f6ff] px-4 py-2.5 text-[15px] leading-relaxed text-[#0b1f33]">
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
                              {!streaming && (
                                <Button variant="ghost"
                                  type="button"
                                  data-testid="edit-prompt-btn"
                                  onClick={() => {
                                    setEditingMsgId(msg.id)
                                    setEditDraft(msg.text)
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#64748b] opacity-0 transition-opacity hover:bg-muted hover:text-[#0b1f33] group-hover/user:opacity-100 focus-visible:opacity-100 h-auto"
                                >
                                  <Pencil className="size-3" aria-hidden />
                                  Edit
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="min-w-0 max-w-full space-y-1">
                          <ActivityRail
                            activities={msg.activities ?? []}
                            streaming={msg.streaming}
                            answerPending={msg.answerPending && !msg.text?.trim()}
                            elapsedMs={msg.elapsedMs}
                            sourceCount={msg.sources?.length ?? 0}
                            trailing={
                              isActiveRailMsg && msg.sources && msg.sources.length > 0 ? (
                                <StackedSourceBadge
                                  sources={msg.sources}
                                  onClick={() => {
                                    setSelectedResearchMsgId(msg.id)
                                    setRailCollapsed(false)
                                  }}
                                />
                              ) : undefined
                            }
                          />

                          {/* UX-004: Hide duplicate inline SourceEvidenceStrip on desktop when Research rail is open for this message */}
                          {msg.sources && msg.sources.length > 0 && !isActiveRailMsg && (
                            <div className="hidden lg:block">
                              <SourceEvidenceStrip sources={msg.sources} />
                            </div>
                          )}

                          {/* UX-004: Mobile 1-row Answer-First pill bar (Answer | Sources | Videos | Images) */}
                          {((msg.sources && msg.sources.length > 0) ||
                            (msg.images && msg.images.length > 0) ||
                            (msg.videos && msg.videos.length > 0)) && (
                            <MobileResearchBar
                              messageId={msg.id}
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
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-white px-3 text-xs font-medium text-[#0b1f33] hover:bg-muted max-md:min-h-11"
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
                              <Button variant="outline" size="sm"
                                type="button"
                                data-testid="chat-regenerate-btn"
                                disabled={streaming}
                                onClick={() => regenerateAssistantResponse(msg.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#df1b41]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#0b1f33] hover:bg-[#fef2f2] disabled:opacity-50 max-md:min-h-11"
                              >
                                <RefreshCw className="size-3.5" aria-hidden />
                                Retry
                              </Button>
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
                            /* UX-006: Harbor breathing shimmer skeleton before first token */
                            <div
                              role="status"
                              aria-live="polite"
                              data-testid="pre-token-shimmer"
                              className="max-w-[60ch] space-y-2.5 py-2"
                            >
                              <span className="sr-only">Working on your answer</span>
                              <div className="fc-shimmer-line h-3.5 w-[92%] rounded-full" />
                              <div className="fc-shimmer-line h-3.5 w-[78%] rounded-full" />
                              <div className="fc-shimmer-line h-3.5 w-[56%] rounded-full" />
                            </div>
                          ) : null}

                          {/* Mobile (< lg): prominent full-width Sources card directly under the researched answer */}
                          {!msg.streaming && !msg.error && msg.sources && msg.sources.length > 0 && (
                            <MobileSourcesCard messageId={msg.id} sources={msg.sources} />
                          )}

                          {!msg.streaming && msg.followUps && msg.followUps.length > 0 && !msg.error && (
                            <div className="mt-4 border-t border-[#e8eff7] pt-3" data-testid="follow-up-questions">
                              <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748b]">
                                Related follow-ups
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {msg.followUps.map((q) => (
                                  <Button variant="outline"
                                    key={q}
                                    type="button"
                                    disabled={streaming}
                                    onClick={() => void sendMessage(q)}
                                    className="group flex items-center justify-between gap-3 rounded-xl border border-[#e2ebf5] bg-[#f8fafd] px-3.5 py-2.5 text-left text-[13.5px] font-medium text-[#0b1f33] transition-all hover:border-[#1652f0]/35 hover:bg-white hover:text-[#0f3fc4] hover:shadow-2xs disabled:opacity-50 max-md:min-h-11 whitespace-normal"
                                  >
                                    <span className="min-w-0 flex-1">{q}</span>
                                    <ArrowUpRight className="size-3.5 shrink-0 text-[#64748b] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1652f0]" aria-hidden />
                                  </Button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* UX-009: Upgraded Message Action Bar ([Copy] [Regenerate] [1/N] [Share] [Helpful] [Not helpful]) */}
                          {!msg.streaming && msg.text && !msg.error && (
                            <div className="mt-2 flex flex-wrap items-center gap-1 pt-1" data-testid="message-action-bar">
                              <Button variant="ghost" size="sm"
                                type="button"
                                onClick={() => handleCopy(msg.id, msg.text)}
                                title="Copy answer"
                                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-md:min-h-11 max-md:min-w-11 max-md:justify-center"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="size-3.5 text-[#0e8a5f]" aria-hidden />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="size-3.5" aria-hidden />
                                    <span>Copy</span>
                                  </>
                                )}
                              </Button>
                              <Button variant="ghost" size="sm"
                                type="button"
                                data-testid="chat-regenerate-btn"
                                disabled={streaming}
                                onClick={() => regenerateAssistantResponse(msg.id)}
                                title="Regenerate answer"
                                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 max-md:min-h-11 max-md:min-w-11 max-md:justify-center"
                              >
                                <RefreshCw className="size-3.5" aria-hidden />
                                <span>Regenerate</span>
                              </Button>
                              {versionCount > 1 && (
                                <div
                                  className="inline-flex items-center gap-0.5 rounded-lg border border-[#dce5f0] bg-[#f8fafd] px-1 py-0.5 text-[11px] font-medium tabular-nums text-[#334155]"
                                  data-testid="version-switcher"
                                >
                                  <Button variant="ghost"
                                    type="button"
                                    disabled={activeVersionIdx <= 0}
                                    onClick={() => switchAssistantVersion(msg.id, -1)}
                                    aria-label="Previous version"
                                    className="inline-flex size-5 items-center justify-center rounded hover:bg-white disabled:opacity-35 max-md:size-11"
                                  >
                                    <ChevronLeft className="size-3" />
                                  </Button>
                                  <span className="px-1">
                                    {activeVersionIdx + 1} / {versionCount}
                                  </span>
                                  <Button variant="ghost"
                                    type="button"
                                    disabled={activeVersionIdx >= versionCount - 1}
                                    onClick={() => switchAssistantVersion(msg.id, 1)}
                                    aria-label="Next version"
                                    className="inline-flex size-5 items-center justify-center rounded hover:bg-white disabled:opacity-35 max-md:size-11"
                                  >
                                    <ChevronRight className="size-3" />
                                  </Button>
                                </div>
                              )}
                              <Button variant="ghost" size="sm"
                                type="button"
                                onClick={() => handleShare(msg.id, msg.text)}
                                title="Share or copy Markdown"
                                data-testid="chat-share-btn"
                                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-md:min-h-11 max-md:min-w-11 max-md:justify-center"
                              >
                                {sharedId === msg.id ? (
                                  <>
                                    <Check className="size-3.5 text-[#0e8a5f]" aria-hidden />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Share2 className="size-3.5" aria-hidden />
                                    <span className="hidden sm:inline">Share</span>
                                  </>
                                )}
                              </Button>
                              <div className="ml-1 flex items-center gap-0.5 border-l border-[#e6ecf5] pl-1.5">
                                <Button variant="ghost" size="icon-xs"
                                  type="button"
                                  onClick={() => handleFeedback(msg.id, 'up')}
                                  aria-pressed={msg.feedback === 'up'}
                                  aria-label="Helpful"
                                  title="Helpful"
                                  data-testid="chat-feedback-up"
                                  className={cn(
                                    'inline-flex size-7 items-center justify-center rounded-lg transition-colors max-md:size-11',
                                    msg.feedback === 'up'
                                      ? 'bg-[#eaf7f1] text-[#0e8a5f]'
                                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                  )}
                                >
                                  <ThumbsUp className="size-3.5" aria-hidden />
                                </Button>
                                <Button variant="ghost" size="icon-xs"
                                  type="button"
                                  onClick={() => handleFeedback(msg.id, 'down')}
                                  aria-pressed={msg.feedback === 'down'}
                                  aria-label="Not helpful"
                                  title="Not helpful"
                                  data-testid="chat-feedback-down"
                                  className={cn(
                                    'inline-flex size-7 items-center justify-center rounded-lg transition-colors max-md:size-11',
                                    msg.feedback === 'down'
                                      ? 'bg-[#fef2f2] text-[#df1b41]'
                                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                  )}
                                >
                                  <ThumbsDown className="size-3.5" aria-hidden />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}

                <div
                  ref={endRef}
                  className="h-px w-full"
                  style={{
                    scrollMarginBottom:
                      'calc(var(--fc-composer-h, 110px) + 28px + env(safe-area-inset-bottom, 0px) + var(--fc-vv-bottom, 0px))',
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

            {/* Sticky Bottom Composer + Scroll-to-bottom FAB (UX-003, UX-009) */}
            <div
              ref={composerBarRef}
              className="pointer-events-none sticky bottom-0 z-30 mt-auto w-full bg-gradient-to-t from-background via-background/95 to-transparent pt-6 pb-[calc(0.65rem+env(safe-area-inset-bottom)+var(--fc-vv-bottom,0px))]"
            >
              <div
                className={cn(
                  'relative mx-auto w-full px-3 sm:px-6 lg:px-8',
                  activeResearchMsg ? 'max-w-[1240px] lg:flex lg:items-end lg:gap-7' : 'max-w-[920px]',
                )}
              >
                <div className="pointer-events-auto relative min-w-0 flex-1">
                  {showScrollDown && (
                    <Button variant="outline" size="icon"
                      type="button"
                      data-testid="scroll-to-bottom-fab"
                      aria-label="Scroll to bottom"
                      onClick={() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })}
                      className="absolute -top-5 right-3 z-40 inline-flex size-9 items-center justify-center rounded-full max-md:size-11 border border-[#d6e0f0] bg-white/95 text-[#0b1f33] shadow-[0_6px_20px_-6px_rgba(11,31,51,0.28)] backdrop-blur transition-all hover:border-[#1652f0]/40 hover:bg-[#f4f8ff] hover:text-[#1652f0] whitespace-normal"
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </Button>
                  )}
                  {renderComposer(Boolean(activeResearchMsg && !railCollapsed))}
                </div>
                {activeResearchMsg && !railCollapsed && <div className="hidden w-[280px] shrink-0 lg:block" aria-hidden />}
              </div>
            </div>
          </>
        )}
      </div>

      {proModal && <ProModeModal mode={proModal} onClose={() => setProModal(null)} />}
    </div>
  )
}
