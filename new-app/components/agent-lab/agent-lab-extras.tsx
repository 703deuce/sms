'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Bell, CheckCircle2, CornerDownLeft, CreditCard, Globe, KeyRound, Monitor, Trash2, X } from 'lucide-react'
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
export function LiveScreen({ onClose, running = false }: { onClose: () => void; running?: boolean }) {
  const [tick, setTick] = useState(0)
  const [showIdleDesktop, setShowIdleDesktop] = useState(false)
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
      {!running && !showIdleDesktop ? (
        <div className="grid aspect-video w-full place-items-center rounded border border-border bg-muted/30 p-4 text-center">
          <div className="max-w-xs">
            <Monitor className="mx-auto size-7 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">Nothing is running on your agent&apos;s computer right now</p>
            <p className="mt-1 text-xs text-muted-foreground">
              When your agent opens a browser or desktop app during a task, its live screen appears here.
            </p>
            <button
              type="button"
              onClick={() => setShowIdleDesktop(true)}
              className="mt-2.5 text-xs font-medium text-primary hover:underline"
            >
              Show idle desktop anyway
            </button>
          </div>
        </div>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          ref={imgRef}
          src={`/api/agent-lab/desktop/live?t=${tick}`}
          alt="Agent desktop"
          className="w-full cursor-crosshair rounded border border-border bg-black"
          onClick={(e) => click(e)}
          onDoubleClick={(e) => click(e, true)}
        />
      )}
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

type VaultItem =
  | { kind: 'api'; name: string; description: string; hosts: string[] }
  | { kind: 'login'; id: string; site: string; fields: string[] }
  | { kind: 'card'; id: string; label: string; brand: string | null; last4: string | null; limit: string | null; fields: string[] }
  | { kind: 'other'; name: string; description: string }

type VaultKind = 'api' | 'login' | 'card'

const KIND_CHOICES: { id: VaultKind; label: string; blurb: string; icon: typeof KeyRound }[] = [
  { id: 'api', label: 'API key or token', blurb: 'For a service with an API — your agent sends it only to that service.', icon: KeyRound },
  { id: 'card', label: 'Credit card', blurb: 'Typed only into a checkout you approved. Never shown, never read out.', icon: CreditCard },
  { id: 'login', label: 'Email or site login', blurb: 'Username and password for a website — your agent signs in without seeing them.', icon: Globe },
]

/**
 * Vault: credentials the agent can use without ever seeing them in chat. Adding starts with the TYPE
 * (API key / credit card / site login); each type has its own fields and its own safe way back out.
 * Values are write-only here: lists show names, hosts, and for cards only brand + last 4.
 */
export function VaultPanel({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<VaultItem[]>([])
  const [adding, setAdding] = useState<VaultKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmKey, setConfirmKey] = useState<string | null>(null)

  // api form
  const [aName, setAName] = useState('')
  const [aValue, setAValue] = useState('')
  const [aHost, setAHost] = useState('')
  const [aNote, setANote] = useState('')
  // login form
  const [lSite, setLSite] = useState('')
  const [lUser, setLUser] = useState('')
  const [lPass, setLPass] = useState('')
  const [lTotp, setLTotp] = useState('')
  // card form
  const [cLabel, setCLabel] = useState('')
  const [cNumber, setCNumber] = useState('')
  const [cExp, setCExp] = useState('')
  const [cCvc, setCCvc] = useState('')
  const [cName, setCName] = useState('')
  const [cZip, setCZip] = useState('')
  const [cLimit, setCLimit] = useState('')

  const load = useCallback(async () => {
    try {
      const data = await call<{ items?: VaultItem[] }>('/api/agent-lab/vault')
      setItems(data.items ?? [])
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const resetForms = () => {
    setAName(''); setAValue(''); setAHost(''); setANote('')
    setLSite(''); setLUser(''); setLPass(''); setLTotp('')
    setCLabel(''); setCNumber(''); setCExp(''); setCCvc(''); setCName(''); setCZip(''); setCLimit('')
  }

  const save = async () => {
    if (!adding) return
    setBusy(true)
    try {
      const body =
        adding === 'api'
          ? { kind: 'api', name: aName, value: aValue, host: aHost, note: aNote }
          : adding === 'login'
            ? { kind: 'login', site: lSite, username: lUser, password: lPass, totp: lTotp }
            : { kind: 'card', label: cLabel, number: cNumber, exp: cExp, cvc: cCvc, cardName: cName, zip: cZip, limit: cLimit }
      await call('/api/agent-lab/vault', { method: 'POST', body: JSON.stringify(body) })
      resetForms()
      setAdding(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (item: VaultItem) => {
    try {
      if (item.kind === 'api' || item.kind === 'other') {
        await call(`/api/agent-lab/vault?name=${encodeURIComponent(item.name)}`, { method: 'DELETE' })
      } else {
        await call(`/api/agent-lab/vault?kind=${item.kind}&id=${encodeURIComponent(item.id)}`, { method: 'DELETE' })
      }
      setConfirmKey(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const itemKey = (item: VaultItem) => (item.kind === 'api' || item.kind === 'other' ? `name:${item.name}` : `${item.kind}:${item.id}`)
  const itemTitle = (item: VaultItem) =>
    item.kind === 'api' ? item.name : item.kind === 'other' ? item.name : item.kind === 'card' ? item.label : item.site
  const itemDetail = (item: VaultItem) => {
    if (item.kind === 'api') return item.hosts.length ? `May be sent to ${item.hosts.join(', ')}` : item.description || 'No API host set yet'
    if (item.kind === 'card') return `${item.brand ?? 'Card'}${item.last4 ? ` ···· ${item.last4}` : ''}${item.limit ? ` · limit $${item.limit}` : ''}`
    if (item.kind === 'login') return item.fields.map((f) => (f === 'user' ? 'username' : f === 'pass' ? 'password' : '2FA seed')).join(' + ') + ' saved'
    return item.description
  }

  const canSave =
    adding === 'api' ? Boolean(aName && aValue) : adding === 'login' ? Boolean(lSite && lUser && lPass) : Boolean(cLabel && cNumber && cExp && cCvc)

  const sections: { title: string; kinds: VaultItem['kind'][] }[] = [
    { title: 'API keys & tokens', kinds: ['api'] },
    { title: 'Credit cards', kinds: ['card'] },
    { title: 'Site logins', kinds: ['login'] },
    { title: 'Other', kinds: ['other'] },
  ]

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
      <p className="mb-3 text-xs text-muted-foreground">
        Credentials your agent can use without ever seeing them — not in chat, not on this page after you save.
        Pick the type, fill it in once, and it stays encrypted on the agent server.
      </p>

      {adding === null ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {KIND_CHOICES.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => setAdding(k.id)}
              className="rounded-lg border border-border/70 p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/40"
            >
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <k.icon className="size-4" /> {k.label}
              </span>
              <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{k.blurb}</span>
            </button>
          ))}
        </div>
      ) : (
        <form
          className="rounded-lg border border-border/70 p-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (canSave && !busy) void save()
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium">{KIND_CHOICES.find((k) => k.id === adding)?.label}</span>
            <Button size="xs" variant="ghost" type="button" onClick={() => setAdding(null)}>
              <ArrowLeft /> Back
            </Button>
          </div>
          {adding === 'api' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input placeholder="NAME (e.g. SPACESHIP_TOKEN)" value={aName} onChange={(e) => setAName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))} autoComplete="off" />
              <Input type="password" placeholder="Key or token value" value={aValue} onChange={(e) => setAValue(e.target.value)} autoComplete="new-password" />
              <Input placeholder="Service API host (e.g. api.spaceship.com)" value={aHost} onChange={(e) => setAHost(e.target.value)} autoComplete="off" />
              <Input placeholder="What it is for (optional)" value={aNote} onChange={(e) => setANote(e.target.value)} autoComplete="off" />
              <p className="text-[11px] text-muted-foreground sm:col-span-2">Your agent may send this key only to the API host you name here — nowhere else.</p>
            </div>
          ) : adding === 'login' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input placeholder="Website (e.g. github.com)" value={lSite} onChange={(e) => setLSite(e.target.value)} autoComplete="off" />
              <Input placeholder="Username or email" value={lUser} onChange={(e) => setLUser(e.target.value)} autoComplete="off" />
              <Input type="password" placeholder="Password" value={lPass} onChange={(e) => setLPass(e.target.value)} autoComplete="new-password" />
              <Input placeholder="2FA seed (optional)" value={lTotp} onChange={(e) => setLTotp(e.target.value)} autoComplete="off" />
              <p className="text-[11px] text-muted-foreground sm:col-span-2">When your agent signs in to this site, the login is typed for it — the agent never sees the password.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input placeholder="Label (e.g. Main card)" value={cLabel} onChange={(e) => setCLabel(e.target.value)} autoComplete="off" />
              <Input placeholder="Card number" inputMode="numeric" value={cNumber} onChange={(e) => setCNumber(e.target.value)} autoComplete="cc-number" />
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Expiry MM/YY" value={cExp} onChange={(e) => setCExp(e.target.value)} autoComplete="cc-exp" />
                <Input placeholder="CVC" inputMode="numeric" value={cCvc} onChange={(e) => setCCvc(e.target.value)} autoComplete="cc-csc" />
              </div>
              <Input placeholder="Name on card (optional)" value={cName} onChange={(e) => setCName(e.target.value)} autoComplete="cc-name" />
              <Input placeholder="Billing ZIP (optional)" value={cZip} onChange={(e) => setCZip(e.target.value)} autoComplete="off" />
              <Input placeholder="Spend limit $ (optional)" inputMode="decimal" value={cLimit} onChange={(e) => setCLimit(e.target.value)} autoComplete="off" />
              <p className="text-[11px] text-muted-foreground sm:col-span-2">
                Only the brand and last 4 are ever shown. The number is typed only into a checkout you approved, and never above the limit if you set one.
              </p>
            </div>
          )}
          <div className="mt-2 flex justify-end">
            <Button size="sm" type="submit" disabled={!canSave || busy}>
              {busy ? 'Saving' : 'Save to vault'}
            </Button>
          </div>
        </form>
      )}

      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}

      <div className="mt-3 flex max-h-[40vh] flex-col gap-3 overflow-auto">
        {items.length === 0 ? <p className="text-xs text-muted-foreground">Nothing in the vault yet.</p> : null}
        {sections.map((s) => {
          const rows = items.filter((i) => s.kinds.includes(i.kind))
          if (!rows.length) return null
          return (
            <div key={s.title}>
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{s.title}</p>
              <div className="flex flex-col gap-1">
                {rows.map((item) => {
                  const key = itemKey(item)
                  return (
                    <div key={key} className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5 text-xs">
                      <span className="font-mono font-medium">{itemTitle(item)}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{itemDetail(item)}</span>
                      {confirmKey === key ? (
                        <>
                          <span className="text-muted-foreground">Delete?</span>
                          <Button size="xs" variant="destructive" onClick={() => void remove(item)}>
                            Delete
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => setConfirmKey(null)}>
                            Keep
                          </Button>
                        </>
                      ) : (
                        <Button size="icon-sm" variant="ghost" onClick={() => setConfirmKey(key)} aria-label={`Delete ${itemTitle(item)}`}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
