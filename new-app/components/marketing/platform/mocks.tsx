import type { ReactNode } from 'react'
import {
  Bot,
  Check,
  FileText,
  Globe,
  Hammer,
  LayoutDashboard,
  Lock,
  Search,
  ShieldCheck,
  Terminal,
  User,
} from 'lucide-react'
import { cn } from '../../../lib/utils'

/**
 * Illustrative product UI built in HTML (no screenshots, no stock imagery): sample prompts and sample output only.
 * Used by the transovo.ai home for The Agent, The Builder, Security and Free Chat.
 */

function WindowBar({ title, icon: Icon, right }: { title: string; icon: typeof Bot; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-3">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className="grid size-6 place-items-center rounded-md bg-accent text-accent-foreground">
          <Icon className="size-3.5" aria-hidden />
        </span>
        {title}
      </div>
      {right}
    </div>
  )
}

function StatusPill({ children, tone = 'live' }: { children: ReactNode; tone?: 'live' | 'done' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium',
        tone === 'live' ? 'bg-[#eaf1ff] text-[#0f3fc4]' : 'bg-success/10 text-success',
      )}
    >
      <span className={cn('size-1.5 rounded-full', tone === 'live' ? 'bg-[#1652f0]' : 'bg-success')} />
      {children}
    </span>
  )
}

const AGENT_STEPS: { icon: typeof Bot; label: string; detail: string; state: 'done' | 'running' | 'queued' }[] = [
  { icon: Search, label: 'Researched 3 vendors in parallel', detail: '2 legs · 14 sources', state: 'done' },
  { icon: Terminal, label: 'Built the comparison script', detail: 'terminal · python', state: 'done' },
  { icon: Globe, label: 'Checked pricing pages in the browser', detail: 'live browser', state: 'running' },
  { icon: FileText, label: 'Deliver vendor-comparison.pdf', detail: 'finished file', state: 'queued' },
]

export function AgentRunMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-lg', className)}>
      <WindowBar title="The Agent" icon={Bot} right={<StatusPill>Working</StatusPill>} />
      <div className="space-y-3 px-4 py-4">
        <div className="flex items-start justify-end gap-2.5">
          <p className="max-w-[85%] rounded-lg rounded-tr-sm bg-[#1652f0] px-3 py-2 text-sm text-white">
            Compare the top 3 payment providers for a SaaS launch and send me a PDF.
          </p>
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <User className="size-3.5" aria-hidden />
          </span>
        </div>
        <div className="flex items-start gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <Bot className="size-3.5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 overflow-hidden rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Plan · 4 steps</span>
              <span>Own Linux computer</span>
            </div>
            <ul className="divide-y divide-border">
              {AGENT_STEPS.map((s) => (
                <li key={s.label} className="flex items-center gap-3 px-3 py-2.5">
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-md',
                      s.state === 'done' && 'bg-success/10 text-success',
                      s.state === 'running' && 'bg-[#eaf1ff] text-[#1652f0]',
                      s.state === 'queued' && 'bg-muted text-muted-foreground',
                    )}
                  >
                    {s.state === 'done' ? <Check className="size-3.5" aria-hidden /> : <s.icon className="size-3.5" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.label}</p>
                    <p className="truncate text-xs text-muted-foreground">{s.detail}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {s.state === 'done' ? 'Done' : s.state === 'running' ? 'Running' : 'Queued'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AgentComputerMock({ className }: { className?: string }) {
  return (
    <div className={cn('w-72 overflow-hidden rounded-xl border border-border bg-[#071a33] shadow-lg', className)}>
      <div className="flex items-center gap-1.5 border-b border-white/10 px-3.5 py-2.5">
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="size-2.5 rounded-full bg-white/25" />
        <span className="ml-2 font-mono text-[11px] text-white/60">agent@sandbox: ~/work</span>
      </div>
      <div className="space-y-1.5 px-3.5 py-3 font-mono text-[11.5px] leading-relaxed">
        <p className="text-white/85">
          <span className="text-[#5eead4]">$</span> python compare.py --providers 3
        </p>
        <p className="text-white/55">fetched 3 pricing pages</p>
        <p className="text-white/55">wrote comparison.csv</p>
        <p className="text-[#5eead4]">✓ report rendered → vendor-comparison.pdf</p>
      </div>
    </div>
  )
}

export function BuilderMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-lg', className)}>
      <WindowBar
        title="The Builder"
        icon={Hammer}
        right={
          <div className="flex h-7 items-center gap-1.5 rounded-md border border-border bg-muted px-2 text-xs text-muted-foreground">
            <Lock className="size-3" aria-hidden />
            preview · northwind.app
          </div>
        }
      />
      <div className="grid md:grid-cols-[0.85fr_1.4fr]">
        <div className="space-y-3 border-b border-border p-4 md:border-r md:border-b-0">
          <p className="text-xs font-medium text-muted-foreground">Prompt</p>
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            Design a SaaS dashboard for a logistics team. Clean, confident, with a left sidebar.
          </p>
          <ul className="space-y-1.5 text-xs text-muted-foreground">
            {['Studied reference design craft', 'Chose an industry-fit palette', 'Rendered 4 pages', 'Checked every link'].map(
              (t) => (
                <li key={t} className="flex items-center gap-2">
                  <Check className="size-3.5 text-success" aria-hidden />
                  {t}
                </li>
              ),
            )}
          </ul>
        </div>
        {/* Rendered app shell preview: sidebar application layout */}
        <div className="bg-muted/50 p-4">
          <div className="flex overflow-hidden rounded-lg border border-border bg-white shadow-sm">
            <div className="hidden w-28 shrink-0 border-r border-border bg-[#f8fafd] p-2.5 sm:block">
              <div className="mb-3 flex items-center gap-1.5">
                <span className="size-4 rounded bg-[#1652f0]" />
                <span className="h-2 w-12 rounded bg-[#0b1f33]/70" />
              </div>
              {['Overview', 'Shipments', 'Fleet', 'Reports', 'Settings'].map((n, i) => (
                <div
                  key={n}
                  className={cn(
                    'mb-1 flex items-center gap-1.5 rounded px-1.5 py-1 text-[10px]',
                    i === 0 ? 'bg-[#eaf1ff] font-medium text-[#0f3fc4]' : 'text-muted-foreground',
                  )}
                >
                  <span className={cn('size-2 rounded-sm', i === 0 ? 'bg-[#1652f0]' : 'bg-[#c9d6e5]')} />
                  {n}
                </div>
              ))}
            </div>
            <div className="min-w-0 flex-1 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#0b1f33]">Overview</p>
                  <p className="text-[10px] text-muted-foreground">Fleet performance this week</p>
                </div>
                <span className="rounded-md bg-[#1652f0] px-2 py-1 text-[10px] font-medium text-white">New shipment</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ['On time', '96.4%'],
                  ['In transit', '1,284'],
                  ['Exceptions', '12'],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-md border border-border p-2">
                    <p className="text-[9px] text-muted-foreground">{k}</p>
                    <p className="text-sm font-semibold text-[#0b1f33]">{v}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex h-20 items-end gap-1.5 rounded-md border border-border p-2" aria-hidden>
                {[40, 62, 48, 75, 58, 84, 70, 92, 66, 80, 74, 88].map((h, i) => (
                  <span
                    key={i}
                    className="flex-1 rounded-t-sm bg-gradient-to-t from-[#1652f0] to-[#38bdf8]"
                    style={{ height: h + '%' }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const TENANTS = [
  { user: 'agentlab-c-1042', label: 'Customer A' },
  { user: 'agentlab-c-2317', label: 'Customer B' },
  { user: 'agentlab-c-8850', label: 'Customer C' },
]

export function SecurityMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-lg', className)}>
      <WindowBar title="Isolation by default" icon={ShieldCheck} right={<StatusPill tone="done">Enforced</StatusPill>} />
      <div className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {TENANTS.map((t) => (
            <div key={t.user} className="rounded-lg border border-dashed border-[#1652f0]/35 bg-[#f8fafd] p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#0b1f33]">{t.label}</p>
                <Lock className="size-3.5 text-[#1652f0]" aria-hidden />
              </div>
              <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">{t.user}</p>
              <div className="mt-2.5 space-y-1.5">
                {['Own Linux sandbox', 'Own files', 'Scoped secrets'].map((x) => (
                  <p key={x} className="flex items-center gap-1.5 rounded bg-white px-2 py-1 text-[10.5px] text-muted-foreground shadow-xs">
                    <Check className="size-3 text-success" aria-hidden />
                    {x}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
          <span className="flex items-center gap-2 text-muted-foreground">
            <LayoutDashboard className="size-3.5 text-[#1652f0]" aria-hidden />
            Shared workspace state between customers
          </span>
          <span className="font-medium text-[#0b1f33]">None</span>
        </div>
      </div>
    </div>
  )
}

const CHAT_SOURCES = [
  { n: 1, domain: 'stripe.com', title: 'Pricing & Fees' },
  { n: 2, domain: 'adyen.com', title: 'Adyen pricing' },
  { n: 3, domain: 'docs.stripe.com', title: 'Payouts' },
]

export function FreeChatMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-lg', className)}>
      <WindowBar title="Free Chat" icon={Search} right={<StatusPill tone="done">Live web search</StatusPill>} />
      <div className="space-y-3 p-4">
        <div className="flex justify-end">
          <p className="max-w-[85%] rounded-lg rounded-tr-sm bg-[#1652f0] px-3 py-2 text-sm text-white">
            What are Stripe’s standard US card fees?
          </p>
        </div>
        <div className="flex gap-2 overflow-hidden">
          {CHAT_SOURCES.map((s) => (
            <div key={s.n} className="min-w-0 flex-1 rounded-lg border border-border bg-[#f8fafd] px-2.5 py-2">
              <p className="truncate text-[11px] font-medium">{s.title}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <span className="grid size-3.5 place-items-center rounded-full bg-[#eaf1ff] text-[9px] font-semibold text-[#0f3fc4]">
                  {s.n}
                </span>
                <span className="truncate">{s.domain}</span>
              </p>
            </div>
          ))}
        </div>
        <p className="text-sm leading-relaxed text-foreground">
          Stripe’s standard US online card rate is 2.9% + 30¢ per successful charge
          <sup className="ml-0.5 rounded bg-[#eaf1ff] px-1 text-[10px] font-semibold text-[#0f3fc4]">1</sup>, with custom
          pricing for large volumes
          <sup className="ml-0.5 rounded bg-[#eaf1ff] px-1 text-[10px] font-semibold text-[#0f3fc4]">1</sup>.
        </p>
      </div>
    </div>
  )
}
