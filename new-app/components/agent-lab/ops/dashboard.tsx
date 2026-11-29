'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Sparkles } from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { buttonVariants } from '@/components/ui/button'
import { chatHref } from '@/lib/agent-lab/ops'
import { cn } from '@/lib/utils'
import { AgentList } from '@/components/agent-lab/team/agent-list'

const STARTERS = [
  'Every weekday at 8am, send me a summary of new emails that need a reply',
  'Watch my competitors’ pricing pages and tell me when anything changes',
  'Find 20 local businesses that could use our service and draft intros',
]

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

function greetingAt(h: number): string {
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** Time-of-day greeting from the visitor's own clock. Neutral during server render and the first client render, so the two match (React #418). */
function useGreeting(): string {
  const [text, setText] = useState('Welcome back')
  useEffect(() => setText(greetingAt(new Date().getHours())), [])
  return text
}

/** Big chat box: starts a new conversation through the same start path the chat page uses, then opens it. */
function StartChat() {
  const router = useRouter()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const greet = useGreeting()

  async function start() {
    const message = draft.trim()
    if (!message || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/agent-lab/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, timezone: browserTimeZone() }),
      })
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string }
      if (!res.ok || !data.id) throw new Error(data.error || 'Your agent could not start this chat. Try again in a moment.')
      router.push(chatHref(data.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 h-48 bg-primary opacity-[0.10] blur-3xl" />
      <div className="relative px-4 pt-6 pb-4 sm:px-8 sm:pt-9">
        <p className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          <Sparkles className="size-3.5 text-primary" />
          {greet}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">What should your agent take care of?</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
          Ask for something once, or give it a responsibility to keep doing. It works in the background and tells you what it finds.
        </p>
        <form
          className="mt-5 rounded-xl border border-input bg-background shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
          onSubmit={(e) => {
            e.preventDefault()
            void start()
          }}
        >
          <label htmlFor="dashboard-chat" className="sr-only">
            Message your agent
          </label>
          <textarea
            id="dashboard-chat"
            ref={ref}
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void start()
              }
            }}
            rows={3}
            placeholder="Describe a task or a responsibility…"
            className="block max-h-64 min-h-24 w-full resize-none bg-transparent px-4 pt-3.5 text-base outline-none field-sizing-content placeholder:text-muted-foreground disabled:opacity-60 sm:text-[15px]"
          />
          <div className="flex items-center justify-between gap-3 px-3 pb-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">Enter to send · Shift+Enter for a new line</span>
            <button
              type="submit"
              disabled={!draft.trim() || busy}
              className={cn(buttonVariants({ size: 'sm' }), 'ml-auto gap-1.5 rounded-lg shadow-sm disabled:opacity-50 max-md:h-11 max-md:px-4')}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              {busy ? 'Starting…' : 'Start chat'}
            </button>
          </div>
        </form>
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setDraft(s)
                ref.current?.focus()
              }}
              className="max-w-full rounded-full border border-border bg-background/70 px-3 py-1.5 text-left text-xs max-sm:line-clamp-2 max-md:min-h-11 max-sm:py-2 sm:truncate text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Tony (t888u-t890u): the dashboard is the bots. Start chat on top, then every agent in big rows (where Recent conversations was); tap opens that agent's chat. */
export function AgentDashboard() {
  return (
    <Page fluid>
      <div className="flex flex-col gap-6">
        <StartChat />
        <section aria-label="Your agents" className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <AgentList large />
        </section>
      </div>
    </Page>
  )
}
