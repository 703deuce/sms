'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Bot,
  Briefcase,
  CalendarDays,
  ClipboardList,
  Contact,
  LifeBuoy,
  MessageSquare,
  Phone,
  Receipt,
  Star,
  Workflow,
} from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Panel } from '@/components/app/page-primitives'
import { SearchInput } from '@/components/app/filters'

/*
 * U46-02 (page fix plan, Dec 9): Learn carried the Clipper video editor's help (uploads, captions, B-roll) and a
 * System status link to a site that does not exist. It now covers AgentLab: the agent and the pages in the main menu.
 * Every link below is a main-menu page.
 */

const START = [
  {
    title: 'Talk to your agent',
    icon: Bot,
    href: '/app/agent-lab',
    cta: 'Open Chat',
    body: 'Ask for anything in plain words: research, a report, a text to a customer, a new automation. The agent shows what it did as it works.',
  },
  {
    title: 'Give it ongoing work',
    icon: ClipboardList,
    href: '/app/agent-lab/automations?tab=responsibilities',
    cta: 'Open Responsibilities',
    body: 'Responsibilities are jobs your agent repeats on a schedule or when something happens. Ask for one in chat, then change it in words from its card.',
  },
  {
    title: 'Set up your business',
    icon: Briefcase,
    href: '/app/settings',
    cta: 'Open Settings',
    body: 'Your business name, email, phone and address are used on estimates, invoices and the header. Add your business details once in Settings.',
  },
]

const TOPICS = [
  {
    title: 'Inbox and SMS',
    icon: MessageSquare,
    href: '/app/agent-lab/inbox',
    body: 'Inbox holds every text conversation. SMS covers campaigns, signup forms and texting settings. A number can text once its verification is approved on Compliance.',
  },
  {
    title: 'AI Receptionist and phone numbers',
    icon: Phone,
    href: '/app/agent-lab/receptionist',
    body: 'Set the greeting, hours, what the receptionist knows, how it books and how it follows up. Phone numbers shows which number does what.',
  },
  {
    title: 'Contacts, deals and tasks',
    icon: Contact,
    href: '/app/agent-lab/contacts',
    body: 'Contacts, lists and segments, the deal pipeline, tasks, reports and sequences all share the same contact records.',
  },
  {
    title: 'Calendar and booking',
    icon: CalendarDays,
    href: '/app/agent-lab/calendar',
    body: 'Appointments, booking types, availability and meetings. Customers book through your booking links.',
  },
  {
    title: 'Reviews and call tracking',
    icon: Star,
    href: '/app/agent-lab/reviews',
    body: 'Ask customers for reviews, reply to them and add a reviews widget to your site. Call tracking shows which source each call came from.',
  },
  {
    title: 'Estimates, invoices and payments',
    icon: Receipt,
    href: '/app/agent-lab/estimates',
    body: 'Build estimates, turn them into invoices and see what has been paid. Templates, taxes and your catalog live in Invoices settings.',
  },
  {
    title: 'Automations',
    icon: Workflow,
    href: '/app/agent-lab/automations',
    body: 'Triggers and steps that run on their own: texts, waits, branches, tags, tasks, deal stages and more. Start from a template or build your own.',
  },
]

const FAQ = [
  {
    q: 'How do I stop my agent?',
    a: 'Type "stop" in the chat. Your agent stops the work it is doing in that chat.',
  },
  {
    q: 'How do I change something my agent does every week?',
    a: 'Open Responsibilities, expand the card, and describe the change under "Change it in words". Preview shows what will change before you apply it, and each applied change is kept in the card\'s version history.',
  },
  {
    q: 'What shows up under Needs you?',
    a: 'Only what your agent could not decide on its own or could not finish. Work you have already authorized does not wait there.',
  },
  {
    q: 'Why can\'t my number send texts yet?',
    a: 'Texting stays blocked until the number\'s verification is approved. Compliance shows where the verification stands and what is still needed.',
  },
  {
    q: 'Where do the files my agent makes go?',
    a: 'Files your agent saves for you appear in the chat where it made them, and on the Files page you open from the chat header.',
  },
  {
    q: 'Where is my business name used?',
    a: 'On estimates, invoices, booking pages and the app header. Change it in Settings, under Business.',
  },
]

export function HelpCenter() {
  const [query, setQuery] = useState('')
  const faqs = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? FAQ.filter((f) => (f.q + f.a).toLowerCase().includes(q)) : FAQ
  }, [query])

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Get started" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {START.map((s) => (
          <Link key={s.title} href={s.href} className="group flex flex-col gap-3 rounded-xl surface p-5 hover:border-primary/50">
            <s.icon className="size-5 text-primary" />
            <div className="flex flex-col gap-1">
              <h2 className="font-semibold">{s.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            </div>
            <span className="mt-auto flex items-center gap-1 text-sm font-medium text-primary">
              {s.cta}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        ))}
      </section>

      <section aria-label="Pages" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {TOPICS.map((t) => (
          <Link key={t.title} href={t.href} className="flex gap-3 rounded-xl surface p-5 hover:border-primary/50">
            <t.icon className="size-5 shrink-0 text-primary" />
            <div className="flex flex-col gap-1">
              <h2 className="font-semibold">{t.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{t.body}</p>
            </div>
          </Link>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel
          title="Common questions"
          className="lg:col-span-2"
          actions={<SearchInput value={query} onChange={setQuery} placeholder="Search questions…" />}
        >
          {faqs.length ? (
            <div className="flex flex-col divide-y">
              {faqs.map((f) => (
                <details key={f.q} className="group py-3 first:pt-0">
                  <summary className="cursor-pointer list-none text-sm font-medium marker:hidden">{f.q}</summary>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No questions match &ldquo;{query}&rdquo;.</p>
          )}
        </Panel>

        <Panel title="Still stuck?">
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">Ask your agent in chat how something works or where to find it.</p>
            <Link href="/app/agent-lab" className={buttonVariants({ className: 'w-full' })}>
              <LifeBuoy />
              Ask your agent
            </Link>
          </div>
        </Panel>
      </div>
    </div>
  )
}
