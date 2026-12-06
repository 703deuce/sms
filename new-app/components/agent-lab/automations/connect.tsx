'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Plug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { auto } from './api'

export type AppRow = { slug: string; name: string; description: string; categories: string[]; connect: string }
type Connected = { connected: string[]; expired: string[]; no_auth: string[] }

/** Which apps the customer has connected (their own Composio accounts). Refetches when they come back to the tab, not on a timer. */
export function useConnected() {
  const [data, setData] = useState<Connected>({ connected: [], expired: [], no_auth: [] })
  const [ready, setReady] = useState(false)
  const load = useCallback(async () => {
    try {
      setData(await auto<Connected>('composio/connected'))
    } catch {
      /* keep what we have */
    } finally {
      setReady(true)
    }
  }, [])
  useEffect(() => {
    void load()
    const on = () => document.visibilityState === 'visible' && void load()
    window.addEventListener('focus', on)
    document.addEventListener('visibilitychange', on)
    return () => {
      window.removeEventListener('focus', on)
      document.removeEventListener('visibilitychange', on)
    }
  }, [load])
  const isConnected = useCallback((slug: string) => data.connected.includes(slug.toLowerCase()) || data.no_auth.includes(slug.toLowerCase()), [data])
  return { ...data, ready, reload: load, isConnected }
}

export async function searchApps(q: string, limit = 40): Promise<{ total: number; items: AppRow[] }> {
  const r = await fetch(`/api/agent-lab/automations/apps?q=${encodeURIComponent(q)}&limit=${limit}`, { cache: 'no-store' })
  if (!r.ok) throw new Error('Could not load apps')
  return r.json()
}

export async function appsBySlug(slugs: string[]): Promise<AppRow[]> {
  if (!slugs.length) return []
  const r = await fetch(`/api/agent-lab/automations/apps?slugs=${encodeURIComponent(slugs.join(','))}`, { cache: 'no-store' })
  return r.ok ? ((await r.json()) as { items: AppRow[] }).items : []
}

/** One app's catalog row (display name, how it connects), for banners in the step and trigger panels. */
export function useApp(slug: string | undefined): AppRow | null {
  const [app, setApp] = useState<AppRow | null>(null)
  useEffect(() => {
    if (!slug) return
    let live = true
    void appsBySlug([slug]).then((r) => live && setApp(r[0] ?? null))
    return () => {
      live = false
    }
  }, [slug])
  return app
}

/** Connect with the existing flow: one-click apps open the sign-in popup; API-key apps open Connections where the key form lives. */
export function ConnectButton({ app, onDone, size = 'sm', variant = 'outline' }: { app: Pick<AppRow, 'slug' | 'name' | 'connect'>; onDone?: () => void; size?: 'sm' | 'xs' | 'default'; variant?: 'outline' | 'default' }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setErr(null)
    if (app.connect === 'api_key') {
      window.open(`/app/agent-lab/connections?connect=${encodeURIComponent(app.slug)}`, '_blank', 'noopener')
      return
    }
    setBusy(true)
    try {
      const r = await fetch('/api/agent-lab/connections/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toolkit: app.slug }) })
      const d = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!r.ok || !d.url) throw new Error(d.error || 'Could not start the connection')
      const popup = window.open(d.url, 'agentlab-connect', 'width=640,height=720')
      if (!popup) window.open(d.url, '_blank', 'noopener,noreferrer')
      else {
        try {
          popup.opener = null
        } catch {
          /* ignore */
        }
        // No polling: when the owner comes back from the sign-in window, the page regains focus once; reload connections then.
        const back = () => {
          window.removeEventListener('focus', back)
          onDone?.()
        }
        window.addEventListener('focus', back)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not connect')
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" size={size} variant={variant} onClick={go} disabled={busy} className="max-md:h-11">
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plug className="size-3.5" />}
        Connect {app.name}
      </Button>
      {err && <span className="max-w-48 text-right text-meta text-destructive">{err}</span>}
    </span>
  )
}

export function ConnectedBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
      <Check className="size-3.5" />
      Connected
    </span>
  )
}
