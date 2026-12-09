'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Bot, ExternalLink, History, Mic, PhoneOutgoing, RefreshCw, Sparkles, Voicemail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ct, recordingUrl, useCt } from '@/lib/calltrack/client'
import type { AskQuestion, CallAnswer, CallDetail, CallRevenue, CallRow, ScreenPop, Tag, Touch } from '@/lib/calltrack/types'
import { LEAD_STATUS, STATUS_LABEL, callTitle, channelLabel, dur, money, phoneFmt, whenFull } from '@/lib/calltrack/format'
import { gbUrl } from '@/components/agent-lab/ops/gb14'
import { cn } from '@/lib/utils'
import { CallPlayer } from './call-player'
import { ChannelChip, Chip, ErrorLine, Segmented, inputCls, statusTone, textareaCls } from './ct-ui'

type Verdict = 'lead' | 'not' | 'spam' | 'none'
const verdictOf = (c: CallRow): Verdict => (c.qualified === true ? 'lead' : c.qualified === false ? ((c.tags ?? []).includes('Spam') ? 'spam' : 'not') : 'none')

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-border/70 px-5 py-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  const t = terms.filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!t.length) return <>{text}</>
  const re = new RegExp(`(${t.join('|')})`, 'gi')
  return (
    <>
      {text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-primary/10 px-0.5 text-foreground">{part}</mark> : <span key={i}>{part}</span>))}
    </>
  )
}

function ScoreBars({ d }: { d: NonNullable<CallDetail['score_detail']> }) {
  const parts: [string, number][] = [['Need', d.need], ['Fit', d.fit], ['Urgency', d.urgency], ['Interest', d.interest]]
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
      {parts.map(([k, v]) => (
        <div key={k}>
          <div className="flex justify-between text-xs"><span className="text-muted-foreground">{k}</span><span className="font-medium tabular">{v}/25</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (v / 25) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  )
}

function Touchline({ label, t, last }: { label: string; t?: Touch; last?: boolean }) {
  if (!t) return null
  const bits = [t.source && t.source !== t.channel ? t.source : null, t.campaign, t.keyword && `“${t.keyword}”`, t.landing_page].filter(Boolean)
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      <span className="relative flex w-3 shrink-0 justify-center">
        <span className="mt-1.5 size-2 rounded-full bg-primary" />
        {!last && <span className="absolute top-4 bottom-[-0.25rem] w-px bg-border" />}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}{t.channel ? ` · ${channelLabel(t.channel)}` : ''}</p>
        <p className="truncate text-xs text-muted-foreground">{bits.join(' · ') || 'No details'}</p>
        {t.at && <p className="text-xs text-muted-foreground">{whenFull(t.at)}</p>}
      </div>
    </li>
  )
}

/** What the person answering sees before they pick up: the caller's web journey and history. */
function ScreenPopSection({ id }: { id: string }) {
  const { data } = useCt<ScreenPop>(`calls/${id}/screen-pop`, ['call', 'question'])
  if (!data) return null
  const j = data.journey
  const prof = data.caller_profile
  return (
    <Section title="Screen pop — before you answer">
      {j ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Came from</dt><dd className="mt-0.5">{channelLabel(j.channel ?? undefined)}{j.campaign ? ` · ${j.campaign}` : ''}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Keyword</dt><dd className="mt-0.5 truncate">{j.keyword || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Landed on</dt><dd className="mt-0.5 truncate">{j.landing_page || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Pages viewed</dt><dd className="mt-0.5 tabular">{j.pages_viewed ?? '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Ad clicked</dt><dd className="mt-0.5">{j.gclid ? 'Google ad' : j.fbclid ? 'Meta ad' : j.referrer ? j.referrer : 'None recorded'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">First visit</dt><dd className="mt-0.5">{j.first_seen_at ? whenFull(j.first_seen_at) : '–'}</dd></div>
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">No website visit is tied to this call — it came straight to the number.</p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {prof ? <>This caller has called {prof.calls ?? 0} time{(prof.calls ?? 0) === 1 ? '' : 's'}{prof.qualified ? ', and qualified before' : ''}{prof.lead_band ? ` · ${prof.lead_band}` : ''}.</> : 'First time this number has called.'}
      </p>
    </Section>
  )
}

/** Ask the AI anything about this call; answers are stored on the call and filterable in the call list. */
// CT-13: Ask AI answers from the transcript. With no transcript the service refuses (400) and the reason only flashed
// in a toast, so the tester saw nothing. Without a transcript the box and suggestions are disabled with the reason shown.
function AskAiSection({ id, initial, hasTranscript }: { id: string; initial: CallAnswer[]; hasTranscript: boolean }) {
  const [answers, setAnswers] = useState<CallAnswer[]>(initial)
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [askErr, setAskErr] = useState<string | null>(null)
  const standing = useCt<{ items: AskQuestion[] }>('questions', ['question'])
  useEffect(() => setAnswers(initial), [initial])
  async function ask(qtext: string) {
    const text = qtext.trim()
    if (!text || busy || !hasTranscript) return
    setBusy(true)
    setAskErr(null)
    try {
      const r = await ct<CallAnswer>(`calls/${id}/ask`, { method: 'POST', body: { question: text } })
      setAnswers((cur) => [...cur.filter((a) => a.question !== r.question), r])
      setQuestion('')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not answer that'
      toast.error(msg)
      setAskErr(msg)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Ask AI about this call">
      {!hasTranscript && (
        <p className="mb-2 text-sm text-muted-foreground" data-testid="ask-ai-no-transcript">This call has no transcript, so there is nothing for the AI to answer from. Ask AI works once a call has a transcript.</p>
      )}
      {answers.length > 0 ? (
        <dl className="flex flex-col gap-3">
          {answers.map((a) => (
            <div key={a.question}>
              <dt className="text-sm font-medium">{a.question}</dt>
              <dd className="mt-0.5 text-sm text-muted-foreground">{a.answer}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">No questions asked yet. The AI answers from the transcript — for example, “Was an appointment booked?”</p>
      )}
      {(standing.data?.items ?? []).filter((q) => q.active && !answers.some((a) => a.question === q.question)).length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(standing.data?.items ?? []).filter((q) => q.active && !answers.some((a) => a.question === q.question)).map((q) => (
            <button key={q.id} type="button" disabled={busy || !hasTranscript} onClick={() => void ask(q.question)} className="h-7 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50 max-md:min-h-9">{q.question}</button>
          ))}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <input value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void ask(question)} placeholder="Ask about this call…" aria-label="Ask AI about this call" className={inputCls} disabled={!hasTranscript} />
        <Button type="button" disabled={busy || !question.trim() || !hasTranscript} onClick={() => void ask(question)}>{busy ? 'Asking…' : 'Ask'}</Button>
      </div>
      {askErr && <p role="alert" className="mt-2 text-sm text-destructive">{askErr}</p>}
    </Section>
  )
}

function TrackedBody({ id, tags, onChanged }: { id: string; tags: Tag[]; onChanged: () => void }) {
  const { data: c, error, reload, setData } = useCt<CallDetail>(`calls/${id}`, ['call', 'conversion', 'revenue'])
  const [notes, setNotes] = useState('')
  const [value, setValue] = useState('')
  const [revBusy, setRevBusy] = useState(false)
  useEffect(() => {
    setNotes(c?.notes ?? '')
    setValue(c?.value_cents != null ? String(c.value_cents / 100) : '')
  }, [c?.id, c?.notes, c?.value_cents])
  if (error) return <div className="p-5"><ErrorLine error={error} /></div>
  if (!c) return <div className="p-5"><div className="skeleton-shimmer h-40 rounded-lg" /></div>

  async function patch(body: Record<string, unknown>, msg?: string) {
    try {
      const d = await ct<CallDetail>(`calls/${id}`, { method: 'PATCH', body })
      setData((cur) => (cur ? { ...cur, ...d } : d))
      if (msg) toast.success(msg)
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  const v = verdictOf(c)
  const terms = c.highlights ?? []
  const a = c.attribution
  const chosen = new Set(c.tags ?? [])
  return (
    <div>
      {c.has_recording && (
        <div className="px-5 pb-4"><CallPlayer src={recordingUrl(c.id)} duration={c.duration_s} /></div>
      )}
      <Section
        title="Lead"
        aside={c.qualified_by ? <span className="text-xs text-muted-foreground">Set by {c.qualified_by === 'user' ? 'you' : c.qualified_by}</span> : undefined}
      >
        <Segmented<Verdict>
          label="Qualification"
          value={v}
          onChange={(x) => {
            if (x === 'lead') void patch({ qualified: true, remove_tag: 'Spam' }, 'Marked as a lead')
            else if (x === 'not') void patch({ qualified: false, remove_tag: 'Spam' }, 'Marked as not a lead')
            else if (x === 'spam') void patch({ qualified: false, add_tag: 'Spam' }, 'Marked as spam')
            else void patch({ qualified: null }, 'Cleared')
          }}
          options={[{ value: 'lead', label: 'Lead' }, { value: 'not', label: 'Not a lead' }, { value: 'spam', label: 'Spam' }]}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Value</span>
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => {
                const n = value.trim() === '' ? null : Number(value.replace(/[$,]/g, ''))
                if (n !== null && !Number.isFinite(n)) return
                if ((n === null ? null : Math.round(n * 100)) !== (c.value_cents ?? null)) void patch(n === null ? { value_cents: null } : { value: n }, 'Value saved')
              }}
              placeholder="$0"
              className={inputCls}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Follow-up</span>
            <select value={c.lead_status ?? ''} onChange={(e) => void patch({ lead_status: e.target.value || null })} className={inputCls}>
              <option value="">No status</option>
              {Object.entries(LEAD_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const on = chosen.has(t.name)
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => void patch(on ? { remove_tag: t.name } : { add_tag: t.name })}
                  className={cn('h-7 rounded-md border px-2.5 text-xs font-medium transition-colors max-md:min-h-9', on ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted')}
                >
                  {t.name}
                </button>
              )
            })}
          </div>
        </div>
        <label className="mt-4 flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (c.notes ?? '') && void patch({ notes }, 'Notes saved')} placeholder="Anything the team should know" className={textareaCls} />
        </label>
      </Section>

      <Section
        title="Revenue"
        aside={
          <button
            type="button"
            disabled={revBusy}
            onClick={() => {
              setRevBusy(true)
              void ct<CallRevenue>(`calls/${id}/revenue/refresh`, { method: 'POST', body: {} })
                .then((d) => { setData((cur) => (cur ? { ...cur, revenue: d, value_cents: d.value_cents ?? cur.value_cents } : cur)); toast.success('Revenue refreshed from billing'); onChanged() })
                .catch((e) => toast.error(e instanceof Error ? e.message : 'Could not refresh revenue'))
                .finally(() => setRevBusy(false))
            }}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50 max-md:min-h-11"
          >
            <RefreshCw className="size-3.5" /> {revBusy ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      >
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Quoted</dt><dd className="mt-0.5 font-semibold tabular">{money(c.revenue?.estimate_value_cents ?? null)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Invoiced</dt><dd className="mt-0.5 font-semibold tabular">{money(c.revenue?.invoiced_value_cents ?? null)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Paid</dt><dd className="mt-0.5 font-semibold tabular">{money(c.revenue?.paid_value_cents ?? null)}</dd></div>
        </dl>
        {(c.revenue?.links ?? []).length > 0 ? (
          <ul className="mt-3 flex flex-col gap-2">
            {c.revenue!.links.map((l) => (
              <li key={`${l.kind}-${l.ref_id}`} className="flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {l.kind === 'estimate' ? 'Estimate' : 'Invoice'} {l.number}
                  <span className="text-muted-foreground"> · {l.status}{l.counted ? '' : ' · not counted'}</span>
                </span>
                <span className="shrink-0 tabular">{money(l.total_cents)}</span>
                {l.kind === 'invoice' && l.paid_cents > 0 && <span className="shrink-0 text-xs text-muted-foreground">paid {money(l.paid_cents)}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No estimate or invoice tied to this caller yet. Quoted and paid values appear here once billing has them — refresh to check now.</p>
        )}
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Totals come from billing — the estimate total is the quote value, the invoice-paid total is the sales value. Never guessed.
          {c.revenue?.revenue_updated_at ? ` Last checked ${whenFull(c.revenue.revenue_updated_at)}.` : ' Not checked yet.'}
        </p>
      </Section>

      <Section
        title="Summary"
        aside={
          <button type="button" onClick={() => void ct<{ transcript_missing?: boolean }>(`calls/${id}/analyze`, { method: 'POST' }).then((d) => { if (d?.transcript_missing) toast.info('No transcript yet — the recording has not been transcribed'); else { toast.success('Summary refreshed'); void reload() } }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not analyze'))} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground max-md:min-h-11">
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        }
      >
        <p className="text-sm leading-relaxed">{c.summary || (c.voicemail ? 'Voicemail left. No summary yet.' : 'No summary yet.')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {c.sentiment && <Chip tone={c.sentiment === 'positive' ? 'success' : c.sentiment === 'negative' ? 'danger' : 'neutral'}>{c.sentiment}</Chip>}
          {c.summary_by && <span className="inline-flex items-center gap-1"><Sparkles className="size-3" />{c.summary_by === 'ai' ? 'Written by AI' : c.summary_by === 'excerpt' ? 'Quoted from the call' : c.summary_by === 'rules' ? 'Auto summary' : `Edited by ${c.summary_by}`}</span>}
        </div>
        {c.score_detail ? (
          <div className="mt-4 rounded-lg bg-muted/40 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-muted-foreground">Lead score</span>
              <span className="text-sm font-semibold tabular">{c.score_detail.total}<span className="font-normal text-muted-foreground"> · {c.score_detail.band}</span></span>
            </div>
            <ScoreBars d={c.score_detail} />
          </div>
        ) : c.lead_score != null ? (
          <div className="mt-4 rounded-lg bg-muted/40 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-muted-foreground">Lead score</span>
              <span className="text-sm font-semibold tabular">{c.lead_score}{c.lead_band ? <span className="font-normal text-muted-foreground"> · {c.lead_band}</span> : null}</span>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-lg bg-muted/40 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-muted-foreground">Lead score</span>
              <span className="text-sm font-semibold tabular">UNSCORED</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {!(c.transcript || (c.segments ?? []).length)
                ? c.voicemail
                  ? 'No transcript — the recording has no speech to score.'
                  : 'No transcript yet — nothing to score.'
                : 'Not scored yet — the AI analysis did not produce a score.'}
            </p>
          </div>
        )}
      </Section>

      <Section title="Transcript">
        {(c.segments ?? []).length === 0 ? (
          c.transcript ? (
            <div>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.transcript}</p>
              <p className="mt-2 text-xs text-muted-foreground">Transcript without speaker labels — live transcription didn't capture this call.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{c.voicemail ? 'Voicemail transcripts appear here when the caller leaves a message.' : 'No transcript for this call.'}</p>
          )
        ) : (
          <ol className="flex flex-col gap-3">
            {c.segments.map((s, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-3 text-sm">
                <span className={cn('pt-0.5 text-xs font-medium', s.track === 'inbound' ? 'text-foreground' : 'text-muted-foreground')}>{s.track === 'inbound' ? 'Caller' : 'Business'}</span>
                <p className="leading-relaxed"><Highlighted text={s.text} terms={terms} /></p>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="Where it came from">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Source</dt><dd className="mt-0.5"><ChannelChip channel={c.channel} label={c.source_label} /></dd></div>
          <div><dt className="text-xs text-muted-foreground">Number dialed</dt><dd className="mt-0.5 tabular">{phoneFmt(c.called)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Campaign</dt><dd className="mt-0.5 truncate">{c.campaign || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Keyword</dt><dd className="mt-0.5 truncate">{c.keyword || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Landing page</dt><dd className="mt-0.5 truncate">{c.landing_page || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Click id</dt><dd className="mt-0.5">{c.gclid ? 'Google click id' : c.fbclid ? 'Meta click id' : 'None'}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {c.attributed_by === 'lease'
            ? `This visitor was holding ${phoneFmt(c.called)} when they called, so the call counts for their visit.`
            : c.attributed_by === 'static'
              ? `Every call to ${phoneFmt(c.called)} counts as ${c.source_name ?? 'this source'}.`
              : 'No matching website visit was found, so this call is not tied to a visitor.'}
        </p>
        {(a?.first_touch || a?.last_touch) && (
          <ol className="mt-4">
            <Touchline label="First visit" t={a.first_touch} />
            {a.last_touch && JSON.stringify(a.last_touch) !== JSON.stringify(a.first_touch) && <Touchline label="Last visit" t={a.last_touch} />}
            <li className="relative flex gap-3">
              <span className="flex w-3 shrink-0 justify-center"><span className="mt-1.5 size-2 rounded-full bg-foreground" /></span>
              <div><p className="text-sm font-medium">Called {phoneFmt(c.called)}</p><p className="text-xs text-muted-foreground">{whenFull(c.started_at)}</p></div>
            </li>
          </ol>
        )}
      </Section>

      <ScreenPopSection id={id} />

      <AskAiSection id={id} initial={c.answers ?? []} hasTranscript={Boolean(c.transcript || (c.segments ?? []).length)} />

      {(c.status === 'missed' || c.voicemail) && (
        <Section title="Missed-call text back">
          {c.textback ? (
            <p className="text-sm">
              {c.textback.status === 'dry_run' ? 'Dry run recorded' : c.textback.status === 'sent' ? 'Text sent' : `Text ${c.textback.status}`} to {phoneFmt(c.textback.to_phone)}
              <span className="text-muted-foreground"> · {whenFull(c.textback.created_at)}</span>
              <span className="mt-1 block text-muted-foreground">“{c.textback.body}”</span>
              {c.textback.error && <span className="mt-1 block text-xs text-destructive">{c.textback.error}</span>}
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">No text back yet for this call.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void ct(`calls/${id}/textback`, { method: 'POST', body: {} }).then(() => { toast.success('Text back recorded'); void reload() }).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not text back'))}
              >
                Text back now
              </Button>
            </div>
          )}
        </Section>
      )}

      {(c.conversions ?? []).length > 0 && (
        <Section title="Ad conversions">
          <ul className="flex flex-col gap-2">
            {(c.conversions as unknown as { id: string; provider: string; kind: string; status: string; error?: string }[]).map((x) => (
              <li key={x.id} className="flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1">
                  {x.provider === 'google_ads' ? 'Google Ads' : 'Meta'} <span className="text-muted-foreground">· {x.kind}</span>
                  {x.error && <span className="block truncate text-xs text-destructive">{x.error}</span>}
                </span>
                <Chip tone={statusTone(x.status)}>{x.status.replaceAll('_', ' ')}</Chip>
                {x.status === 'failed' && (
                  <button type="button" className="text-xs text-primary max-md:min-h-11" onClick={() => void ct(`conversions/${x.id}/retry`, { method: 'POST' }).then(() => toast.success('Queued again')).catch((e) => toast.error(e instanceof Error ? e.message : 'Could not retry'))}>Retry</button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {((c.other_calls ?? []).length > 0 || (c.forms ?? []).length > 0) && (
        <Section title={`${phoneFmt(c.caller)} history`}>
          <ul className="flex flex-col gap-2 text-sm">
            {(c.other_calls ?? []).map((o) => (
              <li key={o.id} className="flex items-center gap-3">
                <Link href={`?call=${o.id}`} className="min-w-0 flex-1 truncate hover:text-primary">{whenFull(o.started_at)} <span className="text-muted-foreground">· {o.source_label}</span></Link>
                <span className="text-xs text-muted-foreground tabular">{dur(o.duration_s)}</span>
                <Chip tone={statusTone(o.status)}>{STATUS_LABEL[o.status] ?? o.status}</Chip>
              </li>
            ))}
            {(c.forms ?? []).map((f) => (
              <li key={f.id} className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate">{whenFull(f.created_at)} <span className="text-muted-foreground">· Form: {f.form_name || f.page}</span></span></li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

type Plain = { segments?: { text: string; track: string }[]; transcript?: string | null; message?: string | null; summary?: string | null; outcome?: string; goal?: string | null; status?: string | null; lead_score?: number | null; lead_band?: string | null; qualified?: boolean | null; qualified_by?: string | null; sentiment?: string | null; unscored_reason?: string | null; score_detail?: CallDetail['score_detail'] }

function OtherBody({ row, onChanged }: { row: CallRow; onChanged?: () => void }) {
  const [d, setD] = useState<Plain | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [scoring, setScoring] = useState(false)
  useEffect(() => {
    let off = false
    setD(null)
    setErr(null)
    const url = row.origin === 'agent' ? gbUrl(`calls/${encodeURIComponent(row.id)}`) : `/api/agent-lab/ct/calls/${encodeURIComponent(row.id)}`
    void fetch(url, { cache: 'no-store' })
      .then(async (r) => ((await r.json().catch(() => ({}))) as Plain & { error?: string }))
      .then((j) => !off && setD(j))
      .catch(() => !off && setErr('Could not load this call'))
    return () => {
      off = true
    }
  }, [row.id, row.origin])
  const full = { ...row, ...(d ?? {}) } as CallRow & Plain
  async function scoreNow() {
    setScoring(true)
    try {
      const r = await ct<{ unscored?: boolean; reason?: string }>(`calls/${row.id}/analyze`, { method: 'POST' })
      if (r?.unscored) toast.message(r.reason ?? 'This call stays UNSCORED')
      else toast.success('Call scored')
      const j = await fetch(`/api/agent-lab/ct/calls/${encodeURIComponent(row.id)}`, { cache: 'no-store' }).then(async (x) => ((await x.json().catch(() => ({}))) as Plain))
      setD(j)
      onChanged?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not score this call')
    } finally {
      setScoring(false)
    }
  }
  return (
    <div>
      {full.has_recording && row.origin === 'receptionist' && <div className="px-5 pb-4"><CallPlayer src={recordingUrl(row.id)} duration={row.duration_s} /></div>}
      {row.origin === 'receptionist' && (
        <Section
          title="Lead score"
          aside={
            <button type="button" disabled={scoring} onClick={() => void scoreNow()} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground max-md:min-h-11 disabled:opacity-50">
              <RefreshCw className="size-3.5" /> {full.lead_score != null ? 'Re-score' : 'Score this call'}
            </button>
          }
        >
          {full.lead_score != null && full.score_detail ? (
            <div className="rounded-lg bg-muted/40 p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-muted-foreground">Lead score{full.qualified === true ? ' · Qualified' : full.qualified === false ? ' · Not a lead' : ''}</span>
                <span className="text-sm font-semibold tabular">{full.score_detail.total}<span className="font-normal text-muted-foreground"> · {full.score_detail.band}</span></span>
              </div>
              <ScoreBars d={full.score_detail} />
              {full.sentiment && <p className="mt-2 text-xs text-muted-foreground">Sentiment: {full.sentiment}</p>}
            </div>
          ) : full.lead_score != null ? (
            <div className="rounded-lg bg-muted/40 p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-muted-foreground">Lead score{full.qualified === true ? ' · Qualified' : full.qualified === false ? ' · Not a lead' : ''}</span>
                <span className="text-sm font-semibold tabular">{full.lead_score}{full.lead_band ? <span className="font-normal text-muted-foreground"> · {full.lead_band}</span> : null}</span>
              </div>
              {full.sentiment && <p className="mt-2 text-xs text-muted-foreground">Sentiment: {full.sentiment}</p>}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">UNSCORED</span>{full.unscored_reason ? ` — ${full.unscored_reason}` : ''}</p>
          )}
        </Section>
      )}
      {(full.message || full.summary || full.goal) && (
        <Section title={row.origin === 'agent' ? 'What it was for' : 'Summary'}>
          {full.goal && <p className="mb-2 text-sm"><span className="text-muted-foreground">Goal · </span>{full.goal}</p>}
          {full.message && <blockquote className="mb-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm whitespace-pre-wrap">{full.message}</blockquote>}
          {full.summary && <p className="text-sm leading-relaxed">{full.summary}</p>}
          <p className="mt-2 text-xs text-muted-foreground">Lead score · {full.lead_score != null ? (
            <><span className="font-semibold text-foreground">{full.score_detail?.total ?? full.lead_score}</span>{(full.score_detail?.band ?? full.lead_band) ? ` · ${full.score_detail?.band ?? full.lead_band}` : ''}{full.qualified === true ? ' · Qualified' : full.qualified === false ? ' · Not a lead' : ''}</>
          ) : (
            <><span className="font-semibold text-foreground">UNSCORED</span>{row.origin === 'receptionist' ? (full.unscored_reason ? ` — ${full.unscored_reason}` : ' — not scored yet.') : ' — no score recorded for this call.'}</>
          )}</p>
          {row.origin === 'receptionist' && full.tracked_call_id && (
            <Link href={`?call=${full.tracked_call_id}`} className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary">See how this caller found you <ExternalLink className="size-3.5" /></Link>
          )}
        </Section>
      )}
      <Section title="Transcript">
        {err && <ErrorLine error={err} />}
        {full.segments && full.segments.length > 0 ? (
          <ol className="flex flex-col gap-3">
            {full.segments.map((s, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-3 text-sm">
                <span className="pt-0.5 text-xs font-medium text-muted-foreground">{s.track === 'inbound' ? 'Caller' : row.origin === 'agent' ? 'Agent' : 'Business'}</span>
                <p className="leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        ) : full.transcript ? (
          <pre className="max-h-96 overflow-auto font-sans text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">{full.transcript}</pre>
        ) : (
          <p className="text-sm text-muted-foreground">{d ? 'No transcript for this call.' : 'Loading…'}</p>
        )}
      </Section>
    </div>
  )
}

export function CallSheet({ row, tags, onClose, onChanged, onShowCaller }: { row: CallRow | null; tags: Tag[]; onClose: () => void; onChanged: () => void; onShowCaller?: (row: CallRow) => void }) {
  const open = !!row
  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[560px]">
        {row && (
          <>
            <div className="px-5 pt-5 pb-4">
              <SheetTitle className="pr-8 text-lg font-semibold">{callTitle(row)}</SheetTitle>
              <SheetDescription className="mt-1 text-sm text-muted-foreground tabular">
                {row.contact_name ? `${phoneFmt(row.caller)} · ` : ''}{whenFull(row.started_at)} · {dur(row.duration_s)}
              </SheetDescription>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {row.origin === 'tracked' && <ChannelChip channel={row.channel} label={row.source_label} />}
                {row.origin === 'receptionist' && <Chip tone="primary"><Bot className="size-3" />AI receptionist</Chip>}
                {row.origin === 'agent' && <Chip tone="primary"><PhoneOutgoing className="size-3" />Agent call</Chip>}
                <Chip tone={statusTone(row.status)}>{row.outcome && row.origin !== 'tracked' ? row.outcome : STATUS_LABEL[row.status] ?? row.status}</Chip>
                {row.first_time_caller && <Chip tone="primary">First-time caller</Chip>}
                {row.voicemail && <Chip><Voicemail className="size-3" />Voicemail</Chip>}
                {row.has_recording && <Chip><Mic className="size-3" />Recorded</Chip>}
                {row.paid_value_cents ? <Chip tone="success">Paid {money(row.paid_value_cents)}</Chip> : row.value_cents ? <Chip tone="success">{money(row.value_cents)}</Chip> : null}
              </div>
              {onShowCaller && row.caller && (
                <button
                  type="button"
                  onClick={() => onShowCaller(row)}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary max-md:min-h-11"
                >
                  <History className="size-4" /> See everything from this caller
                </button>
              )}
            </div>
            {row.origin === 'tracked' ? <TrackedBody id={row.id} tags={tags} onChanged={onChanged} /> : <OtherBody row={row} onChanged={onChanged} />}
            <div className="mt-auto border-t border-border/70 px-5 py-3">
              <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
