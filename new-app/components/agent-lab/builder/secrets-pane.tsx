'use client'

import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Loader2, Lock, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Secret = { name: string; protected: boolean }

/**
 * Builder Secrets: API keys and passwords for the app (Stripe key, SMTP_URL, webhook secrets). Saved into the app's .env as the
 * customer's user by the launcher; only names are ever shown or returned. The agent is told about the change by a hidden note.
 */
export function SecretsPane({ chat, app, running, onData }: { chat: string; app: string | null; running: boolean; onData?: (count: number) => void }) {
  const [list, setList] = useState<Secret[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const call = useCallback(
    async (body: Record<string, unknown>) => {
      const r = await fetch('/api/agent-lab/builder/secrets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, app, ...body }) })
      const d = (await r.json().catch(() => ({}))) as { secrets?: Secret[]; error?: string }
      if (!r.ok) throw new Error(d.error || 'Could not save the secret')
      setList(d.secrets ?? [])
      onData?.((d.secrets ?? []).length)
      setError(null)
    },
    [chat, app, onData],
  )
  useEffect(() => {
    if (!app) return
    call({ action: 'list' }).catch((e: Error) => setError(e.message))
  }, [app, call])
  if (!app) return <div className="p-6 text-sm text-muted-foreground" data-builder="secrets">Secrets are saved per app. Once the app has a live preview you can add its keys here.</div>
  const save = async () => {
    setBusy(true)
    try {
      await call({ action: 'set', name: name.trim(), value })
      setName('')
      setValue('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (n: string) => {
    if (!window.confirm(`Remove ${n}? Features that use it stop working until you add it again.`)) return
    setBusy(true)
    try {
      await call({ action: 'delete', name: n })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-4 text-sm" data-builder="secrets">
      <div>
        <h3 className="flex items-center gap-2 font-medium"><KeyRound className="size-4" /> Secrets for {app}</h3>
        <p className="mt-1 text-xs text-muted-foreground" data-builder="secrets-teach">
          Private keys your site uses — never shown on the site{list ? ` · ${list.length} saved` : ''}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          API keys and passwords your app uses (for example SMTP_URL for sending email). They are stored only in the app&apos;s private settings file, never shown again, never put in the code or the chat, and not included in Download code. The agent is told a secret exists, never its value.
        </p>
      </div>
      {error ? <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div> : null}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {list === null ? (
          error ? (
            <li className="p-3 text-muted-foreground">The secrets list could not load — the note above says why.</li>
          ) : (
            <li className="p-3 text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading…</li>
          )
        ) : list.length ? (
          list.map((s) => (
            <li key={s.name} className="flex items-center justify-between gap-2 px-3 py-2" data-secret={s.name}>
              <span className="font-mono text-xs">{s.name}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {s.protected ? (
                  <><Lock className="size-3.5" /> set by the builder</>
                ) : (
                  <>
                    •••••• saved
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${s.name}`} disabled={busy || running} onClick={() => void remove(s.name)}><Trash2 className="size-3.5" /></Button>
                  </>
                )}
              </span>
            </li>
          ))
        ) : (
          <li className="p-3 text-muted-foreground">No secrets yet.</li>
        )}
      </ul>
      <form
        className="flex flex-col gap-2 rounded-lg border border-border p-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <label className="text-xs font-medium" htmlFor="al-secret-name">Name</label>
        <input id="al-secret-name" value={name} onChange={(e) => setName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} placeholder="SMTP_URL" maxLength={64} autoComplete="off" className="h-9 rounded-md border border-border bg-background px-2 font-mono text-xs" />
        <label className="text-xs font-medium" htmlFor="al-secret-value">Value</label>
        <input id="al-secret-value" type="password" value={value} onChange={(e) => setValue(e.target.value)} maxLength={4000} autoComplete="new-password" className="h-9 rounded-md border border-border bg-background px-2 font-mono text-xs" />
        <Button type="submit" size="sm" disabled={busy || running || !/^[A-Z][A-Z0-9_]{0,63}$/.test(name.trim()) || !value} className="self-start">
          {busy ? <Loader2 className="size-4 animate-spin" /> : null} Save secret
        </Button>
        {running ? <p className="text-[11px] text-muted-foreground">You can save once the agent finishes its turn.</p> : null}
      </form>
    </div>
  )
}
