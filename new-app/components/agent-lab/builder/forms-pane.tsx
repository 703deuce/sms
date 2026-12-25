'use client'
import { HarborPulseDot } from './harbor-ui'

import { useCallback, useEffect, useState } from 'react'
import { Inbox, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * LC13 (Tony's plumbing test): the booking form posted to /api/agent-lab/forms/<app> on the site's own address and got 404, so
 * nothing was recorded. The preview gateway now stores each submission in the project (forms/<app>.jsonl) and this tab lists them,
 * newest first. It loads when opened and again when a 'forms' event arrives on the chat's live stream (no polling).
 */
type Entry = { id: string; t: number; page: string | null; fields: Record<string, string> }
export type FormApp = { app: string; count: number; entries: Entry[] }

/** Total submissions across apps (pure). */
export const formsTotal = (apps: readonly FormApp[] | null) => (apps ?? []).reduce((n, a) => n + (a.count || 0), 0)

export function FormsPane({ chat, signal, onData }: { chat: string; signal: number; onData?: (apps: FormApp[]) => void }) {
  const [apps, setApps] = useState<FormApp[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await fetch(`/api/agent-lab/builder/forms?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      const d = (await r.json().catch(() => ({}))) as { apps?: FormApp[]; error?: string }
      if (!r.ok) throw new Error(d.error || 'Could not load the submissions')
      setApps(d.apps ?? [])
      onData?.(d.apps ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [chat, onData])
  useEffect(() => {
    void load()
  }, [load, signal])
  const total = formsTotal(apps)
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3 p-4 text-sm" data-builder="forms">
      <div className="flex items-center gap-2">
        <Inbox className="size-4 text-muted-foreground" />
        <span className="font-medium">Form submissions</span>
        <span className="text-xs text-muted-foreground">{apps ? `${total} in total` : ''}</span>
        <Button type="button" variant="ghost" size="icon" className="ml-auto size-7" aria-label="Refresh" onClick={() => void load()} disabled={busy && apps === null}>
          {busy ? <HarborPulseDot /> : <RefreshCw className="size-3.5" />}
        </Button>
      </div>
      <p className="-mt-1.5 text-xs text-muted-foreground" data-builder="forms-teach">
        Messages sent from your site&apos;s forms{apps ? ` · ${total} submission${total === 1 ? '' : 's'}` : ''}
      </p>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {apps && !total ? (
        <p className="text-muted-foreground" data-forms-empty>
          Nothing yet. When a visitor sends a form on your site (contact, quote, booking), it shows up here right away.
        </p>
      ) : null}
      {(apps ?? []).filter((a) => a.entries.length).map((a) => (
        <section key={a.app} className="flex flex-col gap-2" data-forms-app={a.app}>
          {(apps ?? []).length > 1 ? <h3 className="text-xs font-medium text-muted-foreground">{a.app} · {a.count}</h3> : null}
          {a.entries.map((e) => (
            <article key={e.id || e.t} className="rounded-lg border border-border bg-background p-3" data-forms-entry={e.id}>
              <div className="mb-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>{new Date(e.t * 1000).toLocaleString()}</span>
                {e.page && e.page !== '/' ? <span className="truncate">from {e.page}</span> : null}
              </div>
              <dl className="grid grid-cols-[minmax(5rem,auto)_1fr] gap-x-3 gap-y-0.5 text-xs">
                {Object.entries(e.fields).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="whitespace-pre-wrap break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </section>
      ))}
    </div>
  )
}
