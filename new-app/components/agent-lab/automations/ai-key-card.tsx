'use client'

import { useEffect, useState } from 'react'
import { Check, KeyRound, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { auto } from './api'

type AiKeyStatus = { set: boolean; provider: string | null; last4: string | null; updated_at: string | null; providers: string[] }

const PROVIDER_LABEL: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic' }
const inputCls = 'h-9 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none focus:border-primary max-md:h-11 max-md:text-base'

/**
 * Bring-your-own-key for AI steps. The key is write-only: it is sent once on
 * save and never shown again — the status reports provider + last 4 only.
 * Same store the agent writes to (`automations ai-key`), so a key saved here
 * shows for the agent and vice versa.
 */
export function AiKeySection() {
  const [status, setStatus] = useState<AiKeyStatus | null>(null)
  const [provider, setProvider] = useState('openai')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    auto<{ ai_key: AiKeyStatus }>('settings/ai-key')
      .then((r) => { setStatus(r.ai_key); if (r.ai_key.provider) setProvider(r.ai_key.provider) })
      .catch(() => setStatus({ set: false, provider: null, last4: null, updated_at: null, providers: ['openai', 'anthropic'] }))
  }, [])

  const save = async () => {
    if (!key.trim()) { setError('Paste your key first.'); return }
    setBusy(true); setError(''); setNote('')
    try {
      const r = await auto<{ ai_key: AiKeyStatus }>('settings/ai-key', { method: 'PUT', body: { provider, key: key.trim() } })
      setStatus(r.ai_key); setKey(''); setNote('Saved. AI steps in your automations now run on your key.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the key.')
    } finally { setBusy(false) }
  }

  const remove = async () => {
    setBusy(true); setError(''); setNote('')
    try {
      const r = await auto<{ ai_key: AiKeyStatus }>('settings/ai-key', { method: 'DELETE' })
      setStatus(r.ai_key); setKey(''); setNote('Removed. AI steps are back on the built-in AI.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the key.')
    } finally { setBusy(false) }
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-semibold">Your AI key</h2>
        <p className="text-[13px] text-muted-foreground">Use your own AI key — AI steps in your automations run on your account instead of ours.</p>
      </div>
      {!status ? <Skeleton className="h-28 rounded-xl" /> : (
        <div className="flex max-w-xl flex-col gap-3 rounded-xl border border-border bg-card p-4">
          {status.set && (
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><KeyRound className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold"><Check className="size-4 text-primary" />Key saved</p>
                <p className="text-[13px] text-muted-foreground">{PROVIDER_LABEL[status.provider ?? ''] ?? status.provider} · ending {status.last4}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void remove()} disabled={busy} className="max-md:h-11"><Trash2 className="size-3.5" />Remove</Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <label className="grid gap-1">
              <span className="text-[13px] text-muted-foreground">Provider</span>
              <select value={provider} onChange={(e) => setProvider(e.target.value)} className={inputCls}>
                {(status.providers.length ? status.providers : ['openai', 'anthropic']).map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p] ?? p}</option>)}
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-[13px] text-muted-foreground">{status.set ? 'Replace with a new key' : 'Your key'}</span>
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={status.set ? 'Paste a new key to replace the saved one' : 'Paste your key'} autoComplete="off" spellCheck={false} className={inputCls} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => void save()} disabled={busy || !key.trim()} className="max-md:h-11">
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}{status.set ? 'Replace key' : 'Save key'}
            </Button>
            <p className="text-[13px] text-muted-foreground">Stored encrypted, never shown again — not even here. Your agent can save or remove it too, just ask.</p>
          </div>
          {error && <p className="text-[13px] text-destructive" role="alert">{error}</p>}
          {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
        </div>
      )}
    </section>
  )
}
