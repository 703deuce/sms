import type { Metadata } from 'next'
import {
  ArrowRight,
  Bot,
  CalendarDays,
  Check,
  CircleDollarSign,
  ClipboardList,
  FileText,
  Globe,
  Inbox,
  MessageSquareText,
  PhoneCall,
  Phone,
  Plug,
  ShieldCheck,
  Star,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { PrimaryCta, SecondaryCta } from '../../components/marketing/cta'
import { FaqList, faqJsonLd, type FaqItem } from '../../components/marketing/faq'
import { hrefs, siteOrigin } from '../../components/marketing/links'
import { MarketingNav } from '../../components/marketing/nav'
import { AutomationsMock, InboxMock, ReceptionistMock } from '../../components/marketing/platform/mocks'
import { Reveal } from '../../components/marketing/platform/reveal'
import { HeroRibbon } from '../../components/marketing/platform/ribbon'

/*
 * transovo.ai home, light redesign (Dec 5 2026, GB-154). Look and motion come from the Stripe study
 * (shared-tools/reference-sites/sites/stripe-com-4920be93): white ground, navy ink, one violet accent, light-weight
 * large headlines, product UI as the picture, one moving colour ribbon, one dark band mid-page, quiet scroll reveals.
 * Words, layout and artwork are our own. The previous Clips home lives at /clips.
 */

const title = 'Transovo — the business platform your AI agent runs'
const description =
  'Phone numbers, texting, an AI receptionist, inbox, CRM, calendar, reviews, estimates, invoices and payments in one place. Tell your agent what you need and it sets it up and keeps it running.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: siteOrigin },
  openGraph: { title, description, url: siteOrigin, siteName: 'Transovo', type: 'website' },
}

type Feature = { icon: LucideIcon; name: string; body: string }

const GROUPS: { id: string; title: string; lead: string; items: Feature[] }[] = [
  {
    id: 'communication',
    title: 'Communication',
    lead: 'Every way customers reach you, answered.',
    items: [
      { icon: Inbox, name: 'Inbox', body: 'Texts, calls and email from every customer in one thread.' },
      { icon: MessageSquareText, name: 'SMS', body: 'Two-way texting and campaigns on A2P-registered numbers.' },
      { icon: PhoneCall, name: 'AI Receptionist', body: 'Answers every call, books the job, texts you the summary.' },
      { icon: Phone, name: 'Phone numbers', body: 'Local and toll-free numbers, set up for you.' },
    ],
  },
  {
    id: 'customers',
    title: 'Customers',
    lead: 'Know everyone, and keep them coming back.',
    items: [
      { icon: Users, name: 'Contacts', body: 'A CRM that fills itself from calls, texts and payments.' },
      { icon: CalendarDays, name: 'Calendar', body: 'Online booking, reminders and reschedules by text.' },
      { icon: Star, name: 'Reviews', body: 'Ask happy customers for a review at the right moment.' },
    ],
  },
  {
    id: 'business',
    title: 'Business',
    lead: 'Quote it, bill it, get paid.',
    items: [
      { icon: ClipboardList, name: 'Estimates', body: 'Send a quote the customer approves from their phone.' },
      { icon: FileText, name: 'Invoices', body: 'An approved estimate becomes an invoice in one step.' },
      { icon: CircleDollarSign, name: 'Payments', body: 'Card and bank payments, with receipts sent for you.' },
      { icon: Workflow, name: 'Automations', body: 'Reminders and follow-ups your agent schedules and runs.' },
    ],
  },
  {
    id: 'build',
    title: 'Build',
    lead: 'Your presence online, handled.',
    items: [
      { icon: Globe, name: 'Websites', body: 'A fast, compliant website your agent builds and updates.' },
      { icon: Plug, name: 'Connections', body: 'Plug in the tools you already use when you need them.' },
    ],
  },
]

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: ClipboardList, title: 'Estimate', body: 'Your agent drafts it from the call notes. The customer approves it by text.' },
  { icon: FileText, title: 'Invoice', body: 'Approval turns it into an invoice, sent with a pay link.' },
  { icon: CircleDollarSign, title: 'Paid', body: 'Card or bank. The receipt, the review request and the books follow.' },
]

const faqs: FaqItem[] = [
  {
    question: 'What is Transovo?',
    answer:
      'One platform for running a service business: phone numbers, texting, an AI receptionist, a shared inbox, contacts, calendar, reviews, estimates, invoices, payments and a website. Your own AI agent sets it up and keeps it running.',
  },
  {
    question: 'Do I have to build automations?',
    answer:
      'No. There is no workflow builder to learn. Tell your agent what should happen, like “text tomorrow’s customers a reminder at 6pm”, and it adds, changes or removes the job for you.',
  },
  {
    question: 'Is texting compliant?',
    answer:
      'Yes. Numbers are registered for business texting (A2P 10DLC or toll-free verification) as part of setup, and the websites your agent builds include the pages carriers ask for.',
  },
  {
    question: 'Can I keep the tools I already use?',
    answer:
      'Yes. Connections let your agent work with the apps you already rely on, and it can use its own computer for anything that has no integration.',
  },
]

function GroupList({ group }: { group: (typeof GROUPS)[number] }) {
  return (
    <div id={group.id} className="scroll-mt-24 grid gap-6 border-t border-border py-10 md:grid-cols-[14rem_1fr] md:gap-12">
      <div>
        <h3 className="text-sm font-semibold text-primary">{group.title}</h3>
        <p className="mt-1.5 text-lg font-light leading-snug text-foreground">{group.lead}</p>
      </div>
      <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {group.items.map((f) => (
          <li key={f.name} className="flex gap-3.5">
            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
              <f.icon className="size-[1.1rem]" aria-hidden />
            </span>
            <div>
              <p className="font-medium text-foreground">{f.name}</p>
              <p className="mt-0.5 text-[0.95rem] leading-relaxed text-muted-foreground">{f.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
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
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1.05fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background/80 py-1 pr-3 pl-1 text-xs font-medium text-foreground/80 shadow-xs backdrop-blur">
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground">New</span>
                Your AI agent runs the front office
              </p>
              <h1 className="mt-6 text-balance text-[2.75rem] font-light leading-[1.04] tracking-[-0.035em] text-foreground sm:text-6xl lg:text-[4.25rem]">
                The business platform your AI agent runs for you.
              </h1>
              <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground">
                Phone numbers, texting, an AI receptionist, inbox, CRM, calendar, reviews, estimates, invoices and payments
                in one place. Tell your agent what you need. It sets it up and keeps it running.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <PrimaryCta href={hrefs.app}>
                  Get started
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                </PrimaryCta>
                <SecondaryCta href={hrefs.platform}>See everything included</SecondaryCta>
              </div>
              <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                {['A2P-registered texting', 'Answers calls 24/7', 'No workflow builder to learn'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
              <Reveal>
                <InboxMock />
              </Reveal>
              <Reveal delay={250} className="absolute -bottom-12 -left-6 hidden sm:block lg:-left-14">
                <ReceptionistMock />
              </Reveal>
            </div>
          </div>
        </section>

        {/* Everything included: lists with dividers, not stacked cards */}
        <section id="platform" className="scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-3xl">
                                <h2 className="text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                  One login for the whole front office.
                </h2>
                <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
                  Stop paying for six tools that don’t talk to each other. Every message, booking and payment lands in the
                  same customer record, so your agent always has the full picture.
                </p>
            </div>
            <div className="mt-14">
              {GROUPS.map((g) => (
                <GroupList key={g.id} group={g} />
              ))}
            </div>
          </div>
        </section>

        {/* Agent: sticky copy left, product table right */}
        <section id="agent" className="scroll-mt-20 bg-muted px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto grid max-w-6xl items-start gap-12 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="lg:sticky lg:top-28">
                            <h2 className="text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Tell it once. It keeps running.
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
                Ask in plain words. Your agent adds the reminder, changes the follow-up or turns a job off, and the
                platform runs it on schedule, every time.
              </p>
              <ul className="mt-8 divide-y divide-border border-y border-border">
                {[
                  { icon: Bot, t: 'Sets up your numbers, website and payments' },
                  { icon: Workflow, t: 'Schedules reminders and follow-ups' },
                  { icon: ShieldCheck, t: 'Asks before anything that costs money' },
                ].map(({ icon: Icon, t }) => (
                  <li key={t} className="flex items-center gap-3 py-3.5 text-[0.95rem]">
                    <Icon className="size-[1.1rem] text-primary" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <Reveal>
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">You</span>
                  <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                    Text everyone booked for tomorrow a reminder at 6pm, and ask for a review after each paid job.
                  </p>
                </div>
                <div className="mt-3 flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                    <Bot className="size-4" aria-hidden />
                  </span>
                  <p className="rounded-lg border border-border px-3 py-2 text-sm">
                    Done. Both are live. Reminders go out at 6:00 PM, and review requests two hours after payment.
                  </p>
                </div>
              </div>
              <AutomationsMock className="mt-4" />
            </Reveal>
          </div>
        </section>

        {/* The one dark band (Stripe rhythm break) */}
        <section className="relative overflow-hidden bg-[#071a33] px-5 py-20 text-white sm:px-8 lg:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 right-0 h-96 w-[48rem] rounded-full bg-[radial-gradient(closest-side,#1652f0,transparent)] opacity-40 blur-3xl"
          />
          <div className="relative mx-auto max-w-6xl">
            <h2 className="max-w-2xl text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                Built for the businesses that pick up the phone.
              </h2>
            <dl className="mt-14 grid gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 sm:grid-cols-3">
              {[
                { k: '24/7', v: 'Calls answered by your AI receptionist, nights and weekends included' },
                { k: '1 inbox', v: 'Every text, call and email from a customer in one thread' },
                { k: '0 builders', v: 'No workflow editor. You say it, your agent schedules it' },
              ].map((s) => (
                <div key={s.k} className="bg-[#071a33] p-7">
                  <dt className="text-4xl font-light tracking-[-0.02em] text-white">{s.k}</dt>
                  <dd className="mt-2 text-sm leading-relaxed text-white/65">{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Get paid: three compact steps */}
        <section id="payments" className="scroll-mt-20 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-3xl">
                                <h2 className="text-balance text-4xl font-light leading-[1.1] tracking-[-0.025em] sm:text-5xl">
                  From quote to paid without chasing anyone.
                </h2>
              </div>
            <div role="list" className="mt-12 grid gap-3 md:grid-cols-3">
              {STEPS.map((s, i) => (
                  <div key={s.title} role="listitem" className="flex h-full items-start gap-4 rounded-xl border border-border bg-card p-5 shadow-xs ">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                      <s.icon className="size-5" aria-hidden />
                    </span>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground tabular-nums">Step {i + 1}</p>
                      <p className="mt-0.5 font-medium">{s.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                    </div>
                  </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-border px-5 py-20 sm:px-8 lg:py-24">
          <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[0.8fr_1.2fr]">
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
                Let your agent take the front office.
              </h2>
              <p className="mt-4 text-lg text-muted-foreground">Start with your number and your website. Add the rest as you go.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <PrimaryCta href={hrefs.app}>
                  Get started
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
                </PrimaryCta>
                <SecondaryCta href={hrefs.app}>Log in</SecondaryCta>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  )
}
