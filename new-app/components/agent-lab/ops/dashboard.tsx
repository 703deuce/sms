'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowUp,
  CalendarDays,
  Eye,
  FileText,
  Inbox,
  Loader2,
  Mail,
  MessageSquareText,
  PhoneCall,
  Search,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { Page } from '@/components/app/page-primitives'
import { HeroSurface } from '@/components/app/hero-header'
import { buttonVariants } from '@/components/ui/button'
import { agentHref } from '@/lib/agent-lab/team'
import { teamChanged, useAgents } from '@/components/agent-lab/team/use-team'
import { CreateAgentDialog } from '@/components/agent-lab/team/create-agent-dialog'
import { cn } from '@/lib/utils'
import { AgentList } from '@/components/agent-lab/team/agent-list'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'

const STARTERS: { text: string; icon: LucideIcon }[] = [
  { text: 'Every weekday at 8am, send me a summary of new emails that need a reply', icon: Mail },
  { text: 'Watch my competitors’ pricing pages and tell me when anything changes', icon: Eye },
  { text: 'Find 20 local businesses that could use our service and draft intros', icon: Search },
]

/** Compact shortcuts into the platform (GB-154 redesign: at most seven short tiles, icon first). */
const SHORTCUTS: { label: string; hint: string; href: string; icon: LucideIcon }[] = [
  { label: 'Inbox', hint: 'Texts, calls, email', href: '/app/agent-lab/inbox', icon: Inbox },
  { label: 'SMS', hint: 'Campaigns', href: '/app/agent-lab/sms', icon: MessageSquareText },
  { label: 'AI Receptionist', hint: 'Answers your line', href: '/app/agent-lab/receptionist', icon: PhoneCall },
  { label: 'Contacts', hint: 'Your customers', href: '/app/agent-lab/contacts', icon: Users },
  { label: 'Calendar', hint: 'Bookings', href: '/app/agent-lab/calendar', icon: CalendarDays },
  { label: 'Invoices', hint: 'Get paid', href: '/app/agent-lab/invoices', icon: FileText },
  { label: 'Automations', hint: 'Runs on schedule', href: '/app/agent-lab/automations', icon: Workflow },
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

/**
 * Big chat box. Transovo agents are Grok-style: ONE ongoing conversation per agent, no threads. The message goes into the
 * default regular agent's own conversation (never Admin) and the page opens that agent; or the user creates a new agent.
 */
function StartChat() {
  const router = useRouter()
  const agents = useAgents()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const greet = useGreeting()
  const items = agents.data?.items ?? []
  const regular = items.filter((a) => a.id !== 'admin')
  const target = regular.find((a) => a.id === agents.data?.default_id) ?? regular.find((a) => a.is_default) ?? regular[0] ?? null

  async function start() {
    const message = draft.trim()
    if (!message || busy) return
    if (!target) {
      setError('Create an agent first, then send it your message.')
      return
    }
    setBusy(true)
    setError(null)
    const ac = new AbortController()
    const timeout = setTimeout(() => ac.abort(), 35_000)
    try {
      const form = new FormData()
      form.append('message', message)
      form.append('timezone', browserTimeZone() ?? '')
      // The agent's one conversation: add to it. An agent that has never chatted gets its main conversation started here.
      let url = '/api/agent-lab/conversations'
      if (target.conversation_id) url = `/api/agent-lab/conversations/${encodeURIComponent(target.conversation_id)}/messages`
      else form.append('agentId', target.id)
      const requestId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : undefined
      const res = await fetch(url, {
        method: 'POST',
        body: form,
        headers: requestId ? { 'X-Request-Id': requestId } : undefined,
        signal: ac.signal,
      })
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string }
      if (!res.ok) throw new Error(data.error || `${target.name} could not take this message. Try again in a moment.`)
      teamChanged()
      const baseHref = agentHref(target.id)
      const dest = !target.conversation_id && data.id ? `${baseHref}${baseHref.includes('?') ? '&' : '?'}c=${encodeURIComponent(data.id)}` : baseHref
      router.push(dest)
      // Fallback: if client navigation does not unmount this page, release the button so it never sticks on "Sending…".
      setTimeout(() => setBusy(false), 5_000)
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === 'AbortError'
      setError(aborted ? `${target.name} took too long to respond. Try sending again.` : e instanceof Error ? e.message : String(e))
      setBusy(false)
    } finally {
      clearTimeout(timeout)
    }
  }

  return (
    <HeroSurface>
      <div className="px-4 pt-7 pb-5 sm:px-10 sm:pt-10 sm:pb-8">
        <p className="flex items-center gap-2 text-xs font-medium text-primary">
          <Sparkles className="size-3.5" />
          {greet}
        </p>
        <h1 className="mt-2 text-3xl font-light tracking-[-0.02em] sm:text-[2.5rem] sm:leading-[1.1]">What should your agent take care of?</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">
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
          <Textarea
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
            <Button variant="custom"
              type="submit"
              disabled={!draft.trim() || busy}
              className={cn(buttonVariants({ size: 'sm' }), 'ml-auto gap-1.5 rounded-lg shadow-sm disabled:opacity-50 max-md:h-11 max-md:px-4')}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              {busy ? 'Sending…' : target ? `Send to ${target.name}` : 'Send'}
            </Button>
          </div>
        </form>
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
        <p className="mt-2 text-xs text-muted-foreground">
          {target ? <>Goes into {target.name}&apos;s conversation. </> : null}
          <Button variant="custom" type="button" onClick={() => setCreating(true)} className="text-primary underline-offset-4 hover:underline">Create a new agent</Button>
        </p>
        <CreateAgentDialog open={creating} onOpenChange={setCreating} />
        <div className="mt-4 flex flex-wrap gap-2">
          {STARTERS.map(({ text, icon: Icon }) => (
            <Button variant="custom"
              key={text}
              type="button"
              onClick={() => {
                setDraft(text)
                ref.current?.focus()
              }}
              className="flex max-w-full items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors duration-300 hover:border-primary/30 hover:text-foreground max-md:min-h-11 max-sm:py-2"
            >
              <Icon className="size-3.5 shrink-0 text-primary" aria-hidden />
              <span className="max-sm:line-clamp-2 sm:truncate">{text}</span>
            </Button>
          ))}
        </div>
      </div>
    </HeroSurface>
  )
}

/** Tony (t888u-t890u): the dashboard is the bots. Start chat on top, then every agent in big rows (where Recent conversations was); tap opens that agent's chat. */
export function AgentDashboard() {
  return (
    <Page fluid>
      <div className="flex flex-col gap-6">
        <StartChat />
        <nav aria-label="Shortcuts" className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
          {SHORTCUTS.map(({ label, hint, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-px hover:border-primary/25 hover:shadow-sm"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{label}</span>
                <span className="block truncate text-xs text-muted-foreground">{hint}</span>
              </span>
            </Link>
          ))}
        </nav>
        <section aria-label="Your agents" className="border-t border-border">
          <AgentList large />
        </section>
      </div>
    </Page>
  )
}
