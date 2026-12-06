'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ct, useCt, useCtLive } from '@/lib/calltrack/client'
import type { Property, Source } from '@/lib/calltrack/types'
import { channelLabel, phoneFmt, relTime } from '@/lib/calltrack/format'
import { cn } from '@/lib/utils'
import { CtFrame } from './ct-frame'
import { Chip, CopyButton, ErrorLine, Field, Loading, Toggle, inputCls } from './ct-ui'

type Seen = { property_id: string; domain: string; landing_page: string; channel: string; mode: string; at: number }

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-card">
      <header className="flex items-center gap-3 border-b border-border/70 px-5 py-3.5">
        <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium', done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}>{done ? <Check className="size-3.5" /> : n}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
      </header>
      <div className="flex flex-col gap-4 px-5 py-5">{children}</div>
    </section>
  )
}

function NewProperty({ onCreated }: { onCreated: (p: Property) => void }) {
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  async function create() {
    setBusy(true)
    try {
      const p = await ct<Property>('properties', { method: 'POST', body: { name, domain, swap_numbers: number.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) } })
      toast.success('Website added')
      onCreated(p)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add the website')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Field label="Business or site name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Harbor Plumbing" className={inputCls} /></Field>
      <Field label="Website domain"><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="harborplumbing.com" className={inputCls} /></Field>
      <Field label="Number shown on your site" hint="The one we swap. Separate several with commas."><input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="(703) 555-0142" inputMode="tel" className={inputCls} /></Field>
      <div className="md:col-span-3"><Button onClick={() => void create()} disabled={!name.trim() || !domain.trim() || !number.trim() || busy}><Plus className="size-4" />Add website</Button></div>
    </div>
  )
}

export function InstallPage() {
  const props = useCt<{ items: Property[] }>('properties', ['property', 'seen'])
  const sources = useCt<{ items: Source[] }>('sources', ['source', 'number'])
  const [sel, setSel] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [seen, setSeen] = useState<Seen[]>([])
  const [swaps, setSwaps] = useState('')
  const items = props.data?.items ?? []
  const p = items.find((x) => x.id === sel) ?? items[0] ?? null
  useEffect(() => {
    if (p) setSwaps(p.swap_numbers.map(phoneFmt).join(', '))
  }, [p?.id, p?.swap_numbers])
  useCtLive((t, d) => {
    if (t === 'seen') setSeen((s) => [{ ...(d as Omit<Seen, 'at'>), at: Date.now() }, ...s].slice(0, 8))
  })
  const pool = p ? (sources.data?.items ?? []).find((s) => s.kind === 'pool' && s.property_id === p.id) : undefined
  const seenHere = p ? seen.filter((s) => s.property_id === p.id) : []
  const live = !!p?.first_seen_at || seenHere.length > 0
  async function patch(body: Record<string, unknown>, ok = 'Saved') {
    if (!p) return
    try {
      await ct(`properties/${p.id}`, { method: 'PATCH', body })
      toast.success(ok)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <CtFrame title="Install" subtitle="One line of code on your website swaps your phone number for each visitor, so every call has a source.">
      <div className="flex flex-col gap-6">
        <ErrorLine error={props.error} />
        {props.loading && !props.data ? (
          <Loading rows={3} />
        ) : (
          <>
            {items.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {items.map((x) => (
                  <button key={x.id} type="button" aria-pressed={x.id === p?.id} onClick={() => setSel(x.id)} className={cn('h-9 rounded-md border px-3 text-sm font-medium max-md:min-h-11', x.id === p?.id ? 'border-primary bg-primary/5' : 'border-border text-muted-foreground hover:bg-muted')}>{x.domain}</button>
                ))}
              </div>
            )}
            <Step n={1} done={!!p} title="Add your website">
              {p && !adding ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="text-sm text-muted-foreground">{p.domain} · swaps {p.swap_numbers.map(phoneFmt).join(', ') || 'no number yet'}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Plus className="size-4" />Add another site</Button>
                </div>
              ) : (
                <NewProperty onCreated={(x) => { setAdding(false); setSel(x.id) }} />
              )}
              {p && !adding && (
                <Field label="Numbers to swap on this site" hint="The number your visitors see today. We find it in every common format, in text and in tap-to-call links.">
                  <div className="flex gap-2">
                    <input value={swaps} onChange={(e) => setSwaps(e.target.value)} className={inputCls} inputMode="tel" />
                    <Button variant="outline" onClick={() => void patch({ swap_numbers: swaps.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) }, 'Numbers saved')}>Save</Button>
                  </div>
                </Field>
              )}
            </Step>

            {p && (
              <>
                <Step n={2} done={live} title="Paste this before the closing body tag on every page">
                  <pre className="rounded-lg bg-foreground/[0.04] p-4 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap" aria-label="Install snippet"><code>{p.snippet}</code></pre>
                  <div className="flex flex-wrap items-center gap-3">
                    <CopyButton text={p.snippet} label="Copy snippet" />
                    <span className="text-xs text-muted-foreground">Works in any site builder with a custom code box. It never blocks your page.</span>
                  </div>
                </Step>

                <Step n={3} done={live} title="Check it is working">
                  <div className="flex items-center gap-3">
                    <span className="relative flex size-2.5">
                      {!live && <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50" />}
                      <span className={cn('relative inline-flex size-2.5 rounded-full', live ? 'bg-success' : 'bg-primary')} />
                    </span>
                    <p className="text-sm">
                      {live ? `Seen on ${p.domain}${p.last_seen_at ? `, last ${relTime(p.last_seen_at)}` : ''}.` : `Waiting for the first visit to ${p.domain}. Open your site and this updates by itself.`}
                    </p>
                  </div>
                  <a href={`https://${p.domain}/?utm_source=google&utm_medium=cpc&utm_campaign=install-check&gclid=test-install-check`} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm text-primary">
                    Open my site as a paid visitor <ExternalLink className="size-3.5" />
                  </a>
                  {seenHere.length > 0 && (
                    <ul className="divide-y divide-border/70 rounded-lg border border-border">
                      {seenHere.map((s, i) => (
                        <li key={s.at + i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                          <span className="min-w-0 flex-1 truncate">{s.landing_page || '/'}</span>
                          <span className="text-muted-foreground">{channelLabel(s.channel)}</span>
                          <Chip tone={s.mode === 'pool' ? 'primary' : 'neutral'}>{s.mode === 'pool' ? 'Pool number' : 'Default number'}</Chip>
                        </li>
                      ))}
                    </ul>
                  )}
                </Step>

                <Step n={4} done={!!pool && pool.numbers.length >= 4} title="Give visitors their own numbers">
                  {pool ? (
                    <>
                      <p className="text-sm">
                        <span className="font-medium">{pool.name}</span> has {pool.numbers.length} number{pool.numbers.length === 1 ? '' : 's'}.
                        {pool.numbers.length < 4 ? ' Add at least 4 so two visitors rarely share a number.' : ' A good size for a small site.'}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">Size the pool to the most visitors you expect on your site at once. When it runs out, visitors see your default number and the call is still counted as unattributed.</p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Create a website pool on the Numbers tab to give each visitor a number. Until then calls to your swapped number are counted under its default source.</p>
                  )}
                  <div className="flex items-center justify-between gap-4 border-t border-border/70 pt-4">
                    <div><p className="text-sm font-medium">Capture website forms</p><p className="text-xs text-muted-foreground">Save form submissions with the visitor&apos;s source. Passwords and card fields are never read.</p></div>
                    <Toggle checked={p.forms_enabled} onChange={(v) => void patch({ forms_enabled: v })} label="Capture forms" />
                  </div>
                </Step>
              </>
            )}
          </>
        )}
      </div>
    </CtFrame>
  )
}
