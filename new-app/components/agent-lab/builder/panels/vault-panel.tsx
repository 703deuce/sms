'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, Check, Copy, Globe, KeyRound, Lock, Plus, RefreshCw, Search, Shield, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { HarborConfirmModal, HarborShimmer } from '../harbor-ui'

export type VaultEnvScope = 'both' | 'preview' | 'production'
export type VaultSecretRow = {
  name: string
  protected?: boolean
  env?: VaultEnvScope
  isPublic?: boolean
  updatedAt?: string | null
}
type DetectedEnvVar = { name: string; isSet: boolean }

const PRESETS: { id: string; label: string; key: string; isPublic?: boolean }[] = [
  { id: 'resend', label: 'Resend Email', key: 'RESEND_API_KEY' },
  { id: 'maps', label: 'Google Maps', key: 'NEXT_PUBLIC_GOOGLE_MAPS_KEY', isPublic: true },
  { id: 'webhook', label: 'Webhook Secret', key: 'WEBHOOK_SIGNING_SECRET' },
  { id: 'custom', label: 'Custom Key', key: '' },
]

const SCOPE_LABELS: Record<VaultEnvScope, string> = {
  both: 'Preview + Prod',
  preview: 'Preview Only',
  production: 'Production Only',
}

function formatUpdated(ts: string | null | undefined): string {
  if (!ts) return 'Saved'
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/New_York',
    }).format(new Date(ts))
  } catch {
    return 'Saved'
  }
}

export function VaultPanel({
  chat,
  app,
  running,
  onData,
}: {
  chat: string
  app: string | null
  running: boolean
  onData?: (count: number) => void
}) {
  const [secrets, setSecrets] = useState<VaultSecretRow[] | null>(null)
  const [detected, setDetected] = useState<DetectedEnvVar[]>([])
  const [query, setQuery] = useState('')
  const [keyName, setKeyName] = useState('')
  const [keyValue, setKeyValue] = useState('')
  const [scope, setScope] = useState<VaultEnvScope>('both')
  const [isPublic, setIsPublic] = useState(false)
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [copiedName, setCopiedName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const localFallbackKey = `builder-vault-meta-${chat}`
  const readLocalMeta = useCallback((): Record<string, { env: VaultEnvScope; isPublic: boolean; updatedAt: string }> => {
    try {
      const raw = localStorage.getItem(localFallbackKey)
      return raw ? JSON.parse(raw) : {}
    } catch {
      return {}
    }
  }, [localFallbackKey])

  const writeLocalMeta = useCallback(
    (name: string, env: VaultEnvScope, pub: boolean) => {
      try {
        const cur = readLocalMeta()
        cur[name] = { env, isPublic: pub, updatedAt: new Date().toISOString() }
        localStorage.setItem(localFallbackKey, JSON.stringify(cur))
      } catch {
        // ignore
      }
    },
    [localFallbackKey, readLocalMeta],
  )

  const loadSecrets = useCallback(async () => {
    setError(null)
    try {
      const meta = readLocalMeta()
      const r = await fetch('/api/agent-lab/builder/secrets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app: app || 'default', action: 'list' }),
      })
      const d = (await r.json().catch(() => ({}))) as { secrets?: VaultSecretRow[] }
      const list = Array.isArray(d.secrets) ? d.secrets : []
      const hydrated = list.map((row) => ({
        ...row,
        env: row.env ?? meta[row.name]?.env ?? 'both',
        isPublic:
          typeof row.isPublic === 'boolean'
            ? row.isPublic
            : meta[row.name]?.isPublic ?? (row.name.startsWith('NEXT_PUBLIC_') || row.name.startsWith('VITE_')),
        updatedAt: row.updatedAt ?? meta[row.name]?.updatedAt ?? null,
      }))
      setSecrets(hydrated)
      onData?.(hydrated.length)
    } catch {
      setSecrets([])
      onData?.(0)
    }
  }, [chat, app, onData, readLocalMeta])

  const loadDetected = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/secrets/detected?projectId=${encodeURIComponent(chat)}&chat=${encodeURIComponent(chat)}${app ? `&app=${encodeURIComponent(app)}` : ''}`, { cache: 'no-store' })
      if (!r.ok) return
      const d = (await r.json().catch(() => ({}))) as { detected?: DetectedEnvVar[]; vars?: DetectedEnvVar[] }
      setDetected(Array.isArray(d.detected) ? d.detected : Array.isArray(d.vars) ? d.vars : [])
    } catch {
      // Optional BE endpoint
    }
  }, [chat])

  useEffect(() => {
    void loadSecrets()
    void loadDetected()
  }, [loadSecrets, loadDetected])

  const missingDetected = useMemo(() => {
    const existing = new Set((secrets ?? []).map((s) => s.name))
    return detected.filter((d) => !d.isSet && !existing.has(d.name))
  }, [detected, secrets])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = secrets ?? []
    return q ? rows.filter((s) => s.name.toLowerCase().includes(q)) : rows
  }, [secrets, query])

  const encryptedRows = filtered.filter((s) => !s.isPublic)
  const publicRows = filtered.filter((s) => s.isPublic)

  const saveSecret = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const cleanName = keyName.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_')
    if (!cleanName || !keyValue.trim()) {
      setError('Enter both a key name and value.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/secrets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app: app || 'default', action: 'set', name: cleanName, value: keyValue, env: scope, isPublic }),
      })
      const d = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) throw new Error(d.error || 'Could not save key right now.')
      writeLocalMeta(cleanName, scope, isPublic)
      setKeyName('')
      setKeyValue('')
      setEditingKey(null)
      setNotice(`Saved ${cleanName} (${SCOPE_LABELS[scope]}).`)
      await loadSecrets()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save key right now.')
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/agent-lab/builder/secrets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app: app || 'default', action: 'delete', name: deleteTarget }),
      })
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(d.error || 'Could not remove key.')
      }
      setNotice(`Removed ${deleteTarget} from Vault.`)
      setDeleteTarget(null)
      await loadSecrets()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove key.')
    } finally {
      setBusy(false)
    }
  }

  const handleCopyName = async (name: string) => {
    await copyText(name)
    setCopiedName(name)
    setTimeout(() => setCopiedName((cur) => (cur === name ? null : cur)), 1500)
  }

  return (
    <div data-testid="panel-vault" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <KeyRound className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">Vault (API Keys & Secrets)</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Encrypted at rest, scoped to Preview or Production, and excluded from ZIP downloads and GitHub pushes.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => { void loadSecrets(); void loadDetected() }} className="gap-1.5 text-xs max-md:min-h-11">
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>

        {missingDetected.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
              <AlertCircle className="size-4 shrink-0 text-amber-600" />
              <span>Missing keys referenced in your project code</span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {missingDetected.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    setKeyName(item.name)
                    setIsPublic(item.name.startsWith('NEXT_PUBLIC_') || item.name.startsWith('VITE_'))
                    setEditingKey(null)
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100/60 max-md:min-h-11"
                >
                  <Plus className="size-3" /> Add <code className="font-mono">{item.name}</code>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">{editingKey ? `Rotate value for ${editingKey}` : 'Add Key or Secret'}</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => { setKeyName(preset.key); setIsPublic(Boolean(preset.isPublic)); setEditingKey(null) }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 max-md:min-h-11"
                >
                  + {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={saveSecret} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Key Name</label>
                <input
                  type="text"
                  value={keyName}
                  disabled={Boolean(editingKey)}
                  onChange={(e) => {
                    const v = e.target.value
                    setKeyName(v)
                    if (v.toUpperCase().startsWith('NEXT_PUBLIC_') || v.toUpperCase().startsWith('VITE_')) setIsPublic(true)
                  }}
                  placeholder="RESEND_API_KEY"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:opacity-60 max-md:min-h-11"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Value <span className="text-slate-400">(write-only)</span></label>
                <input
                  type="password"
                  value={keyValue}
                  onChange={(e) => setKeyValue(e.target.value)}
                  placeholder="Paste API key or secret value"
                  autoComplete="new-password"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 max-md:min-h-11"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                  {(['both', 'preview', 'production'] as VaultEnvScope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScope(s)}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors max-md:min-h-11',
                        scope === s ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {SCOPE_LABELS[s]}
                    </button>
                  ))}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 max-md:min-h-11">
                  <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="size-4 rounded border-slate-300 text-blue-600" />
                  <span>Public client config</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                {editingKey && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setEditingKey(null); setKeyName(''); setKeyValue('') }} className="max-md:min-h-11">Cancel</Button>
                )}
                <Button type="submit" size="sm" disabled={busy || running || !keyName.trim() || !keyValue.trim()} className="bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:min-h-11">
                  {busy ? 'Saving…' : editingKey ? 'Rotate Key' : 'Save to Vault'}
                </Button>
              </div>
            </div>
          </form>

          {notice && <p className="mt-2.5 text-xs font-medium text-emerald-700">{notice}</p>}
          {error && <p className="mt-2.5 text-xs font-medium text-red-600">{error}</p>}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="size-3.5 text-blue-600" />
              <span className="text-xs font-semibold text-slate-900">Encrypted Secrets — Server-Side Only ({encryptedRows.length})</span>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter keys…" className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-blue-400 focus:bg-white max-md:min-h-11" />
            </div>
          </div>

          {secrets === null ? (
            <div className="space-y-2"><HarborShimmer className="h-11 w-full rounded-xl" /><HarborShimmer className="h-11 w-full rounded-xl" /></div>
          ) : encryptedRows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
              No encrypted secrets stored yet. Add one above — works even before your first preview.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {encryptedRows.map((row) => (
                <div key={row.name} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <code className="truncate font-mono text-xs font-semibold text-slate-900">{row.name}</code>
                      <button type="button" onClick={() => void handleCopyName(row.name)} aria-label={`Copy ${row.name}`} className="inline-flex size-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:min-h-11 max-md:min-w-11">
                        {copiedName === row.name ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                      </button>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono tracking-widest text-slate-400">••••••••••••</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">{SCOPE_LABELS[row.env ?? 'both']}</span>
                      <span>Updated {formatUpdated(row.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setEditingKey(row.name); setKeyName(row.name); setScope(row.env ?? 'both'); setIsPublic(false) }} className="h-8 px-2.5 text-xs text-slate-600 max-md:min-h-11">Rotate</Button>
                    {!row.protected && (
                      <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${row.name}`} onClick={() => setDeleteTarget(row.name)} className="size-8 text-slate-400 hover:text-red-600 max-md:min-h-11 max-md:min-w-11">
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
          <div className="mb-2 flex items-center gap-2">
            <Globe className="size-3.5 text-sky-600" />
            <span className="text-xs font-semibold text-slate-900">Non-Sensitive Public Config ({publicRows.length})</span>
          </div>
          <p className="mb-3 text-[11px] text-slate-500">Public — visible in browser bundle (for <code className="font-mono">NEXT_PUBLIC_*</code> or <code className="font-mono">VITE_*</code> keys).</p>
          {publicRows.length === 0 ? (
            <p className="text-xs text-slate-400">No public config variables added yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {publicRows.map((row) => (
                <div key={row.name} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <code className="font-mono text-xs font-medium text-slate-900">{row.name}</code>
                    <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">Public · {SCOPE_LABELS[row.env ?? 'both']}</span>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Delete ${row.name}`} onClick={() => setDeleteTarget(row.name)} className="size-8 text-slate-400 hover:text-red-600 max-md:min-h-11 max-md:min-w-11">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2.5 text-[11px] text-slate-600">
          <Shield className="size-4 shrink-0 text-emerald-600" />
          <span>Secrets are write-only on the API, redacted from build logs, and automatically stripped from ZIP exports and GitHub pushes.</span>
        </div>
      </div>

      <HarborConfirmModal
        open={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget}?`}
        description="Features that depend on this key will stop working until you add it again."
        confirmLabel="Remove Key"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
