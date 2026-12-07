'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Search, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SeoReport } from '@/lib/agent-lab/builder'

/**
 * Builder SEO screen: what Google and link previews (WhatsApp, iMessage, Slack, X, Facebook) read from the live site, checked by the
 * same seo kit the agent uses. It runs when the pane opens and again when the preview's version changes (the version arrives pushed
 * on the chat's live stream), never on a timer. "Ask the agent to fix these" sends the failed items as a normal customer request.
 */
export function SeoPane({ chat, app, version, running, onFix, onReport }: { chat: string; app: string | null; version: number | null; running: boolean; onFix: (text: string) => void; onReport?: (r: SeoReport) => void }) {
  const [report, setReport] = useState<SeoReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = useCallback(async () => {
    if (!app) return
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/agent-lab/builder/seo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, app }) })
      const d = (await r.json().catch(() => ({}))) as Partial<SeoReport> & { error?: string }
      if (!r.ok) throw new Error(d.error || 'The check could not run')
      const rep = { url: d.url ?? '', ok: d.ok ?? [], warn: d.warn ?? [], bad: d.bad ?? [] }
      setReport(rep)
      onReport?.(rep)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }, [chat, app, onReport])
  useEffect(() => {
    void run()
  }, [run, version])
  if (!app) return <div className="p-6 text-sm text-muted-foreground" data-builder="seo">The search and share check runs on the live site. It appears once your app has a live preview.</div>
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3 p-4 text-sm" data-builder="seo">
      <div className="flex items-center gap-2">
        <Search className="size-4 text-muted-foreground" />
        <span className="font-medium">Search and share check</span>
        {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
        <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => void run()} disabled={busy} data-builder="seo-run">Check again</Button>
      </div>
      <p className="-mt-1.5 text-xs text-muted-foreground" data-builder="seo-teach">
        What Google and link previews read{report ? ` · ${report.bad.length} to fix` : ''}
      </p>
      {report?.url ? <p className="truncate text-xs text-muted-foreground">{report.url.replace(/^https?:\/\//, '')}</p> : null}
      {error ? <p className="text-xs text-destructive" data-builder="seo-error">{error}</p> : null}
      {report ? (
        <>
          <p className="text-xs text-muted-foreground" data-builder="seo-summary">
            {report.bad.length ? `${report.bad.length} thing${report.bad.length === 1 ? '' : 's'} to fix` : 'Everything required is in place'}
            {report.warn.length ? ` · ${report.warn.length} suggestion${report.warn.length === 1 ? '' : 's'}` : ''}
          </p>
          <ul className="flex flex-col gap-1">
            {report.bad.map((m) => <SeoRow key={`b-${m}`} kind="bad" text={m} />)}
            {report.warn.map((m) => <SeoRow key={`w-${m}`} kind="warn" text={m} />)}
            {report.ok.map((m) => <SeoRow key={`o-${m}`} kind="ok" text={m} />)}
          </ul>
          {report.bad.length ? (
            <Button type="button" size="sm" className="self-start" disabled={running} onClick={() => onFix(`Please fix these search and share problems on my live site, then publish again:\n- ${report.bad.join('\n- ')}`)} data-builder="seo-fix">
              Ask the agent to fix these
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  )
}

function SeoRow({ kind, text }: { kind: 'ok' | 'warn' | 'bad'; text: string }) {
  const Icon = kind === 'ok' ? CheckCircle2 : kind === 'warn' ? AlertTriangle : XCircle
  const tone = kind === 'ok' ? 'text-emerald-600' : kind === 'warn' ? 'text-amber-600' : 'text-destructive'
  return (
    <li className="flex items-start gap-2" data-seo={kind}>
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} />
      <span>{text}</span>
    </li>
  )
}
