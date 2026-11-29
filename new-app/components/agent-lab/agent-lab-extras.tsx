'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCircle2, CornerDownLeft, KeyRound, Monitor, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { LIVE_ACTIVITY } from '@/components/agent-lab/ops/use-ops-data'

export type AgentNotification = {
  id: number
  kind: string
  title: string
  body: string
  conversationId: string | null
  runId: string | null
  files: string[]
  fileNames?: string[]
  createdAt: string
  read: boolean
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`)
  return data as T
}

/**
 * Load now, then again when a chat on this page reports agent activity (LIVE_ACTIVITY, from its live stream) or the
 * customer comes back to the tab. Replaces the old 10 s / 5 s timers.
 */
function useLiveReload(load: () => Promise<void> | void) {
  useEffect(() => {
    void load()
    let lastAt = Date.now()
    const maybe = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastAt < 2000) return
      lastAt = Date.now()
      void load()
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') maybe()
    }
    window.addEventListener(LIVE_ACTIVITY, maybe)
    window.addEventListener('focus', maybe)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener(LIVE_ACTIVITY, maybe)
      window.removeEventListener('focus', maybe)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [load])
}

const KIND_LABEL: Record<string, string> = { run_done: 'Finished', reminder: 'Reminder', alert: 'Alert', info: 'Note', ask: 'Needs you' }

/** The notifications feed; calls onNew for items that arrive while the page is open. Reloads on activity, not a timer. */
export function useNotifications(onNew: (n: AgentNotification) => void) {
  const [items, setItems] = useState<AgentNotification[]>([])
  const [unread, setUnread] = useState(0)
  const seen = useRef<Set<number> | null>(null)
  const onNewRef = useRef(onNew)
  onNewRef.current = onNew

  const load = useCallback(async () => {
    try {
      const data = await call<{ items: AgentNotification[]; unread: number }>('/api/agent-lab/notifications')
      setItems(data.items)
      setUnread(data.unread)
      if (seen.current) {
        for (const n of data.items) if (!seen.current.has(n.id) && !n.read) onNewRef.current(n)
      }
      seen.current = new Set(data.items.map((n) => n.id))
    } catch {
      /* optional */
    }
  }, [])

  useLiveReload(load)

  const markRead = useCallback(
    async (ids?: number[]) => {
      await call('/api/agent-lab/notifications', { method: 'POST', body: JSON.stringify({ ids: ids ?? [] }) }).catch(() => null)
      void load()
    },
    [load],
  )
  return { items, unread, markRead, reload: load }
}

export function NotificationsPanel({
  items,
  onOpen,
  onMarkAll,
  onClose,
  fileUrl,
  onVault,
}: {
  items: AgentNotification[]
  onOpen: (n: AgentNotification) => void
  onMarkAll: () => void
  onClose: () => void
  fileUrl: (path: string) => string
  onVault?: () => void
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Bell className="size-4" /> Notifications
        </span>
        <div className="flex items-center gap-1">
          <Button size="xs" variant="ghost" onClick={onMarkAll}>
            Mark all read
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close notifications">
            <X />
          </Button>
        </div>
      </div>
      <div className="flex max-h-[50vh] flex-col gap-2 overflow-auto">
        {items.length === 0 ? <p className="text-xs text-muted-foreground">Nothing yet. Finished background runs, routines, reminders and alerts show up here.</p> : null}
        {items.map((n) => (
          <div key={n.id} className={cn('rounded-lg border border-border/70 px-3 py-2 text-xs', !n.read && 'bg-muted/60')}>
            <div className="flex items-center gap-2">
              <Badge variant={n.kind === 'alert' ? 'destructive' : 'secondary'}>{KIND_LABEL[n.kind] ?? n.kind}</Badge>
              <span className="min-w-0 flex-1 truncate font-medium">{n.title}</span>
              <span className="shrink-0 text-muted-foreground">{new Date(n.createdAt).toLocaleString()}</span>
            </div>
            {n.body && n.body !== n.title ? <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-muted-foreground">{n.body}</p> : null}
            <div className="mt-1 flex flex-wrap gap-2">
              {n.kind === 'ask' && onVault ? (
                <button className="underline" onClick={onVault}>
                  Open vault
                </button>
              ) : null}
              {n.conversationId ? (
                <button className="underline" onClick={() => onOpen(n)}>
                  Open conversation
                </button>
              ) : null}
              {n.files.slice(0, 6).map((f, i) => (
                <a key={f} className="underline" href={fileUrl(f)} target="_blank" rel="noreferrer">
                  {n.fileNames?.[i] || (f.startsWith('/') ? f.split('/').pop() : 'File')}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

type DesktopStatus = { status?: string; message?: string; expires_at?: string | null; x_up?: boolean }

/** The desktop status, so sign-in handoffs show up as a notice. Reloads on activity, not a timer. */
export function useDesktopStatus() {
  const [status, setStatus] = useState<DesktopStatus | null>(null)
  const load = useCallback(async () => {
    try {
      setStatus(await call<DesktopStatus>('/api/agent-lab/desktop/status'))
    } catch {
      setStatus(null)
    }
  }, [])
  useLiveReload(load)
  return { status, reload: load }
}

export function HandoffNotice({ message, onOpenScreen, onDone }: { message: string; onOpenScreen: () => void; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <KeyRound className="size-4 shrink-0 text-amber-600" />
      <span className="min-w-0 flex-1">
        <span className="font-medium">The agent needs you on its screen: </span>
        {message || 'please finish the step on the live screen.'}
      </span>
      <Button size="sm" variant="outline" onClick={onOpenScreen}>
        <Monitor /> Open live screen
      </Button>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await onDone()
          } finally {
            setBusy(false)
          }
        }}
      >
        <CheckCircle2 /> I&apos;m done
      </Button>
    </div>
  )
}

/** Live view of the agent's desktop (1920x1080), with click / type / key control. Not on a refresh timer. */
export function LiveScreen({ onClose }: { onClose: () => void }) {
  const [tick, setTick] = useState(0)
  const [text, setText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  // No timer. The picture loads when this view opens, then again when a chat on this page reports
  // agent activity, when the tab comes back, and right after the customer's own click or type.
  useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    const onVis = () => {
      if (document.visibilityState === 'visible') bump()
    }
    window.addEventListener(LIVE_ACTIVITY, bump)
    window.addEventListener('focus', bump)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener(LIVE_ACTIVITY, bump)
      window.removeEventListener('focus', bump)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  async function post(action: string, body: Record<string, unknown>) {
    try {
      setErr(null)
      await call(`/api/agent-lab/desktop/${action}`, { method: 'POST', body: JSON.stringify(body) })
      setTick((n) => n + 1)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  function click(e: React.MouseEvent<HTMLImageElement>, double = false) {
    const img = imgRef.current
    if (!img) return
    const r = img.getBoundingClientRect()
    const x = Math.round(((e.clientX - r.left) / r.width) * 1920)
    const y = Math.round(((e.clientY - r.top) / r.height) * 1080)
    void post('click', { x, y, double })
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Monitor className="size-4" /> Live screen
        </span>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close live screen">
          <X />
        </Button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={`/api/agent-lab/desktop/live?t=${tick}`}
        alt="Agent desktop"
        className="w-full cursor-crosshair rounded border border-border bg-black"
        onClick={(e) => click(e)}
        onDoubleClick={(e) => click(e, true)}
      />
      <div className="mt-2 flex items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type into the focused field (hidden)"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void post('type', { text, enter: true })
              setText('')
            }
          }}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void post('type', { text, enter: false })
            setText('')
          }}
        >
          Type
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {[
          ['Enter', 'Return'],
          ['Tab', 'Tab'],
          ['Backspace', 'BackSpace'],
          ['Esc', 'Escape'],
          ['Select all', 'ctrl+a'],
          ['Back', 'alt+Left'],
        ].map(([label, key]) => (
          <Button key={key} size="xs" variant="outline" onClick={() => void post('key', { key })}>
            {label === 'Enter' ? <CornerDownLeft /> : null}
            {label}
          </Button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Click the picture to click on the agent&apos;s screen (double-click works too).</p>
      {err ? <p className="mt-1 text-xs text-destructive">{err}</p> : null}
    </div>
  )
}

type VaultSecret = { name: string; description: string }

/**
 * Vault: encrypted keys the agent can use (e.g. for MCP servers) without ever seeing them in chat.
 * Values are write-only here: the list shows names only.
 */
export function VaultPanel({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<VaultSecret[]>([])
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await call<{ secrets: VaultSecret[] }>('/api/agent-lab/vault')
      setItems(data.secrets)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async () => {
    setBusy(true)
    try {
      await call('/api/agent-lab/vault', { method: 'POST', body: JSON.stringify({ name, value, description }) })
      setName('')
      setValue('')
      setDescription('')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (n: string) => {
    if (!window.confirm(`Delete ${n} from the vault?`)) return
    try {
      await call(`/api/agent-lab/vault?name=${encodeURIComponent(n)}`, { method: 'DELETE' })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <KeyRound className="size-4" /> Vault
        </span>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close vault">
          <X />
        </Button>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        Keys stored encrypted on the agent server. The agent uses them by name (for example in MCP servers); values are never shown again.
      </p>
      <form
        className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          if (name && value && !busy) void save()
        }}
      >
        <Input
          placeholder="NAME (e.g. GITHUB_TOKEN)"
          value={name}
          onChange={(e) => setName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
          autoComplete="off"
        />
        <Input type="password" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="new-password" />
        <Input placeholder="What it is for (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Button size="sm" type="submit" disabled={!name || !value || busy}>
          {busy ? 'Saving' : 'Save'}
        </Button>
      </form>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
      <div className="mt-3 flex max-h-[40vh] flex-col gap-1 overflow-auto">
        {items.length === 0 ? <p className="text-xs text-muted-foreground">No keys yet.</p> : null}
        {items.map((s) => (
          <div key={s.name} className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5 text-xs">
            <span className="font-mono font-medium">{s.name}</span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.description}</span>
            <Button size="icon-sm" variant="ghost" onClick={() => void remove(s.name)} aria-label={`Delete ${s.name}`}>
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}
