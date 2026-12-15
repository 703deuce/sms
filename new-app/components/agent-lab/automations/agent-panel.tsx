'use client'

import Link from 'next/link'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, Bot, ExternalLink, Loader2, Sparkles, X } from 'lucide-react'
import { CustomerThread } from '@/components/agent-lab/agent-lab-chat'
import { Button } from '@/components/ui/button'
import { chatHref } from '@/lib/agent-lab/ops'
import { cn } from '@/lib/utils'

/**
 * The docked agent: the SAME regular agent (the same chat backend and tools as /app/agent-lab), opened with this page's context.
 * It starts a normal chat through POST /api/agent-lab/conversations and follows it on the chat's live stream (SSE). The agent edits
 * automations with its `automations` tool; the page updates from the service's own SSE, so nothing here polls.
 */
type ChatItem = { id: string; ts: string; type: string; role?: 'user' | 'agent'; text: string; pending?: boolean; accepted?: boolean; failed?: boolean; pendingText?: string; [k: string]: unknown }

export type AskAgent = { title?: string; label?: string; context?: string; prompt?: string; send?: boolean; placeholder?: string; chips?: string[] }

type Ctx = { open: boolean; ask: (a?: AskAgent) => void; close: () => void; context: string | null }
const PanelCtx = createContext<Ctx>({ open: false, ask: () => undefined, close: () => undefined, context: null })
export const useAgentPanel = () => useContext(PanelCtx)

const PREAMBLE = '[Automations page]'
const MARK = '\n---\n'
const RUNNING = new Set(['running', 'starting', 'queued', 'waiting'])

function tz(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

function strip(items: ChatItem[]): ChatItem[] {
  return items.map((i) => (i.role === 'user' && i.text.startsWith(PREAMBLE) && i.text.includes(MARK) ? { ...i, text: i.text.slice(i.text.indexOf(MARK) + MARK.length) } : i))
}

function merge(prev: ChatItem[], incoming: ChatItem[]): ChatItem[] {
  const byId = new Map<string, ChatItem>()
  for (const i of prev) if (!i.pending) byId.set(i.id, i)
  for (const i of incoming) byId.set(i.id, i)
  const real = [...byId.values()].sort((a, b) => a.ts.localeCompare(b.ts))
  const sent = new Set(real.filter((i) => i.role === 'user').map((i) => i.text))
  const pend = prev.filter((i) => i.pending && !sent.has(i.text) && ![...sent].some((t) => t.endsWith(MARK + i.text)))
  return [...real, ...pend]
}

function useAgentChat(storeKey: string) {
  const [id, setId] = useState<string | null>(null)
  const [items, setItems] = useState<ChatItem[]>([])
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const lastTs = useRef<string | null>(null)

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storeKey)
      if (saved) setId(saved)
    } catch {
      /* optional */
    }
  }, [storeKey])

  const load = useCallback(async (cid: string) => {
    const r = await fetch(`/api/agent-lab/conversations/${encodeURIComponent(cid)}`, { cache: 'no-store' })
    if (!r.ok) throw new Error('Could not load the chat')
    const d = (await r.json()) as { items: ChatItem[]; status: string; lastTs: string | null }
    lastTs.current = d.lastTs
    setStatus(d.status)
    setItems((p) => merge(p, d.items))
  }, [])

  useEffect(() => {
    if (!id) return
    let stopped = false
    let es: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let backoff = 1000
    const open = () => {
      if (stopped) return
      const after = lastTs.current
      es = new EventSource(`/api/agent-lab/conversations/${encodeURIComponent(id)}/live${after ? `?after=${encodeURIComponent(after)}` : ''}`)
      es.addEventListener('open', () => (backoff = 1000))
      es.addEventListener('status', (m) => setStatus((JSON.parse((m as MessageEvent<string>).data) as { status: string }).status))
      es.addEventListener('items', (m) => {
        const d = JSON.parse((m as MessageEvent<string>).data) as { items: ChatItem[]; lastTs: string | null }
        if (d.lastTs && (!lastTs.current || d.lastTs > lastTs.current)) lastTs.current = d.lastTs
        setItems((p) => merge(p, d.items))
      })
      es.addEventListener('gone', () => {
        es?.close()
        stopped = true
      })
      es.addEventListener('error', () => {
        es?.close()
        es = null
        if (stopped) return
        timer = setTimeout(() => void load(id).catch(() => undefined).finally(open), backoff)
        backoff = Math.min(backoff * 2, 30_000)
      })
    }
    void load(id).catch((e) => setError(e instanceof Error ? e.message : String(e))).finally(open)
    return () => {
      stopped = true
      es?.close()
      clearTimeout(timer)
    }
  }, [id, load])

  const send = useCallback(
    async (text: string, context: string | null) => {
      const message = text.trim()
      if (!message) return
      setError(null)
      setBusy(true)
      const local: ChatItem = { id: `local-${crypto.randomUUID()}`, ts: new Date().toISOString(), type: 'message', role: 'user', text: message, pending: true, accepted: true, pendingText: message }
      setItems((p) => [...p, local])
      try {
        if (!id) {
          const full = `${PREAMBLE} Load the \`lab-automations-agent\` skill first and use the \`automations\` tool. Do not send real texts or emails.${context ? `\nContext: ${context}` : ''}${MARK}${message}`
          const r = await fetch('/api/agent-lab/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: full, timezone: tz() }) })
          const d = (await r.json().catch(() => ({}))) as { id?: string; error?: string }
          if (!r.ok || !d.id) throw new Error(d.error || 'Your agent could not start this chat. Try again in a moment.')
          try {
            sessionStorage.setItem(storeKey, d.id)
          } catch {
            /* optional */
          }
          setStatus('queued')
          setId(d.id)
        } else {
          const body = context ? `${PREAMBLE} Context: ${context}${MARK}${message}` : message
          const form = new FormData()
          form.set('message', body)
          const r = await fetch(`/api/agent-lab/conversations/${encodeURIComponent(id)}/messages`, { method: 'POST', body: form, headers: { 'x-request-id': local.id } })
          const d = (await r.json().catch(() => ({}))) as { error?: string }
          if (!r.ok) throw new Error(d.error || 'Could not send')
          setStatus((s) => (RUNNING.has(s) ? s : 'running'))
        }
      } catch (e) {
        // GB-268: keep the bubble as not-delivered with Retry.
        setItems((p) => p.map((i) => (i.id === local.id ? { ...i, failed: true, accepted: false, pendingText: message } : i)))
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [id, storeKey],
  )

  const retryFailed = useCallback(
    async (pendingId: string) => {
      const item = items.find((i) => i.id === pendingId && i.pending && i.failed)
      if (!item || busy) return
      const message = (typeof item.pendingText === 'string' ? item.pendingText : item.text) || ''
      if (!message) return
      setItems((p) => p.map((i) => (i.id === pendingId ? { ...i, failed: false, accepted: true } : i)))
      setError(null)
      setBusy(true)
      try {
        if (!id) {
          const full = PREAMBLE + ' Load the lab-automations-agent skill first and use the automations tool. Do not send real texts or emails.' + MARK + message
          const r = await fetch('/api/agent-lab/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: full, timezone: tz() }) })
          const d = (await r.json().catch(() => ({}))) as { id?: string; error?: string }
          if (!r.ok || !d.id) throw new Error(d.error || 'Your agent could not start this chat. Try again in a moment.')
          try { sessionStorage.setItem(storeKey, d.id) } catch { /* optional */ }
          setStatus('queued')
          setId(d.id)
        } else {
          const form = new FormData()
          form.set('message', message)
          const r = await fetch('/api/agent-lab/conversations/' + encodeURIComponent(id) + '/messages', { method: 'POST', body: form, headers: { 'x-request-id': pendingId } })
          const d = (await r.json().catch(() => ({}))) as { error?: string }
          if (!r.ok) throw new Error(d.error || 'Could not send')
          setStatus((s) => (RUNNING.has(s) ? s : 'running'))
        }
      } catch (e) {
        setItems((p) => p.map((i) => (i.id === pendingId ? { ...i, failed: true, accepted: false } : i)))
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
      }
    },
    [id, storeKey, items, busy],
  )
  const reset = useCallback(() => {
    try {
      sessionStorage.removeItem(storeKey)
    } catch {
      /* optional */
    }
    setId(null)
    setItems([])
    setStatus('idle')
    lastTs.current = null
  }, [storeKey])
  return { id, items, status, error, busy, send, retryFailed, reset }
}

export function AgentPanelProvider({ storeKey, defaultContext, defaultLabel, defaultChips, children }: { storeKey: string; defaultContext?: string; defaultLabel?: string; defaultChips?: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [ctx, setCtx] = useState<string | null>(defaultContext ?? null)
  const [title, setTitle] = useState<string>('Your agent')
  const [label, setLabel] = useState<string | undefined>(defaultLabel)
  const [draft, setDraft] = useState('')
  const [chips, setChips] = useState<string[] | undefined>(defaultChips)
  const [placeholder, setPlaceholder] = useState<string | undefined>()
  const chat = useAgentChat(storeKey)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => setCtx(defaultContext ?? null), [defaultContext])
  useEffect(() => setLabel(defaultLabel), [defaultLabel])

  const ask = useCallback(
    (a?: AskAgent) => {
      setOpen(true)
      if (a?.context !== undefined) setCtx(a.context || defaultContext || null)
      setTitle(a?.title ?? 'Your agent')
      setLabel(a?.label ?? defaultLabel)
      setChips(a?.chips ?? defaultChips)
      setPlaceholder(a?.placeholder)
      if (a?.prompt) {
        if (a.send) void chat.send(a.prompt, a.context ?? ctx)
        else setDraft(a.prompt)
      }
      setTimeout(() => inputRef.current?.focus(), 80)
    },
    [chat, ctx, defaultContext, defaultChips, defaultLabel],
  )
  const value = useMemo<Ctx>(() => ({ open, ask, close: () => setOpen(false), context: ctx }), [open, ask, ctx])
  const visible = useMemo(() => strip(chat.items), [chat.items])
  const live = RUNNING.has(chat.status)
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [visible.length, live])

  const submit = () => {
    const t = draft.trim()
    if (!t || chat.busy) return
    setDraft('')
    void chat.send(t, ctx)
  }

  return (
    <PanelCtx.Provider value={value}>
      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1">{children}</div>
        {open && (
          <aside
            aria-label="Agent"
            className={cn(
              'flex flex-col overflow-hidden border border-border bg-card',
              'max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:top-14 max-xl:z-50 max-xl:rounded-none max-xl:border-x-0 max-xl:border-b-0 max-xl:shadow-lg',
              'xl:sticky xl:top-4 xl:h-[calc(100vh-7rem)] xl:w-[400px] xl:shrink-0 xl:rounded-[var(--radius-card)]',
            )}
          >
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <span className="grid size-7 place-items-center rounded-md bg-accent text-accent-foreground">
                <Bot className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{title}</p>
                <p className="truncate text-meta text-muted-foreground">{label ?? 'Same agent as your chat'}</p>
              </div>
              {chat.id && (
                <Link href={chatHref(chat.id)} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11" title="Open in chat">
                  <ExternalLink className="size-4" />
                </Link>
              )}
              <button type="button" onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted max-md:size-11" aria-label="Close agent panel">
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {visible.length === 0 ? (
                <div className="flex h-full flex-col justify-center gap-3">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <Sparkles className="size-4 text-primary" />
                    What should happen?
                  </p>
                  <p className="text-sm text-muted-foreground">Tell your agent in plain words. It builds or changes the automation, and you watch it appear on the page.</p>
                  <div className="flex flex-col gap-2">
                    {(chips ?? []).slice(0, 4).map((c) => (
                      <button key={c} type="button" onClick={() => setDraft(c)} className="rounded-lg border border-border px-3 py-2 text-left text-[13px] text-muted-foreground transition-colors duration-300 hover:border-primary/30 hover:text-foreground max-md:min-h-11">
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <CustomerThread items={visible as never} live={live} onRetrySend={(rid) => void chat.retryFailed(rid)} />
                  <div ref={endRef} />
                </div>
              )}
            </div>
            {chat.error && <p className="px-4 pb-2 text-sm text-destructive">{chat.error}</p>}
            <form
              className="border-t border-border p-3"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <div className="rounded-lg border border-input bg-background transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      submit()
                    }
                  }}
                  rows={2}
                  placeholder={placeholder ?? 'Tell your agent what to build or change…'}
                  className="block max-h-40 min-h-14 w-full resize-none bg-transparent px-3 pt-2.5 text-base outline-none field-sizing-content placeholder:text-muted-foreground sm:text-sm"
                />
                <div className="flex items-center justify-between px-2 pb-2">
                  {chat.id ? (
                    <button type="button" onClick={chat.reset} className="px-1 text-xs text-muted-foreground hover:text-foreground">
                      New chat
                    </button>
                  ) : (
                    <span className="px-1 text-xs text-muted-foreground">Enter to send</span>
                  )}
                  <Button type="submit" size="sm" disabled={!draft.trim() || chat.busy} className="max-md:h-11">
                    {chat.busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
                    Send
                  </Button>
                </div>
              </div>
            </form>
          </aside>
        )}
      </div>
    </PanelCtx.Provider>
  )
}
