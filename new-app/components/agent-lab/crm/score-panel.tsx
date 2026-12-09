'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { CircleDollarSign, Flame, Mail, RefreshCw, ShoppingBag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crm } from '@/lib/customers/client'
import { money, relTime } from '@/lib/customers/format'
import type { Contact, ExternalHistory } from '@/lib/customers/types'
import { cn } from '@/lib/utils'
import { ScoreBadge, bandLabel } from './score'

/** Lead score on the contact record: number, band, plain-language reasons, next step, refresh. */
export function ScorePanel({ contact, onScored }: { contact: Contact; onScored: () => void }) {
  const [busy, setBusy] = useState(false)
  // CR-71: an unscored contact used to show only "Refresh"; the button now says what it does.
  const unscored = contact.score === null || contact.score === undefined
  const refresh = async () => {
    setBusy(true)
    try {
      await crm(`contacts/${contact.id}/score`, { method: 'POST', body: {} })
      toast.success(unscored ? 'Lead scored' : 'Lead score refreshed')
      onScored()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not score this lead')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="relative overflow-hidden rounded-card border border-border bg-card p-4">
      <span aria-hidden className="absolute inset-x-0 top-0 h-px bg-brand-gradient" />
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
          <Flame className="size-4 text-primary" />
          Lead score
        </p>
        <Button variant={unscored ? 'outline' : 'ghost'} size="sm" onClick={() => void refresh()} disabled={busy} title={unscored ? 'Ask the AI to score this lead from its activity' : 'Ask the AI to score this lead again from its latest activity'} data-testid="score-lead">
          {unscored ? <Flame className={cn('size-3.5', busy && 'animate-pulse')} /> : <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />}
          {busy ? 'Scoring…' : unscored ? 'Score this lead' : 'Refresh'}
        </Button>
      </div>
      {contact.score === null || contact.score === undefined ? (
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
          Not scored yet. The AI reads this lead&apos;s replies, deal progress and recency and scores it 0–100 — no points table, no keywords.
        </p>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[2rem] font-light leading-none tabular-nums">{contact.score}</span>
            <span className="text-[12.5px] text-muted-foreground">
              / 100 · {bandLabel(contact.score_band)}
              {contact.scored_at ? <span className="block">scored {relTime(contact.scored_at)}</span> : null}
            </span>
            <ScoreBadge score={contact.score} band={contact.score_band} className="ml-auto" />
          </div>
          {contact.score_reasons?.length ? (
            <ul className="mt-3 space-y-1.5">
              {contact.score_reasons.map((r, i) => (
                <li key={i} className="text-[12.5px] leading-relaxed text-foreground/85">
                  {r}
                </li>
              ))}
            </ul>
          ) : null}
          {contact.score_next_step ? (
            <p className="mt-3 border-t border-border pt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Next step: </span>
              {contact.score_next_step}
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

/** Payment, order and email history for this contact, pulled live from the customer's
 * own connected apps (Stripe, Shopify, Gmail) through the broker. Loads on demand. */
export function ExternalPanel({ contact }: { contact: Contact }) {
  const [data, setData] = useState<ExternalHistory | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = async () => {
    if (!contact.email) return
    setLoading(true)
    setError(null)
    try {
      const d = await crm<ExternalHistory>(`contacts/${contact.id}/external`)
      setData(d)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load connected-app history')
    } finally {
      setLoading(false)
    }
  }
  if (!contact.email) return null
  const stripe = data?.sources.stripe
  const shopify = data?.sources.shopify
  const gmail = data?.sources.gmail
  return (
    <div className="mt-8">
      <div className="flex items-center justify-between">
        <h3 className="text-section-title font-semibold text-foreground">Connected apps</h3>
        {!data && !loading ? (
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            Show history
          </Button>
        ) : null}
      </div>
      {loading ? (
        <p className="mt-2 py-3 text-[13px] text-muted-foreground">Checking Stripe, Shopify and Gmail…</p>
      ) : error ? (
        <p className="mt-2 py-3 text-[13px] text-destructive">{error}</p>
      ) : data ? (
        <div className="mt-2 space-y-3">
          {data.note && !stripe && !shopify && !gmail ? <p className="py-3 text-[13px] text-muted-foreground">{data.note}</p> : null}
          <SourceRow
            icon={CircleDollarSign}
            label="Stripe"
            body={
              !stripe ? '—' : !stripe.ok ? stripe.error ?? 'Could not reach Stripe.' : !stripe.found ? 'No Stripe customer with this email.' : `${money(stripe.paid_cents ?? 0)} paid across ${stripe.charges ?? 0} charge${(stripe.charges ?? 0) === 1 ? '' : 's'}${stripe.last_charge_at ? ` · last ${relTime(stripe.last_charge_at)}` : ''}`
            }
          />
          <SourceRow
            icon={ShoppingBag}
            label="Shopify"
            body={
              !shopify ? '—' : !shopify.ok ? shopify.error ?? 'Could not reach Shopify.' : !shopify.found ? 'No Shopify customer with this email.' : `${money(shopify.total_cents ?? 0)} across ${shopify.orders ?? 0} order${(shopify.orders ?? 0) === 1 ? '' : 's'}${shopify.last_order_at ? ` · last ${relTime(shopify.last_order_at)}` : ''}`
            }
          />
          <SourceRow
            icon={Mail}
            label="Gmail"
            body={
              !gmail ? '—' : !gmail.ok ? gmail.error ?? 'Could not reach Gmail.' : !gmail.found ? 'No emails with this contact in Gmail.' : `${gmail.total_estimate ?? 0} email${(gmail.total_estimate ?? 0) === 1 ? '' : 's'} with this contact`
            }
          />
          {gmail?.ok && gmail.recent?.length ? (
            <ul className="space-y-2 border-t border-border pt-3">
              {gmail.recent.filter((m) => m.subject).map((m) => (
                <li key={m.id} className="text-[12.5px] leading-relaxed">
                  <span className="font-medium text-foreground/85">{m.subject}</span>
                  {m.date ? <span className="block text-[12px] text-muted-foreground">{m.date}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[12px] text-muted-foreground">From the customer&apos;s own connected Stripe, Shopify and Gmail accounts.</p>
        </div>
      ) : (
        <p className="mt-2 py-3 text-[13px] text-muted-foreground">Payment, order and email history lives in the connected apps — load it here instead of opening each one.</p>
      )}
    </div>
  )
}

function SourceRow({ icon: Icon, label, body }: { icon: typeof Mail; label: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5 text-[13px] leading-relaxed">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0">
        <span className="font-medium text-foreground">{label}: </span>
        <span className="text-foreground/85">{body}</span>
      </p>
    </div>
  )
}
