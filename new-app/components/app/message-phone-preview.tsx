'use client'

import { BatteryFull, Link2, Plus, Signal, UserRound, Wifi } from 'lucide-react'

/**
 * Live phone preview of a text message, as the customer receives it.
 * Shared by the SMS campaign composer (and its review step); the automations
 * builder's message steps can adopt it too — pass the rendered message text,
 * any attached image preview URLs, the sender label and an optional stamp.
 * The product is the picture (DESIGN-RULES S7); the page's one Harbor gradient
 * sits behind the phone as light (S2); it floats, so it gets the long navy
 * shadow (S5).
 */
export function MessagePhonePreview({
  fromLabel,
  text,
  media = [],
  stamp,
  testId = 'message-phone-preview',
}: {
  fromLabel: string | null
  text: string
  media?: string[]
  /** e.g. "Dec 12, 10:00 AM EST". Defaults to today, now. */
  stamp?: string
  testId?: string
}) {
  const shown = stamp ?? 'Today ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const linked = text.split(/(transovo\.ai\/l\/\S+)/g)
  return (
    <div className="relative mx-auto w-full max-w-[300px]" data-testid={testId}>
      <div aria-hidden className="pointer-events-none absolute -inset-x-10 top-10 bottom-6 rotate-[-8deg] rounded-full bg-brand-gradient opacity-[0.22] blur-3xl" />
      <div className="relative rounded-[2.8rem] bg-foreground p-[9px] shadow-lg ring-1 ring-foreground/10">
        <div className="relative flex h-[540px] flex-col overflow-hidden rounded-[2.3rem] bg-card">
          <div aria-hidden className="absolute top-2.5 left-1/2 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-foreground" />
          <div className="flex items-center justify-between px-7 pt-3.5 text-[12px] font-semibold text-foreground">
            <span>9:41</span>
            <span className="flex items-center gap-1"><Signal className="size-3.5" /><Wifi className="size-3.5" /><BatteryFull className="size-4" /></span>
          </div>
          <div className="mt-5 flex flex-col items-center border-b border-border/70 pb-2.5">
            <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><UserRound className="size-5" /></span>
            <span className="mt-1 text-[11px] text-foreground tabular-nums">{fromLabel || 'Your number'}</span>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-3">
            <p className="mb-2 text-center text-[10px] text-muted-foreground">Text Message · {shown}</p>
            {media.map((m) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={m} src={m} alt="" className="mb-1 max-h-44 w-[78%] rounded-[1.1rem] object-cover" />
            ))}
            {text.trim() ? (
              <div className="w-fit max-w-[82%] rounded-[1.15rem] rounded-bl-[0.35rem] bg-muted px-3 py-2 text-[13px] leading-snug whitespace-pre-wrap text-foreground">
                {linked.map((part, i) => (/^transovo\.ai\/l\//.test(part) ? <span key={i} className="text-primary underline underline-offset-2">{part}</span> : part))}
              </div>
            ) : (
              <div className="h-9 w-40 rounded-[1.15rem] bg-muted/70" aria-label="Empty message" />
            )}
          </div>
          <div className="flex items-center gap-2 px-3 pt-1 pb-5">
            <span className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground"><Plus className="size-3.5" /></span>
            <span className="flex h-8 flex-1 items-center rounded-full border border-border px-3 text-[12px] text-muted-foreground">Text Message</span>
          </div>
        </div>
      </div>
      <p className="relative mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><Link2 className="size-3" /> Preview for one person; names fill in per recipient.</p>
    </div>
  )
}
