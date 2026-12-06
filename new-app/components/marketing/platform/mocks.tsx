import {
  Bot,
  CalendarCheck,
  Check,
  CircleDollarSign,
  Mail,
  MessageSquareText,
  Phone,
  PhoneIncoming,
  Search,
  Star,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../../../lib/utils'

/** Illustrative product UI built in HTML (no screenshots): sample names, no real customer data. */

const THREADS: { name: string; text: string; when: string; icon: LucideIcon; tag?: string; unread?: boolean }[] = [
  { name: 'Maria Lopez', text: 'Can you come Thursday morning instead?', when: '9:41', icon: MessageSquareText, tag: 'SMS', unread: true },
  { name: 'Call · (571) 555-0143', text: 'Receptionist booked a quote visit for Fri 10am', when: '9:32', icon: PhoneIncoming, tag: 'AI' },
  { name: 'Dev Patel', text: 'Invoice #1042 paid · $1,280.00', when: '9:10', icon: CircleDollarSign, tag: 'Paid' },
  { name: 'Hannah Cole', text: 'Left a 5-star review on Google', when: '8:57', icon: Star },
  { name: 'Northside Dental', text: 'Re: Estimate for the new break room', when: 'Mon', icon: Mail },
]

export function InboxMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-lg', className)}>
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-6 place-items-center rounded-md bg-accent text-accent-foreground">
            <MessageSquareText className="size-3.5" aria-hidden />
          </span>
          Inbox
        </div>
        <div className="flex h-7 items-center gap-1.5 rounded-md border border-border bg-muted px-2 text-xs text-muted-foreground">
          <Search className="size-3.5" aria-hidden />
          Search
        </div>
      </div>
      <ul className="divide-y divide-border">
        {THREADS.map((t) => (
          <li key={t.name} className="flex items-center gap-3 px-4 py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
              <t.icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className={cn('truncate text-sm', t.unread ? 'font-semibold' : 'font-medium')}>{t.name}</p>
                {t.tag ? (
                  <span className="rounded bg-accent px-1.5 py-px text-[10px] font-medium text-accent-foreground">{t.tag}</span>
                ) : null}
              </div>
              <p className="truncate text-xs text-muted-foreground">{t.text}</p>
            </div>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t.when}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ReceptionistMock({ className }: { className?: string }) {
  return (
    <div className={cn('w-72 rounded-xl border border-border bg-card p-4 shadow-lg', className)}>
      <div className="flex items-center gap-3">
        <span className="relative grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
          <Phone className="size-4" aria-hidden />
          <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-card bg-success" />
        </span>
        <div>
          <p className="text-sm font-medium">AI Receptionist</p>
          <p className="text-xs text-muted-foreground">On a call, 1:42</p>
        </div>
      </div>
      <div className="mt-3 flex h-8 items-end gap-[3px]" aria-hidden>
        {[30, 55, 40, 75, 50, 90, 65, 45, 80, 35, 60, 85, 50, 40, 70, 55, 30, 65, 45, 25].map((h, i) => (
          <span key={i} className="w-1.5 rounded-full bg-primary/70" style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs">
        <p className="flex items-center gap-2 text-muted-foreground">
          <Check className="size-3.5 text-success" aria-hidden /> Got name and address
        </p>
        <p className="flex items-center gap-2 text-muted-foreground">
          <CalendarCheck className="size-3.5 text-success" aria-hidden /> Booked Fri 10:00 AM
        </p>
      </div>
    </div>
  )
}

const JOBS: { when: string; what: string; on: boolean }[] = [
  { when: 'Daily at 6 PM', what: 'Text tomorrow’s customers a reminder with the arrival window', on: true },
  { when: 'After a job is paid', what: 'Ask for a Google review two hours later', on: true },
  { when: 'Missed call', what: 'Text back within a minute and offer times', on: true },
  { when: '3 days after an estimate', what: 'Follow up if it hasn’t been approved', on: false },
]

export function AutomationsMock({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-card shadow-md', className)}>
      <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-medium">
        <Bot className="size-4 text-primary" aria-hidden />
        Set up by your agent
      </div>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b border-border">
            <th className="px-4 py-2 font-medium">When</th>
            <th className="px-4 py-2 font-medium">What happens</th>
            <th className="px-4 py-2 text-right font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {JOBS.map((j) => (
            <tr key={j.what}>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{j.when}</td>
              <td className="px-4 py-3">{j.what}</td>
              <td className="px-4 py-3 text-right">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                    j.on ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground',
                  )}
                >
                  <span className={cn('size-1.5 rounded-full', j.on ? 'bg-success' : 'bg-muted-foreground/50')} />
                  {j.on ? 'Active' : 'Paused'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
