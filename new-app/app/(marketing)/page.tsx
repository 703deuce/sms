import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowRight,
  Bot,
  Check,
  FileCheck2,
  Hammer,
  KeyRound,
  Layers,
  Lock,
  Monitor,
  Search,
  ShieldCheck,
  Terminal,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { PrimaryCta, SecondaryCta } from '../../components/marketing/cta'
import { FaqList, faqJsonLd, type FaqItem } from '../../components/marketing/faq'
import { hrefs, siteOrigin } from '../../components/marketing/links'
import { MarketingNav } from '../../components/marketing/nav'
import {
  AgentComputerMock,
  AgentRunMock,
  BuilderMock,
  FreeChatMock,
  SecurityMock,
} from '../../components/marketing/platform/mocks'
import { Reveal } from '../../components/marketing/platform/reveal'
import { HeroRibbon } from '../../components/marketing/platform/ribbon'

/*
 * transovo.ai home, rebranded Dec 18 2026 to the real Transovo lineup: Free Chat, The Agent, The Builder, Security.
 * Look and motion stay the Harbor light Stripe-inspired design from Dec 5 2026 (GB-154): white ground, navy ink,
 * one blue accent, light-weight large headlines, product UI as the picture, one drifting diagonal colour ribbon,
 * one dark band mid-page, quiet scroll reveals.
 */

const title = 'Transovo AI — autonomous AI that researches, builds and executes'
const description =
  'Transovo AI gives autonomous AI its own isolated computer to research, build and execute real work. Start free with search-backed chat and cited sources, then hand the work to The Agent or The Builder.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: siteOrigin },
  openGraph: { title, description, url: siteOrigin, siteName: 'Transovo', type: 'website' },
}

type Point = { icon: LucideIcon; text: string }

const AGENT_POINTS: Point[] = [
  { icon: Terminal, text: 'Its own Linux computer with a terminal, files and a real browser' },
  { icon: Workflow, text: 'Independent parts of a job run in parallel, then merge into one result' },
  { icon: FileCheck2, text: 'Delivers finished files, code and reports, not just text' },
]

const BUILDER_POINTS: Point[] = [
  { icon: Layers, text: 'Design-first: studies reference craft, then renders clean, responsive pages' },
  { icon: Monitor, text: 'Web apps and SaaS apps get a real application shell with a sidebar menu' },
  { icon: Bot, text: 'Hand off to The Agent for forms, databases, APIs and automations when you approve the design' },
]

const SECURITY_POINTS: Point[] = [
  { icon: Lock, text: 'Per-customer Linux sandboxes, each under its own dedicated system user' },
  { icon: Users, text: 'Zero shared workspace state between customers' },
  { icon: KeyRound, text: 'Strict egress and secrets isolation, with execution you can audit' },
]

const PILLARS: { id: string; icon: LucideIcon; name: string; body: string }[] = [
  {
    id: 'agent',
    icon: Bot,
    name: 'The Agent',
    body: 'An autonomous agent with its own computer that researches, codes and runs real workflows end to end.',
  },
  {
    id: 'builder',
    icon: Hammer,
    name: 'The Builder',
    body: 'High-craft websites and SaaS applications designed and rendered cleanly from a prompt.',
  },
  {
    id: 'security',
    icon: ShieldCheck,
    name: 'Security',
    body: 'Real isolation by default: every customer works inside a separate, locked-down sandbox.',
  },
]

const faqs: FaqItem[] = [
  {
    question: 'What is Transovo AI?',
    answer:
      'Transovo AI is autonomous AI that researches, builds and executes inside its own isolated computer. It comes as three pillars: The Agent for real work, The Builder for websites and apps, and Security, which keeps every customer isolated. Free Chat is the free front door.',
  },
  {
    question: 'Is Free Chat really free?',
    answer:
      'Yes. Free Chat at transovo.ai/chat needs no sign-up. It searches the live web, answers in seconds and cites its sources with clickable links.',
  },
  {
    question: 'How is The Agent different from a chatbot?',
    answer:
      'A chatbot returns text. The Agent has its own Linux computer, terminal and browser, so it can research across sources, write and run code, operate real workflows and hand you finished files.',
  },
  {
    question: 'What does The Builder make?',
    answer:
      'Websites and SaaS applications designed from a prompt, with clean layouts and working navigation. Once you approve the design, The Agent can wire up forms, databases, APIs and automations.',
  },
  {
    question: 'How is my work kept separate from other customers?',
    answer:
      'Each customer runs in a per-customer Linux sandbox under a dedicated system user, with no shared workspace state and strict egress and secrets isolation. Every action is recorded so execution can be audited.',
  },
]

function PointList({ points }: { points: Point[] }) {
  return (
    <ul className="mt-8 divide-y divide-border border-y border-border">
      {points.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-start gap-3 py-3.5 text-[0.95rem]">
          <Icon className="mt-0.5 size-[1.1rem] shrink-0 text-primary" aria-hidden />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  )
}

function PillarLabel({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
      <Icon className="size-4" aria-hidden />
      {children}
    </p>
  )
}

export default function HomePage() {
  const jsonLd = faqJsonLd(faqs)
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <MarketingNav current="home" />
      <main id="main" className="overflow-x-clip">
        {/* Hero */}
        <section className="relative px-5 pt-16 pb-20 sm:px-8 sm:pt-24 lg:pb-28">
          <HeroRibbon />
          <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-[1.05fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background/80 py-1 pr-3 pl-1 text-xs font-medium text-foreground/80 shadow-xs backdrop-blur">
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground">New</span>
                Free AI Chat with live sources is here
              </p>
              <h1 className="mt-6 text-balance text-[2.75rem] font-light leading-[1.04] tracking-[-0.035em] text-foreground sm:text-6xl lg:text-[4.25rem]">
                Autonomous AI that researches, builds and executes.
              </h1>
              <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
                Transovo AI gives AI its own isolated computer, with a terminal, a browser and room to work in parallel.
                Ask a question in Free Chat, or hand real work to The Agent and The Builder and get finished results back.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <PrimaryCta href={hrefs.chat}>
                  Try Free AI Chat
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                </PrimaryCta>
                <SecondaryCta href={hrefs.app}>Get started</SecondaryCta>
              </div>
              <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                {['Its own Linux computer', 'Parallel execution', 'Isolated per customer'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
              <Reveal>
                <AgentRunMock />
              </Reveal>
              <Reveal delay={250} className="absolute -bottom-14 -left-6 hidden sm:block lg:-left-14">
                <AgentComputerMock />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Three pillars overview */}
        <section id="platform" className="scroll-mt-20 px-5 pt-24 pb-8 sm:px-8 lg:pt-32">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-3xl">
              <h2 className="text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                One platform. Three pillars.
              </h2>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
                The Agent does the work, The Builder designs what you ship, and Security keeps every customer’s work
                sealed off from everyone else’s.
              </p>
            </div>
            <div className="mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
              {PILLARS.map((p) => (
                <Link
                  key={p.id}
                  href={'/#' + p.id}
                  className="group bg-card p-7 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
                    <p.icon className="size-5" aria-hidden />
                  </span>
                  <p className="mt-5 flex items-center gap-1.5 text-lg font-medium text-foreground">
                    {p.name}
                    <ArrowRight
                      className="size-4 text-primary opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:opacity-100"
                      aria-hidden
                    />
                  </p>
                  <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">{p.body}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* The Agent */}
        <section id="agent" className="scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <PillarLabel icon={Bot}>The Agent</PillarLabel>
              <h2 className="mt-4 text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Give it the job. Get back the finished work.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
                The Agent is an autonomous AI agent with its own Linux computer, terminal and browser. It researches,
                writes and runs code, carries out real workflows, and delivers finished results, not just text.
              </p>
              <PointList points={AGENT_POINTS} />
            </div>
            <Reveal>
              <AgentRunMock />
            </Reveal>
          </div>
        </section>

        {/* The Builder */}
        <section id="builder" className="scroll-mt-20 bg-muted px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
            <Reveal className="lg:order-1">
              <BuilderMock />
            </Reveal>
            <div className="lg:order-2">
              <PillarLabel icon={Hammer}>The Builder</PillarLabel>
              <h2 className="mt-4 text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Websites and apps with real craft, from a prompt.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
                Describe what you want and The Builder designs and renders fast, high-craft websites and SaaS
                applications. Review the design first; when you are ready, hand it to The Agent for backend wiring.
              </p>
              <PointList points={BUILDER_POINTS} />
            </div>
          </div>
        </section>

        {/* The one dark band (Stripe rhythm break): Security */}
        <section id="security" className="relative scroll-mt-20 overflow-hidden bg-[#071a33] px-5 py-20 text-white sm:px-8 lg:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 right-0 h-96 w-[48rem] rounded-full bg-[radial-gradient(closest-side,#1652f0,transparent)] opacity-40 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#7fb0ff]">
                <ShieldCheck className="size-4" aria-hidden />
                Security
              </p>
              <h2 className="mt-4 max-w-2xl text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Real isolation, by default.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-white/70">
                Every customer’s agent runs in its own per-customer Linux sandbox under a dedicated system user. No
                shared workspace state, strict egress and secrets isolation, and execution you can audit.
              </p>
              <ul className="mt-8 divide-y divide-white/10 border-y border-white/10">
                {SECURITY_POINTS.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-start gap-3 py-3.5 text-[0.95rem] text-white/85">
                    <Icon className="mt-0.5 size-[1.1rem] shrink-0 text-[#7fb0ff]" aria-hidden />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Reveal>
              <SecurityMock />
            </Reveal>
          </div>
        </section>

        {/* Free Chat front door */}
        <section id="free-chat" className="scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <PillarLabel icon={Search}>Free Chat</PillarLabel>
              <h2 className="mt-4 text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Answers with sources, in seconds. Free.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
                transovo.ai/chat searches the live web and answers with clickable, Perplexity-style citations, so you can
                check where every fact came from. No sign-up required. When you want AI to do the work, The Agent and
                The Builder are one click away.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryCta href={hrefs.chat}>
                  Try Free AI Chat
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                </PrimaryCta>
              </div>
            </div>
            <Reveal>
              <FreeChatMock />
            </Reveal>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-border px-5 py-20 sm:px-8 lg:py-24">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className="text-4xl font-light leading-[1.1] tracking-[-0.025em]">Good to know</h2>
            </div>
            <FaqList items={faqs} className="mx-0 w-full max-w-none rounded-xl shadow-xs" />
          </div>
        </section>

        {/* Closing call to action */}
        <section className="relative overflow-hidden px-5 pb-24 sm:px-8">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl border border-border bg-muted px-6 py-14 sm:px-14">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -bottom-32 h-80 w-[40rem] rotate-[-12deg] rounded-full bg-brand-gradient opacity-25 blur-3xl"
            />
            <div className="relative max-w-2xl">
              <h2 className="text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Start with a question. Hand off the work.
              </h2>
              <p className="mt-4 text-lg text-muted-foreground">
                Try Free Chat with no sign-up, then put The Agent and The Builder to work.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryCta href={hrefs.chat}>
                  Try Free AI Chat
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                </PrimaryCta>
                <SecondaryCta href={hrefs.app}>Get started</SecondaryCta>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  )
}
