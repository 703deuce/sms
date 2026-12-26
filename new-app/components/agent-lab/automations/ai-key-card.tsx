'use client'

import { useEffect, useState } from 'react'
import { Check, KeyRound, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { auto } from './api'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'

type AiKeyStatus = { set: boolean; provider: string | null; last4: string | null; base_url: string | null; model: string | null; verified: boolean; verify_error: string | null; updated_at: string | null; providers: string[] }

const PROVIDER_LABEL: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic', openai_compatible: 'Another provider (OpenAI-compatible)' }
const ALL_PROVIDERS = ['openai', 'anthropic', 'openai_compatible']
const inputCls = 'h-9 w-full rounded-[var(--radius-control)] border border-border bg-background px-3 text-sm outline-none focus:border-primary max-md:h-11 max-md:text-base'

/**
 * Bring-your-own-key for AI steps. The key is write-only: it is sent once on
 * save and never shown again — the status reports provider + last 4 only.
 * Only providers with a tested adapter are offered; any other provider that
 * speaks the OpenAI format goes through the one OpenAI-compatible adapter
 * (base URL + model name). Saving fires one small real test call: the status
 * shows verified, or "couldn't verify yet" with the plain reason — a failed
 * check never blocks the save, and the first successful AI step on the key
 * flips it to verified. Same store the agent writes to (`automations
 * ai-key`), so a key saved here shows for the agent and vice versa.
 */
export function AiKeySection() {
  const [status, setStatus] = useState<AiKeyStatus | null>(null)
  const [provider, setProvider] = useState('openai')
  const [key, setKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const compatible = provider === 'openai_compatible'

  useEffect(() => {
    auto<{ ai_key: AiKeyStatus }>('settings/ai-key')
      .then((r) => {
        setStatus(r.ai_key)
        if (r.ai_key.provider) setProvider(r.ai_key.provider)
        if (r.ai_key.base_url) setBaseUrl(r.ai_key.base_url)
        if (r.ai_key.model) setModel(r.ai_key.model)
      })
      .catch(() => setStatus({ set: false, provider: null, last4: null, base_url: null, model: null, verified: false, verify_error: null, updated_at: null, providers: ALL_PROVIDERS }))
  }, [])

  const save = async () => {
    if (!key.trim()) { setError('Paste your key first.'); return }
    if (compatible && !baseUrl.trim()) { setError('Enter the provider address (the base URL of the provider\u2019s API).'); return }
    if (compatible && !model.trim()) { setError('Enter the model name exactly as the provider calls it.'); return }
    setBusy(true); setError(''); setNote('')
    try {
      const body: Record<string, string> = { provider, key: key.trim() }
      if (compatible) { body.base_url = baseUrl.trim(); body.model = model.trim() }
      const r = await auto<{ ai_key: AiKeyStatus }>('settings/ai-key', { method: 'PUT', body })
      setStatus(r.ai_key); setKey('')
      if (r.ai_key.verified) setNote('Saved and verified — a test call to your provider worked. AI steps in your automations now run on your key.')
      else if (r.ai_key.verify_error) setNote(`Saved, but we couldn\u2019t verify it yet: ${r.ai_key.verify_error} AI steps will still try the key.`)
      else setNote('Saved. AI steps in your automations now run on your key.')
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
                {status.provider === 'openai_compatible' && (status.model || status.base_url) && (
                  <p className="text-[13px] text-muted-foreground">{status.model}{status.base_url ? ` · ${status.base_url}` : ''}</p>
                )}
                {status.verified ? (
                  <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><Check className="size-3.5 text-primary" />Verified — a test call to your provider worked.</p>
                ) : status.verify_error ? (
                  <p className="text-[13px] text-amber-600 dark:text-amber-400">Couldn’t verify yet: {status.verify_error} AI steps will still try the key — it becomes verified after the first successful run.</p>
                ) : null}
              </div>
              <Button variant="outline" size="sm" onClick={() => void remove()} disabled={busy} className="max-md:h-11"><Trash2 className="size-3.5" />Remove</Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <label className="grid gap-1">
              <span className="text-[13px] text-muted-foreground">Provider</span>
              <NativeSelect value={provider} onChange={(e) => setProvider(e.target.value)} className={inputCls}>
                {(status.providers.length ? status.providers : ALL_PROVIDERS).map((p) => <option key={p} value={p}>{PROVIDER_LABEL[p] ?? p}</option>)}
              </NativeSelect>
            </label>
            <label className="grid gap-1">
              <span className="text-[13px] text-muted-foreground">{status.set ? 'Replace with a new key' : 'Your key'}</span>
              <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={status.set ? 'Paste a new key to replace the saved one' : 'Paste your key'} autoComplete="off" spellCheck={false} className={inputCls} />
            </label>
          </div>
          {compatible && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="text-[13px] text-muted-foreground">Provider address</span>
                <Input type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://openrouter.ai/api/v1" autoComplete="off" spellCheck={false} className={inputCls} />
              </label>
              <label className="grid gap-1">
                <span className="text-[13px] text-muted-foreground">Model name</span>
                <Input type="text" value={model} onChange={(e) => setModel(e.target.value)} placeholder="The exact model name" autoComplete="off" spellCheck={false} className={inputCls} />
              </label>
              <p className="text-[13px] text-muted-foreground sm:col-span-2">For any provider that speaks the OpenAI format — OpenRouter, Groq, Together, DeepSeek and similar. We test the key with one small call when you save.</p>
            </div>
          )}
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
