'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Globe,
  Hammer,
  Loader2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import { MarketingLogo } from '@/components/marketing/logo'
import { hrefs } from '@/components/marketing/links'
import { cn } from '@/lib/utils'

type ActivityStep = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  done: boolean
}

type SourceItem = {
  title: string
  url: string
  domain: string
}

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  activities?: ActivityStep[]
  sources?: SourceItem[]
  streaming?: boolean
  elapsedMs?: number
  error?: string
}

type ProMode = 'agent' | 'builder' | 'security' | null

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
    title: 'Draft a crisp launch post for an AI security product',
    prompt: 'Write a sharp, Stripe-style 1-page launch announcement for a new zero-trust AI agent security platform.',
  },
  {
    tag: 'Plan',
    title: 'Design a high-converting pricing page for an AI platform',
    prompt: 'Outline the structure, tier breakdown, and copy for a modern 3-tier SaaS pricing page for an AI Agent & Builder platform.',
  },
] as const

const PRO_MODES = {
  agent: {
    badge: 'Agent · Pro',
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
    badge: 'Builder · Pro',
    icon: Hammer,
    title: 'High-craft websites & web apps, live in minutes',
    subtitle: 'Describe what you want. Transovo Builder designs, builds, previews, and publishes production web apps.',
    bullets: [
      'Crafted UI design systems, responsive layouts, and real application shells',
      'Instant live previews you can click through and iterate on in plain English',
      'Seamless handoff to Transovo Agent for backends, APIs, and automations',
    ],
    cta: 'Open Transovo Builder',
    href: hrefs.app,
  },
  security: {
    badge: 'Security',
    icon: ShieldCheck,
    title: 'Built-in isolation and zero-trust guardrails',
    subtitle: 'Every autonomous agent runs inside strict sandboxing with scoped credentials and auditable actions.',
    bullets: [
      'Per-customer isolated Linux sandboxes with strict filesystem & egress rules',
      'Host-only credential vault — secrets never leak into prompts or logs',
      'Explicit approval gates for sensitive or externally visible actions',
    ],
    cta: 'Explore Transovo Security',
    href: hrefs.app,
  },
} as const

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
      ? `Searched ${searchSteps.length} ${searchSteps.length === 1 ? 'query' : 'queries'}${sourceCount > 0 ? ` · ${sourceCount} sources` : ''}${secs ? ` · ${secs}` : ''}`
      : `Answered directly${secs ? ` · ${secs}` : ''}`

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
          streaming
            ? 'border-[#1652f0]/25 bg-[#f2f6ff] text-[#0f3fc4]'
            : 'border-border bg-[#f8fafd] text-muted-foreground hover:border-foreground/20 hover:text-foreground',
        )}
      >
        {streaming ? (
          <Loader2 className="size-3.5 animate-spin text-[#1652f0]" aria-hidden />
        ) : searchSteps.length > 0 ? (
          <Search className="size-3.5 text-[#1652f0]" aria-hidden />
        ) : (
          <Sparkles className="size-3.5 text-[#1652f0]" aria-hidden />
        )}
        <span className="max-w-[280px] truncate sm:max-w-[440px]">{summaryLabel}</span>
        <ChevronDown className={cn('size-3.5 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-border bg-[#f8fafd] px-3.5 py-2.5 text-xs">
          <ul className="space-y-1.5">
            {activities.map((step) => (
              <li key={step.id} className="flex items-center gap-2 text-muted-foreground">
                {step.done ? (
                  <Check className="size-3.5 shrink-0 text-[#0e8a5f]" aria-hidden />
                ) : (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-[#1652f0]" aria-hidden />
                )}
                <span className={cn('truncate', !step.done && 'font-medium text-foreground')}>{step.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function SourcesStrip({ sources }: { sources: SourceItem[] }) {
  if (!sources.length) return null
  return (
    <div className="mb-3.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        <Globe className="size-3 text-[#1652f0]" aria-hidden />
        <span>Sources</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {sources.map((src, i) => (
          <a
            key={src.url}
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex min-w-[170px] max-w-[225px] shrink-0 flex-col justify-between rounded-xl border border-border bg-[#f8fafd] px-3 py-2 text-left transition-all duration-200 hover:border-[#1652f0]/40 hover:bg-white hover:shadow-xs"
          >
            <div className="line-clamp-2 text-xs font-medium leading-snug text-foreground group-hover:text-[#0f3fc4]">
              {src.title}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 truncate">
                <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-[#eaf1ff] text-[10px] font-semibold text-[#0f3fc4]">
                  {i + 1}
                </span>
                <span className="truncate">{src.domain}</span>
              </span>
              <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
            </div>
          </a>
        ))}
      </div>
    </div>
  )
}

function MarkdownAnswer({ text }: { text: string }) {
  return (
    <div className="prose prose-sm max-w-none text-[15px] leading-[1.68] text-[#0b1f33] prose-headings:font-medium prose-headings:tracking-[-0.02em] prose-headings:text-[#0b1f33] prose-p:my-2.5 prose-ul:my-2.5 prose-ol:my-2.5 prose-li:my-1 prose-strong:font-semibold prose-strong:text-[#0b1f33] prose-code:rounded prose-code:bg-[#f2f5fa] prose-code:px-1.5 prose-code:py-0.5 prose-code:text-[13px] prose-code:font-normal prose-code:text-[#0b1f33] prose-code:before:content-none prose-code:after:content-none prose-pre:rounded-xl prose-pre:border prose-pre:border-border prose-pre:bg-[#0b1f33] prose-pre:text-[#f8fafd] prose-table:my-3 prose-table:w-full prose-table:border-collapse prose-th:border prose-th:border-border prose-th:bg-[#f6f9fc] prose-th:px-3 prose-th:py-2 prose-th:text-left prose-th:text-xs prose-th:font-semibold prose-td:border prose-td:border-border prose-td:px-3 prose-td:py-2 prose-td:text-xs">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-baseline gap-0.5 rounded bg-[#eaf1ff]/80 px-1.5 py-0.5 text-[13px] font-medium text-[#0f3fc4] no-underline transition-colors hover:bg-[#1652f0] hover:text-white"
            >
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}

function ProModeModal({ mode, onClose }: { mode: Exclude<ProMode, null>; onClose: () => void }) {
  const info = PRO_MODES[mode]
  const Icon = info.icon
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f33]/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-white shadow-[0_24px_64px_-16px_rgba(11,31,51,0.28)]"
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

export function FreeChatShell() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [remaining, setRemaining] = useState<number>(5)
  const [limit, setLimit] = useState<number>(5)
  const [proModal, setProModal] = useState<ProMode>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [rateLimited, setRateLimited] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const hasMessages = messages.length > 0

  useEffect(() => {
    void fetch('/api/free-chat/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.remaining === 'number') {
          setRemaining(d.remaining)
          setLimit(d.limit ?? 5)
          setRateLimited(d.remaining <= 0)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (hasMessages) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages, hasMessages])

  const autoResize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [])

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    )
  }, [])

  const handleNewChat = useCallback(async () => {
    handleStop()
    setMessages([])
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    try {
      const r = await fetch('/api/free-chat/reset', { method: 'POST' })
      if (r.ok) {
        const d = await r.json()
        if (typeof d.remaining === 'number') setRemaining(d.remaining)
      }
    } catch {
      /* ignore */
    }
  }, [handleStop])

  const sendMessage = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? input).trim()
      if (!text || streaming) return
      if (rateLimited || remaining <= 0) {
        setRateLimited(true)
        return
      }

      setInput('')
      if (textareaRef.current) textareaRef.current.style.height = 'auto'

      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text }
      const asstId = `a-${Date.now() + 1}`
      const asstMsg: ChatMessage = {
        id: asstId,
        role: 'assistant',
        text: '',
        activities: [{ id: 'think', kind: 'thinking', label: 'Thinking…', done: false }],
        sources: [],
        streaming: true,
      }

      setMessages((prev) => [...prev, userMsg, asstMsg])
      setStreaming(true)

      const ctrl = new AbortController()
      abortRef.current = ctrl

      const patchAssistant = (fn: (m: ChatMessage) => ChatMessage) => {
        setMessages((prev) => prev.map((m) => (m.id === asstId ? fn(m) : m)))
      }

      try {
        const res = await fetch('/api/free-chat/message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
          signal: ctrl.signal,
        })

        if (res.status === 429) {
          const data = await res.json().catch(() => ({}))
          setRemaining(0)
          setRateLimited(true)
          patchAssistant((m) => ({
            ...m,
            streaming: false,
            activities: [],
            error: data.error || 'Daily free limit reached. Upgrade to unlock unlimited Chat, Agent, Builder, and Security.',
          }))
          setStreaming(false)
          return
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
            if (typeof payload.remaining === 'number') {
              setRemaining(payload.remaining)
              setLimit(payload.limit ?? 5)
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
            patchAssistant((m) => ({ ...m, sources: list.slice(0, 8) }))
          } else if (eventName === 'delta') {
            if (typeof payload.text === 'string') {
              patchAssistant((m) => ({ ...m, text: payload.text }))
            }
          } else if (eventName === 'done') {
            if (typeof payload.remaining === 'number') {
              setRemaining(payload.remaining)
              if (payload.remaining <= 0) setRateLimited(true)
            }
            patchAssistant((m) => ({
              ...m,
              text: typeof payload.text === 'string' && payload.text ? payload.text : m.text,
              sources: Array.isArray(payload.sources) && payload.sources.length ? payload.sources.slice(0, 8) : m.sources,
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
    [input, streaming, rateLimited, remaining],
  )

  const handleCopy = useCallback((id: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800)
    })
  }, [])

  const composer = (
    <div className="w-full rounded-2xl border border-[#d5dfea] bg-white shadow-[0_14px_40px_-18px_rgba(11,31,51,0.16)] transition-shadow duration-200 focus-within:border-[#1652f0]/50 focus-within:shadow-[0_16px_44px_-16px_rgba(22,82,240,0.22)]">
      {/* Mode switcher bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2.5">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#f2f5fa] p-1" role="tablist" aria-label="Transovo modes">
          <button
            type="button"
            role="tab"
            aria-selected="true"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#0b1f33] shadow-xs"
          >
            <Sparkles className="size-3.5 text-[#1652f0]" aria-hidden />
            <span>Chat</span>
            <span className="rounded-full bg-[#eaf1ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#0f3fc4]">Free</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            onClick={() => setProModal('agent')}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground"
          >
            <Bot className="size-3.5" aria-hidden />
            <span>Agent</span>
            <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Lock className="size-2.5" aria-hidden />
              Pro
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            onClick={() => setProModal('builder')}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/70 hover:text-foreground"
          >
            <Hammer className="size-3.5" aria-hidden />
            <span>Builder</span>
            <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Lock className="size-2.5" aria-hidden />
              Pro
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f6f9fc] px-2.5 py-1 text-[11px] font-medium text-[#4a5d73]">
            <span className="size-1.5 rounded-full bg-[#0e8a5f]" />
            Live web search
          </span>
        </div>
      </div>

      {/* Textarea */}
      <div className="px-4 pt-3 pb-2">
        <textarea
          ref={textareaRef}
          rows={hasMessages ? 1 : 2}
          value={input}
          disabled={rateLimited}
          onChange={(e) => {
            setInput(e.target.value)
            autoResize()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void sendMessage()
            }
          }}
          placeholder={
            rateLimited
              ? 'Free daily limit reached — sign up to keep going with unlimited Chat, Agent & Builder'
              : 'Ask anything — compare products, research live facts, draft, or plan…'
          }
          aria-label="Ask Transovo AI"
          className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#0b1f33] placeholder:text-[#56677e] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>

      {/* Bottom toolbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 pb-3 pt-1">
        <div className="text-xs text-muted-foreground">
          {remaining <= 3 && !rateLimited ? (
            <span>
              <strong className="font-medium text-foreground">{remaining}</strong> of {limit} free messages left today
            </span>
          ) : (
            <span className="hidden sm:inline">Answers with clickable web citations · Enter to send</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {streaming ? (
            <button
              type="button"
              onClick={handleStop}
              aria-label="Stop generating"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0b1f33] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#1e3a8a]"
            >
              <Square className="size-3 fill-current" aria-hidden />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void sendMessage()}
              disabled={!input.trim() || rateLimited}
              aria-label="Send message"
              className="inline-flex size-9 items-center justify-center rounded-xl bg-[#1652f0] text-white shadow-xs transition-all duration-200 hover:bg-[#0f3fc4] disabled:cursor-not-allowed disabled:bg-[#d5dfea] disabled:text-white"
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div data-marketing className="relative flex min-h-dvh flex-col bg-background text-foreground">
      <style>{`@media (min-width: 768px) { html:has([data-marketing]) { font-size: 100%; } }`}</style>

      {/* Top Navigation matching transovo.ai */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <MarketingLogo />
            <span className="hidden rounded-full border border-[#1652f0]/20 bg-[#eaf1ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#0f3fc4] sm:inline-flex">
              Free Chat
            </span>
          </div>

          <nav aria-label="Transovo Pillars" className="hidden items-center gap-1 md:flex">
            <button
              type="button"
              onClick={() => setProModal('agent')}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Agent
            </button>
            <button
              type="button"
              onClick={() => setProModal('builder')}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Builder
            </button>
            <button
              type="button"
              onClick={() => setProModal('security')}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
            >
              Security
            </button>
          </nav>

          <div className="flex items-center gap-2">
            {hasMessages && (
              <button
                type="button"
                onClick={() => void handleNewChat()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Plus className="size-3.5" aria-hidden />
                New chat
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
              className="group inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-[#0f3fc4]"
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
          <div className="relative mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 pt-14 pb-20 sm:px-8 sm:pt-20">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-white/85 py-1 pr-3.5 pl-1.5 text-xs font-medium text-foreground/85 shadow-xs backdrop-blur">
              <span className="rounded-full bg-[#1652f0] px-2 py-0.5 text-[11px] font-semibold text-white">Free</span>
              Live search-backed answers · No sign-up required
            </div>

            <h1 className="mt-6 max-w-3xl text-center text-balance text-4xl font-light leading-[1.06] tracking-[-0.035em] text-[#0b1f33] sm:text-6xl">
              Ask anything. Get cited answers in seconds.
            </h1>

            <p className="mt-4 max-w-2xl text-center text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Instant web research and clear problem-solving for free. When you want AI to actually do the work, switch
              to Transovo <strong className="font-medium text-foreground">Agent</strong>,{' '}
              <strong className="font-medium text-foreground">Builder</strong>, and{' '}
              <strong className="font-medium text-foreground">Security</strong>.
            </p>

            {/* Centered Flagship Composer */}
            <div className="mt-9 w-full max-w-3xl">{composer}</div>

            {/* Starter Prompt Chips */}
            <div className="mt-6 grid w-full max-w-3xl grid-cols-1 gap-2.5 sm:grid-cols-2">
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

            {/* 3-Pillar Strip (Stripe-style hairline dividers) */}
            <div className="mt-16 grid w-full max-w-4xl grid-cols-1 gap-6 border-t border-border pt-10 sm:grid-cols-3">
              {[
                {
                  key: 'agent' as const,
                  icon: Bot,
                  title: 'The Agent',
                  body: 'Full autonomous execution with its own computer, browser, terminal, files, and tools.',
                },
                {
                  key: 'builder' as const,
                  icon: Hammer,
                  title: 'The Builder',
                  body: 'Production websites and web apps designed with craft, live previews, and instant publishing.',
                },
                {
                  key: 'security' as const,
                  icon: ShieldCheck,
                  title: 'Security',
                  body: 'Isolated customer sandboxes, host-only secrets, and strict action guardrails built in.',
                },
              ].map((p) => {
                const Icon = p.icon
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setProModal(p.key)}
                    className="group flex flex-col items-start rounded-xl p-2 text-left transition-colors hover:bg-[#f6f9fc]"
                  >
                    <span className="flex size-9 items-center justify-center rounded-lg bg-[#eaf1ff] text-[#1652f0]">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <h2 className="mt-3 text-sm font-semibold text-foreground group-hover:text-[#0f3fc4]">{p.title}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          /* Active Conversation Layout */
          <>
            <div className="mx-auto w-full max-w-3xl flex-1 px-5 pt-8 pb-44 sm:px-8">
              <div className="space-y-8">
                {messages.map((msg) => (
                  <div key={msg.id}>
                    {msg.role === 'user' ? (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl border border-[#dce6fb] bg-[#f2f6ff] px-4 py-3 text-[15px] leading-relaxed text-[#0b1f33]">
                          {msg.text}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <ActivityRail
                          activities={msg.activities ?? []}
                          streaming={msg.streaming}
                          elapsedMs={msg.elapsedMs}
                          sourceCount={msg.sources?.length ?? 0}
                        />
                        {msg.sources && msg.sources.length > 0 && <SourcesStrip sources={msg.sources} />}
                        {msg.error ? (
                          <div className="rounded-xl border border-[#df1b41]/25 bg-[#df1b41]/5 px-4 py-3 text-sm text-[#0b1f33]">
                            {msg.error}
                          </div>
                        ) : msg.text ? (
                          <MarkdownAnswer text={msg.text} />
                        ) : msg.streaming ? (
                          <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                            <span className="inline-block size-2 animate-pulse rounded-full bg-[#1652f0]" />
                            <span>Working on your answer…</span>
                          </div>
                        ) : null}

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
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {/* Upgrade Handoff Card when rate-limited */}
                {rateLimited && (
                  <div className="overflow-hidden rounded-2xl border border-[#1652f0]/25 bg-white shadow-[0_12px_36px_-16px_rgba(22,82,240,0.2)]">
                    <div
                      className="h-1.5 w-full"
                      style={{ background: 'linear-gradient(120deg, #1e3a8a 0%, #2563eb 35%, #38bdf8 68%, #2dd4bf 100%)' }}
                    />
                    <div className="p-6">
                      <h3 className="text-xl font-light tracking-[-0.02em] text-foreground">
                        Ready for unlimited Chat, Agent, and Builder?
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                        You&apos;ve used your 5 free messages for today. Create your Transovo account to keep chatting
                        and unlock the autonomous Agent, Website &amp; App Builder, and Security sandbox.
                      </p>
                      <div className="mt-5 flex flex-wrap items-center gap-3">
                        <Link
                          href={hrefs.app}
                          className="group inline-flex h-10 items-center gap-2 rounded-lg bg-[#1652f0] px-5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0f3fc4]"
                        >
                          Get started with Transovo
                          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div ref={endRef} />
            </div>

            {/* Sticky Bottom Composer */}
            <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-background via-background/95 to-transparent pt-6 pb-4">
              <div className="mx-auto w-full max-w-3xl px-5 sm:px-8">{composer}</div>
            </div>
          </>
        )}
      </main>

      {proModal && <ProModeModal mode={proModal} onClose={() => setProModal(null)} />}
    </div>
  )
}
