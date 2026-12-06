'use client'

/**
 * "What your agent can do" (Tony t2875u/t2876u): make it obvious the agent can do nearly anything, honestly. Every line maps to a
 * real tool on the agent's computer (/opt/agent/tools) or the lab-capabilities skill: browser + Vault logins (job-browser,
 * fill-login), terminal (shell, run-script), research (search, research-fanout, readpage, yt-understand), trips and flights
 * (search + browser + checkout), email (mail-inbox, mail-send, connectors), phone (phone, errand-call, meet), documents
 * (readdoc, soffice, gen-image, gen-video), connected apps (Composio connectors, connector triggers), memory and time
 * (remember, routine, remind, watchlist). Approvals listed at the end are the ones the agent always asks for.
 */
import Link from 'next/link'
import {
  BellRing,
  FileText,
  Globe,
  Mail,
  MessageSquare,
  PhoneCall,
  Plane,
  Plug,
  Search,
  ShieldCheck,
  Terminal,
  type LucideIcon,
} from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { GradientIcon, HeroBand } from '@/components/agent-lab/ops/agent-hero'

type Capability = { icon: LucideIcon; title: string; body: string; example: string; href?: string; hrefLabel?: string }

export const CAPABILITIES: Capability[] = [
  {
    icon: Globe,
    title: 'Browse and act on websites',
    body: 'Opens its own browser, signs in with logins you save in the Vault, fills forms, compares prices and gets things done on any site.',
    example: 'Get quotes from three suppliers for 50 copper fittings and put them side by side.',
  },
  {
    icon: Terminal,
    title: 'Terminal, code and servers',
    body: 'Has its own Linux computer with a terminal. Runs scripts, installs tools, and works on servers and repos you have given it access to.',
    example: 'Check why the website is slow and fix it on the server.',
    href: '/app/agent-lab/computer',
    hrefLabel: 'Watch its computer',
  },
  {
    icon: Search,
    title: 'Research anything',
    body: 'Searches the web, reads pages, PDFs and videos, and comes back with a sourced answer, a report or a shareable page.',
    example: 'What are my top 5 competitors charging for a water heater install?',
  },
  {
    icon: Plane,
    title: 'Trips and flights',
    body: 'Compares flights, hotels and itineraries across sites, builds the plan, fills the cart and shows you the total before anything is booked.',
    example: 'Find the cheapest nonstop to Denver on Jan 14, back the 17th, and a hotel near the convention center.',
  },
  {
    icon: Mail,
    title: 'Email',
    body: 'Has its own inbox for sign-ups and codes, reads and drafts replies in your connected Gmail or Outlook, and sends on your OK.',
    example: 'Every weekday at 8, send me the emails that need a reply, with drafts.',
  },
  {
    icon: PhoneCall,
    title: 'Calls, texts and meetings',
    body: 'Answers your line, calls businesses for you from an approved script, joins Google Meet, and records, transcribes and summarizes.',
    example: 'Call the three closest supply houses and ask who has a 50-gallon tank in stock today.',
  },
  {
    icon: FileText,
    title: 'Documents and media',
    body: 'Word, Excel, PDF forms, slides and dashboards, plus images and short videos, checked before they come back to you.',
    example: 'Turn this price list into a branded PDF estimate template.',
  },
  {
    icon: Plug,
    title: 'Your connected apps',
    body: 'Works inside the apps you connect (calendar, CRM, payments, chat and more) and can start work the moment something happens in one.',
    example: 'When a new lead lands in HubSpot, text them within 5 minutes and book a call.',
    href: '/app/agent-lab/connections',
    hrefLabel: 'Connect apps',
  },
  {
    icon: BellRing,
    title: 'Remembers and keeps watch',
    body: 'Remembers how you like things, runs work on a schedule, reminds you, and watches pages for price, stock or content changes.',
    example: 'Tell me when this part drops below $40 or comes back in stock.',
  },
]

const ASKS_FIRST = ['Spending money', 'The final Buy, Book, Send or Submit', 'Emailing or calling other people', 'Deleting things', 'Posting publicly']

/** Compact showcase section (Tony t2898u: small and lightweight). Examples show as a tooltip-style second line on hover/focus. */
export function CapabilitiesShowcase() {
  return (
    <section aria-labelledby="agent-can-do" className="relative overflow-hidden rounded-xl border border-border bg-card">
      <HeroBand className="opacity-70" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-card via-card/95 to-card/60" />
      <div className="relative px-5 py-7 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 id="agent-can-do" className="text-2xl font-light tracking-[-0.02em]">What your agent can do</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">If you can do it on a computer or a phone, ask. It checks with you before spending money or reaching other people.</p>
          </div>
          <Link href="/app" className={cn(buttonVariants(), 'gap-2')}>
            <MessageSquare className="size-4" /> Ask your agent
          </Link>
        </div>
        <ul className="mt-6 grid grid-cols-1 gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
          {CAPABILITIES.map((c) => (
            <li key={c.title} className="flex gap-3.5 border-t border-border py-4" title={`Try: “${c.example}”`}>
              <GradientIcon icon={c.icon} size="sm" className="mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">
                  {c.href ? (
                    <Link href={c.href} className="hover:text-primary">
                      {c.title}
                    </Link>
                  ) : (
                    c.title
                  )}
                </h3>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{c.body}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5 text-primary" aria-hidden />
          Always asks first for: {ASKS_FIRST.join(', ').toLowerCase()}. Change this on{' '}
          <Link href="/app/agent-lab/permissions" className="text-primary hover:underline">
            Permissions
          </Link>
          .
        </p>
      </div>
    </section>
  )
}
