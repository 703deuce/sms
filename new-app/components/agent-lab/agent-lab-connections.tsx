'use client'

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, LayoutGrid, Plug, RefreshCw, Search, ShieldCheck, Zap } from 'lucide-react'
import { Kpi, KpiGrid } from '@/components/agent-lab/ops/ops-kit'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmDialog } from '@/components/app/confirm-dialog'
import { EmptyState } from '@/components/app/page-primitives'
import { SaveIndicator, useSaveStatus, type SaveStatus } from '@/components/app/save-state'
import { cn } from '@/lib/utils'
import catalog from '@/lib/agent-lab/connections-catalog.json'
import { NativeSelect } from '@/components/ui/native-select'
import { SlackConnectionCard } from '@/components/agent-lab/slack-connection-card'

export type ConnectKind = 'one_click' | 'api_key' | 'no_auth' | 'native'

export type CatalogApp = {
  slug: string
  name: string
  logo?: string
  description?: string
  categories: string[]
  connect: ConnectKind
  label: string
  source: 'composio' | 'native'
}

type Catalog = {
  generated_at: string
  source: string
  catalog_total: number
  fetched: number
  included: number
  excluded_oauth_unmanaged: number
  counts: Record<string, number>
  notes?: string
  apps: CatalogApp[]
}

type AuthField = {
  name: string
  display_name?: string
  type?: string
  description?: string
  required?: boolean
  is_secret?: boolean
  default?: string | null
}

type ConnectedMap = Record<string, { status?: string; connected_at?: string | null; missing?: string[] }>

export type TriggerItem = {
  trigger_id: string
  toolkit: string
  slug: string
  status: 'active' | 'paused' | 'needs_reconnect' | string
  paused_reason?: string | null
  auto_calls?: boolean
  auto_do?: boolean
  routine_id?: string | null
  routine_name?: string | null
}

type DeadEvent = { id: number; slug?: string | null; toolkit?: string | null; error?: string; received_at?: string; routine_id?: string | null }

function triggerKey(t: TriggerItem): string {
  return t.routine_id ? `${t.trigger_id}:${t.routine_id}` : t.trigger_id
}

const NO_TRIGGERS: TriggerItem[] = []

function groupApps(list: CatalogApp[]): { name: string; apps: CatalogApp[] }[] {
  const map = new Map<string, CatalogApp[]>()
  for (const app of list) {
    const keys = (app.categories || []).filter(Boolean)
    const key = keys[0] || 'Uncategorized'
    const existing = map.get(key) || []
    existing.push(app)
    map.set(key, existing)
  }
  const names = [...map.keys()].sort((a, b) => {
    if (a === 'Uncategorized') return 1
    if (b === 'Uncategorized') return -1
    return a.localeCompare(b)
  })
  return names.map((name) => ({ name, apps: map.get(name)! }))
}

function triggerLabel(slug: string) {
  return slug.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

const RAW_DATA = catalog as Catalog
// Distinguish the outbound Slack tool connector from two-way Slack conversations.
const DATA: Catalog = {
  ...RAW_DATA,
  apps: RAW_DATA.apps.map((app) =>
    app.slug === 'slack' ? { ...app, name: 'Slack (agent can post)' } : app,
  ),
}
const PAGE_SIZE = 60
const OAUTH_BANNER_MS = 90_000
/** Third-party catalog logos 404 / fail SSL often and spam the console. Only auto-load hosts we trust. */
const LOGO_HOSTS = new Set(['logos.composio.dev', 'cdn.jsdelivr.net'])

const TYPE_FILTERS: { id: 'all' | 'one_click' | 'api_key' | 'no_auth' | 'connected'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'one_click', label: 'One-click' },
  { id: 'api_key', label: 'API key' },
  { id: 'no_auth', label: 'No sign-in' },
  { id: 'connected', label: 'Connected' },
]

function matchesType(app: CatalogApp, filter: (typeof TYPE_FILTERS)[number]['id']) {
  if (filter === 'all' || filter === 'connected') return true
  if (filter === 'one_click') return app.connect === 'one_click' || app.connect === 'native'
  return app.connect === filter
}

function labelVariant(kind: ConnectKind): 'default' | 'secondary' | 'outline' | 'beta' {
  if (kind === 'one_click' || kind === 'native') return 'default'
  if (kind === 'api_key') return 'secondary'
  return 'outline'
}

function safeLogo(url?: string): string | undefined {
  if (!url || !url.startsWith('https://')) return undefined
  try {
    const host = new URL(url).hostname
    if (LOGO_HOSTS.has(host)) return url
  } catch {
    return undefined
  }
  return undefined
}

function sameConnected(a: ConnectedMap, b: ConnectedMap) {
  const ak = Object.keys(a)
  const bk = Object.keys(b)
  if (ak.length !== bk.length) return false
  return ak.every((k) => a[k]?.status === b[k]?.status)
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(String(data?.error || `Request failed (${res.status})`))
  return data
}

const Logo = memo(function Logo({ name, slug, logo }: { name: string; slug: string; logo?: string }) {
  const [failed, setFailed] = useState(false)
  const src = safeLogo(logo)
  const letter = (name || slug || '?').trim().charAt(0).toUpperCase()
  if (!src || failed) {
    return (
      <div
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold text-muted-foreground"
      >
        {letter}
      </div>
    )
  }
  return (
    // CSP allows https: images; we only request trusted logo hosts (see LOGO_HOSTS).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={40}
      height={40}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="size-10 shrink-0 rounded-lg bg-muted object-contain"
      onError={() => setFailed(true)}
    />
  )
})

/** Platform plumbing, not apps a customer uses: the agent's own list leaves them out, so the page does too. */
const INTERNAL_APPS = new Set(['composio', 'test_app'])

const NO_MISSING: string[] = []

function formatConnectedAt(raw?: string | null): string | null {
  if (!raw) return null
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/**
 * W6: the trigger's two choices are labelled controls, never two identical
 * switches. "Trigger" is a labelled On/Off switch; the permission to act
 * without asking is a labelled segmented control ("Ask first" / "Do
 * automatically"), and the line under the controls states in words what the
 * current choices mean for this trigger's routine.
 */
function TriggerControls({
  t,
  busy,
  saveStatus,
  onToggleTrigger,
  onToggleAutoDo,
}: {
  t: TriggerItem
  busy: boolean
  saveStatus: SaveStatus
  onToggleTrigger: (t: TriggerItem) => void
  onToggleAutoDo: (t: TriggerItem) => void
}) {
  const paused = t.status !== 'active'
  const waiting = t.status === 'needs_reconnect'
  const auto = Boolean(t.auto_do || t.auto_calls)
  const routine = t.routine_name || triggerLabel(t.slug)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex items-center gap-2">
          <span className="font-medium text-foreground">Trigger</span>
          <Button variant="custom"
            type="button"
            role="switch"
            aria-checked={!paused}
            aria-label={`${paused ? 'Turn on' : 'Turn off'} the ${triggerLabel(t.slug)} trigger`}
            disabled={waiting || busy}
            onClick={() => onToggleTrigger(t)}
            className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border py-1 pl-1 pr-2.5 transition-colors disabled:opacity-50 max-md:min-h-11"
          >
            <span
              aria-hidden
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
                paused ? 'bg-muted' : 'bg-foreground',
              )}
            >
              <span
                className={cn(
                  'inline-block size-5 rounded-full bg-background shadow transition-transform',
                  paused ? 'translate-x-0.5' : 'translate-x-5',
                )}
              />
            </span>
            <span className="font-medium">{paused ? 'Off' : 'On'}</span>
          </Button>
        </span>
        <span className="flex items-center gap-2">
          <span className="font-medium text-foreground">When it fires</span>
          <span role="group" aria-label={`Permission for ${routine}`} className="inline-flex overflow-hidden rounded-full border border-border">
            <Button variant="custom"
              type="button"
              aria-pressed={!auto}
              disabled={waiting || busy}
              onClick={() => {
                if (auto) onToggleAutoDo(t)
              }}
              className={cn(
                'min-h-9 px-3 font-medium transition-colors disabled:opacity-50 max-md:min-h-11',
                !auto ? 'bg-foreground text-background' : 'bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              Ask first
            </Button>
            <Button variant="custom"
              type="button"
              aria-pressed={auto}
              disabled={waiting || busy}
              onClick={() => {
                if (!auto) onToggleAutoDo(t)
              }}
              className={cn(
                'min-h-9 border-l border-border px-3 font-medium transition-colors disabled:opacity-50 max-md:min-h-11',
                auto ? 'bg-foreground text-background' : 'bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              Do automatically
            </Button>
          </span>
        </span>
        <SaveIndicator status={saveStatus} />
      </div>
      <p className="text-muted-foreground">
        {waiting
          ? 'Paused until you reconnect this app. '
          : paused
            ? 'This trigger is off — nothing runs when the event happens. '
            : 'This trigger is on. '}
        {auto
          ? `When it fires, ${routine} runs on its own, without asking in chat.`
          : `When it fires, your agent asks in chat before running ${routine}.`}
      </p>
    </div>
  )
}

const AppCard = memo(function AppCard({
  app,
  ready,
  on,
  busy,
  expired,
  missing,
  triggers,
  busyTrigger,
  saveStatus,
  saveKey,
  onConnect,
  onDisconnect,
  onToggleTrigger,
  onToggleAutoDo,
}: {
  app: CatalogApp
  ready: boolean
  on: boolean
  busy: boolean
  expired: boolean
  missing: string[]
  triggers: TriggerItem[]
  busyTrigger: string | null
  saveStatus: SaveStatus
  saveKey: string | null
  onConnect: (app: CatalogApp) => void
  onDisconnect: (app: CatalogApp) => void
  onToggleTrigger: (t: TriggerItem) => void
  onToggleAutoDo: (t: TriggerItem) => void
}) {
  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <Logo name={app.name} slug={app.slug} logo={app.logo} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold">{app.name}</h3>
            <Badge variant={labelVariant(app.connect)}>{app.label}</Badge>
            {app.source === 'native' ? <Badge variant="outline">Built-in</Badge> : null}
          </div>
          {app.description ? (
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{app.description}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {ready ? (
              <Badge variant="outline">Ready, no setup needed</Badge>
            ) : expired ? (
              <>
                <Badge variant="outline" className="border-destructive/50 text-destructive">
                  Needs reconnect
                </Badge>
                <Button type="button" size="sm" disabled={busy} onClick={() => onConnect(app)}>
                  {busy ? 'Working…' : 'Reconnect'}
                </Button>
              </>
            ) : on ? (
              <>
                <Badge variant="default">Connected</Badge>
                {missing.length ? (
                  <Badge variant="outline" className="text-muted-foreground">
                    Some features need a reconnect
                  </Badge>
                ) : null}
                {missing.length ? (
                  <Button type="button" size="sm" disabled={busy} onClick={() => onConnect(app)}>
                    {busy ? 'Working…' : 'Reconnect'}
                  </Button>
                ) : null}
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onDisconnect(app)}>
                  {busy ? 'Working…' : 'Disconnect'}
                </Button>
              </>
            ) : (
              <>
                <Badge variant="outline">Not connected</Badge>
                <Button type="button" size="sm" disabled={busy} onClick={() => onConnect(app)}>
                  {busy ? 'Working…' : 'Connect'}
                </Button>
              </>
            )}
          </div>
          {on && !expired && missing.length ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Works as connected. To use more features, reconnect and allow: {missing.slice(0, 6).join(', ')}
              {missing.length > 6 ? ` and ${missing.length - 6} more` : ''}. You can leave any of them unticked.
            </p>
          ) : null}
          {triggers.length ? (
            <ul className="mt-3 flex flex-col gap-3 border-t pt-3" aria-label={`${app.name} triggers`}>
              {triggers.map((t) => (
                <li key={triggerKey(t)} className="flex flex-col gap-1.5 text-xs">
                  <span className="min-w-0 font-medium">
                    {triggerLabel(t.slug)}
                    {t.routine_name ? <span className="text-muted-foreground"> → {t.routine_name}</span> : null}
                  </span>
                  <TriggerControls
                    t={t}
                    busy={busyTrigger === triggerKey(t)}
                    saveStatus={saveKey === triggerKey(t) ? saveStatus : 'idle'}
                    onToggleTrigger={onToggleTrigger}
                    onToggleAutoDo={onToggleAutoDo}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  )
})

/**
 * W7: connected apps render as grouped rows, not a card grid — provider,
 * status, what the app is used for, when it connected, and its triggers.
 * The /connectors/connected response provides status, connected_at and
 * missing-permissions only: it carries NO last-sync time and NO sync
 * direction, so the Sync activity cell says exactly that instead of
 * inventing sync data.
 */
const ConnectedRow = memo(function ConnectedRow({
  app,
  ready,
  on,
  busy,
  expired,
  missing,
  connectedAt,
  triggers,
  busyTrigger,
  saveStatus,
  saveKey,
  onConnect,
  onDisconnect,
  onToggleTrigger,
  onToggleAutoDo,
}: {
  app: CatalogApp
  ready: boolean
  on: boolean
  busy: boolean
  expired: boolean
  missing: string[]
  connectedAt?: string | null
  triggers: TriggerItem[]
  busyTrigger: string | null
  saveStatus: SaveStatus
  saveKey: string | null
  onConnect: (app: CatalogApp) => void
  onDisconnect: (app: CatalogApp) => void
  onToggleTrigger: (t: TriggerItem) => void
  onToggleAutoDo: (t: TriggerItem) => void
}) {
  const connectedSince = formatConnectedAt(connectedAt)
  const activeTriggers = triggers.filter((t) => t.status === 'active').length
  return (
    <li className="p-4">
      <div className="flex items-start gap-3">
        <Logo name={app.name} slug={app.slug} logo={app.logo} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold">{app.name}</h3>
            <Badge variant={labelVariant(app.connect)}>{app.label}</Badge>
            {app.source === 'native' ? <Badge variant="outline">Built-in</Badge> : null}
            {expired ? (
              <Badge variant="outline" className="border-destructive/50 text-destructive">
                Needs reconnect
              </Badge>
            ) : ready ? (
              <Badge variant="outline">Ready, no setup needed</Badge>
            ) : (
              <Badge variant="default">Connected</Badge>
            )}
            {missing.length ? (
              <Badge variant="outline" className="text-muted-foreground">
                Some features need a reconnect
              </Badge>
            ) : null}
          </div>
          <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="font-medium text-foreground">What it&apos;s used for</dt>
              <dd className="mt-0.5 text-muted-foreground">
                {app.description || (app.categories?.length ? app.categories.join(', ') : 'Available to your agent in chat.')}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Connected since</dt>
              <dd className="mt-0.5 text-muted-foreground">{connectedSince ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Triggers</dt>
              <dd className="mt-0.5 text-muted-foreground">
                {triggers.length
                  ? `${activeTriggers} on · ${triggers.length - activeTriggers} paused`
                  : 'None set up'}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Sync activity</dt>
              <dd className="mt-0.5 text-muted-foreground">
                Not reported — the connection partner provides no last-sync time or direction for this app.
              </dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {expired || missing.length ? (
              <Button type="button" size="sm" disabled={busy} onClick={() => onConnect(app)}>
                {busy ? 'Working…' : 'Reconnect'}
              </Button>
            ) : null}
            {!ready ? (
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onDisconnect(app)}>
                {busy ? 'Working…' : 'Disconnect'}
              </Button>
            ) : null}
          </div>
          {on && !expired && missing.length ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Works as connected. To use more features, reconnect and allow: {missing.slice(0, 6).join(', ')}
              {missing.length > 6 ? ` and ${missing.length - 6} more` : ''}. You can leave any of them unticked.
            </p>
          ) : null}
          {triggers.length ? (
            <ul className="mt-3 flex flex-col gap-3 border-t pt-3" aria-label={`${app.name} triggers`}>
              {triggers.map((t) => (
                <li key={triggerKey(t)} className="flex flex-col gap-1.5 text-xs">
                  <span className="min-w-0 font-medium">
                    {triggerLabel(t.slug)}
                    {t.routine_name ? <span className="text-muted-foreground"> → {t.routine_name}</span> : null}
                  </span>
                  <TriggerControls
                    t={t}
                    busy={busyTrigger === triggerKey(t)}
                    saveStatus={saveKey === triggerKey(t) ? saveStatus : 'idle'}
                    onToggleTrigger={onToggleTrigger}
                    onToggleAutoDo={onToggleAutoDo}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  )
})

export function AgentLabConnections() {
  const [q, setQ] = useState('')
  const [type, setType] = useState<(typeof TYPE_FILTERS)[number]['id']>('all')
  const [category, setCategory] = useState('all')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [connected, setConnected] = useState<ConnectedMap>({})
  const [noAuth, setNoAuth] = useState<Set<string>>(() => new Set())
  // Apps the host says customers cannot connect (host-side list, GB-7). Hidden unless already connected.
  const [unavailable, setUnavailable] = useState<Set<string>>(() => new Set())
  const [statusError, setStatusError] = useState<string | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [connectSuccess, setConnectSuccess] = useState<string | null>(null)
  const [oauthNote, setOauthNote] = useState<string | null>(null)
  const [triggers, setTriggers] = useState<TriggerItem[]>([])
  const [dead, setDead] = useState<DeadEvent[]>([])
  const [busyTrigger, setBusyTrigger] = useState<string | null>(null)
  const [connectHint, setConnectHint] = useState<CatalogApp | null>(null)
  // W6/W9: trigger toggles save on change — the row that changed shows Saving… → Saved in place.
  const { status: triggerSaveStatus, begin: saveBegin, done: saveDone, fail: saveFail } = useSaveStatus()
  const [saveKey, setSaveKey] = useState<string | null>(null)
  // W10: disconnect confirms through the shared ConfirmDialog, never the native browser confirm.
  const [disconnectApp, setDisconnectApp] = useState<CatalogApp | null>(null)
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null)
  const disconnectedApps = useRef(new Set<string>())
  const oauthSlug = useRef<string | null>(null)
  const oauthTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const oauthPoll = useRef<ReturnType<typeof setInterval> | null>(null)
  const verifyRun = useRef(0)
  const lastStatusAt = useRef(0)

  const [modalApp, setModalApp] = useState<CatalogApp | null>(null)
  const [modalFields, setModalFields] = useState<AuthField[]>([])
  const [modalGuide, setModalGuide] = useState<string | null>(null)
  const [modalValues, setModalValues] = useState<Record<string, string>>({})
  const [modalError, setModalError] = useState<string | null>(null)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalSubmitting, setModalSubmitting] = useState(false)

  const clearOauthBanner = useCallback(() => {
    setOauthNote(null)
    oauthSlug.current = null
    if (oauthTimer.current) {
      clearTimeout(oauthTimer.current)
      oauthTimer.current = null
    }
    if (oauthPoll.current) {
      clearInterval(oauthPoll.current)
      oauthPoll.current = null
    }
  }, [])

  const refreshStatus = useCallback(async (opts?: { force?: boolean }) => {
    const now = Date.now()
    if (!opts?.force && now - lastStatusAt.current < 4000) return
    lastStatusAt.current = now
    try {
      const data = await api<{
        connected?: ConnectedMap
        no_auth_toolkits?: string[]
        unconnectable_toolkits?: string[]
        triggers?: TriggerItem[]
        dead_events?: DeadEvent[]
      }>('/api/agent-lab/connections/connected')
      const next = { ...(data.connected || {}) }
      // A successful disconnect stays disconnected even if the connector list has not caught up yet.
      for (const slug of disconnectedApps.current) {
        if (next[slug]) delete next[slug]
        else disconnectedApps.current.delete(slug)
      }
      setConnected((prev) => (sameConnected(prev, next) ? prev : next))
      setTriggers(data.triggers || [])
      setDead(data.dead_events || [])
      const nextNoAuth = data.no_auth_toolkits || []
      setNoAuth((prev) => {
        if (prev.size === nextNoAuth.length && nextNoAuth.every((s) => prev.has(s.toLowerCase()))) return prev
        return new Set(nextNoAuth.map((s) => s.toLowerCase()))
      })
      const nextHidden = data.unconnectable_toolkits || []
      setUnavailable((prev) => {
        if (prev.size === nextHidden.length && nextHidden.every((s) => prev.has(s.toLowerCase()))) return prev
        return new Set(nextHidden.map((s) => s.toLowerCase()))
      })
      setStatusError(null)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not load connection status')
    } finally {
      setStatusLoading(false)
    }
  }, [])

  // The sign-in flow's own verdict is NOT trusted: a hosted sign-in can report an error after the
  // account was actually created (Outlook, 2026-12-06: error on screen, account ACTIVE). The only
  // verdict that counts is the real connection state, so after any connect attempt we poll the
  // verify endpoint until the app shows up connected, needs a reconnect, or the window runs out —
  // and only the state check may call a connect failed.
  const verifyConnection = useCallback(
    async (app: CatalogApp, opts?: { tries?: number }): Promise<'connected' | 'expired' | 'pending'> => {
      void opts
      const run = ++verifyRun.current
      try {
        const data = await api<{ connected?: boolean; status?: string | null }>(
          `/api/agent-lab/connections/verify?toolkit=${encodeURIComponent(app.slug)}`,
        )
        if (verifyRun.current !== run) return 'pending'
        if (data.connected) {
          disconnectedApps.current.delete(app.slug)
          setDisconnectNotice(null)
          await refreshStatus({ force: true })
          if (verifyRun.current === run) {
            setConnectSuccess(app.name)
            setActionError(null)
            clearOauthBanner()
          }
          return 'connected'
        }
        if (data.status === 'EXPIRED') {
          await refreshStatus({ force: true })
          return 'expired'
        }
      } catch {
        // Event-driven: never poll on a timer; the next focus/visibility event re-checks.
      }
      return 'pending'
    },
    [refreshStatus, clearOauthBanner],
  )

  const verifyAndNote = useCallback(
    async (app: CatalogApp) => {
      setOauthNote(`Checking your ${app.name} connection…`)
      const result = await verifyConnection(app)
      if (result === 'pending') {
        setOauthNote(
          `${app.name} is still finishing connecting. Give it a moment — if it does not show as Connected shortly, click Connect again.`,
        )
      } else if (result === 'expired') {
        setOauthNote(`${app.name} connected before but needs a fresh sign-in. Click Reconnect on its card.`)
      }
    },
    [verifyConnection],
  )

  useEffect(() => {
    void refreshStatus({ force: true })
    const onFocus = () => {
      void (async () => {
        await refreshStatus({ force: true })
        // Came back from a sign-in tab we could not watch (the _blank fallback): do not just clear
        // the banner — verify the real connection state for the app they were connecting.
        const slug = oauthSlug.current
        if (slug && !oauthPoll.current) {
          const app = DATA.apps.find((a) => a.slug === slug)
          if (app) void verifyAndNote(app)
          else clearOauthBanner()
        }
      })()
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') onFocus()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
      if (oauthTimer.current) clearTimeout(oauthTimer.current)
      if (oauthPoll.current) clearInterval(oauthPoll.current)
    }
  }, [refreshStatus, clearOauthBanner, verifyAndNote])

  useEffect(() => {
    setVisible(PAGE_SIZE)
  }, [q, type, category])

  // The app list customers see: the catalog minus apps the host cannot connect. A connected app always stays visible.
  const apps = useMemo(
    () =>
      DATA.apps.filter(
        (app) =>
          !INTERNAL_APPS.has(app.slug.toLowerCase()) && (!unavailable.has(app.slug.toLowerCase()) || Boolean(connected[app.slug])),
      ),
    [unavailable, connected],
  )

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const app of apps) {
      for (const c of app.categories || []) {
        if (c) set.add(c)
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [apps])

  // Search/type/category run over the full catalog. `connected` is only a dep when that filter is on,
  // so a status poll does not rebuild the All / type / category views.
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return apps.filter((app) => {
      if (!matchesType(app, type)) return false
      if (type === 'connected' && !connected[app.slug]) return false
      if (category !== 'all' && !(app.categories || []).includes(category)) return false
      if (!needle) return true
      const hay = [app.name, app.slug, app.description, ...(app.categories || [])].join(' ').toLowerCase()
      return hay.includes(needle)
    })
  }, [apps, q, type, category, type === 'connected' ? connected : null])

  const shown = useMemo(() => filtered.slice(0, visible), [filtered, visible])

  const grouped = useMemo(() => groupApps(shown), [shown])

  const oneClick = (DATA.counts.one_click || 0) + (DATA.counts.native || 0)
  const connectedCount = Object.keys(connected).length
  const expiredCount = Object.values(connected).filter((c) => c?.status === 'EXPIRED').length
  const hasMore = visible < filtered.length
  const connectedApps = useMemo(
    () => apps.filter((app) => Boolean(connected[app.slug])),
    [apps, connected],
  )
  const connectedGrouped = useMemo(() => groupApps(connectedApps), [connectedApps])


  const isNoAuth = useCallback(
    (app: CatalogApp) => app.connect === 'no_auth' || noAuth.has(app.slug),
    [noAuth],
  )

  const triggersBy = useMemo(() => {
    const map = new Map<string, TriggerItem[]>()
    for (const t of triggers) {
      const k = (t.toolkit || '').toLowerCase()
      map.set(k, [...(map.get(k) || []), t])
    }
    return map
  }, [triggers])

  const onToggleTrigger = useCallback(
    async (t: TriggerItem) => {
      setActionError(null)
      setBusyTrigger(triggerKey(t))
      setSaveKey(triggerKey(t))
      saveBegin()
      try {
        await api('/api/agent-lab/connections/trigger-pause', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trigger_id: t.trigger_id, routine_id: t.routine_id, paused: t.status === 'active' }),
        })
        await refreshStatus({ force: true })
        saveDone()
      } catch (err) {
        saveFail()
        setActionError(err instanceof Error ? err.message : 'Could not change the trigger')
      } finally {
        setBusyTrigger(null)
      }
    },
    [refreshStatus, saveBegin, saveDone, saveFail],
  )

  const onToggleAutoDo = useCallback(
    async (t: TriggerItem) => {
      setActionError(null)
      setBusyTrigger(triggerKey(t))
      setSaveKey(triggerKey(t))
      saveBegin()
      try {
        await api('/api/agent-lab/connections/trigger-auto-do', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trigger_id: t.trigger_id, routine_id: t.routine_id, auto_do: !(t.auto_do || t.auto_calls) }),
        })
        await refreshStatus({ force: true })
        saveDone()
      } catch (err) {
        saveFail()
        setActionError(err instanceof Error ? err.message : 'Could not change automatic actions')
      } finally {
        setBusyTrigger(null)
      }
    },
    [refreshStatus, saveBegin, saveDone, saveFail],
  )

  const onRetry = useCallback(
    async (id: number) => {
      setActionError(null)
      try {
        await api('/api/agent-lab/connections/trigger-retry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event_id: id }),
        })
        await refreshStatus({ force: true })
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Could not retry the event')
      }
    },
    [refreshStatus],
  )

  const onConnect = useCallback(
    async (app: CatalogApp) => {
      disconnectedApps.current.delete(app.slug)
      setDisconnectNotice(null)
      setConnectHint(null)
      setActionError(null)
      setConnectSuccess(null)
      clearOauthBanner()
      if (isNoAuth(app)) return
      if (app.connect === 'api_key') {
        setModalApp(app)
        setModalFields([])
        setModalGuide(null)
        setModalValues({})
        setModalError(null)
        setModalLoading(true)
        try {
          const data = await api<{
            fields?: AuthField[]
            auth_guide_url?: string | null
            hint_url?: string | null
            kind?: string
          }>(`/api/agent-lab/connections/auth-fields?toolkit=${encodeURIComponent(app.slug)}`)
          if (data.kind && data.kind !== 'api_key') {
            setModalApp(null)
            setActionError('This app does not use an API key. Try Connect again as a one-click sign-in.')
            return
          }
          setModalFields(data.fields || [])
          // A field that ships with a default (a regional base URL, an API type) starts filled in; secrets never do.
          setModalValues(
            Object.fromEntries(
              (data.fields || [])
                .filter((f) => f.is_secret === false && f.default != null && String(f.default).trim() !== '')
                .map((f) => [f.name, String(f.default)]),
            ),
          )
          setModalGuide(data.auth_guide_url || data.hint_url || null)
        } catch (err) {
          setModalError(err instanceof Error ? err.message : 'Could not load sign-in fields')
        } finally {
          setModalLoading(false)
        }
        return
      }
      setBusy(app.slug)
      try {
        const data = await api<{ url: string }>('/api/agent-lab/connections/link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ toolkit: app.slug }),
        })
        // Don't put noopener in the feature string: that makes the window reference null, so we
        // couldn't tell when the tab was closed, and a fallback would open a second tab.
        const popup = window.open(data.url, 'agentlab-connect', 'width=640,height=720')
        if (!popup) {
          window.open(data.url, '_blank', 'noopener,noreferrer')
        } else {
          try {
            popup.opener = null
          } catch {
            /* ignore */
          }
          // Event-driven: verify when the user returns to this tab (no interval polling).
          const onReturn = () => {
            if (document.visibilityState === 'hidden') return
            window.removeEventListener('focus', onReturn)
            document.removeEventListener('visibilitychange', onReturn)
            clearOauthBanner()
            oauthSlug.current = app.slug
            void verifyAndNote(app)
          }
          window.addEventListener('focus', onReturn)
          document.addEventListener('visibilitychange', onReturn)
        }
        oauthSlug.current = app.slug
        setOauthNote(
          `Finish signing in to ${app.name} in the new tab. This page will update when you come back. You'll see Composio on the sign-in screen — Composio is our secure connection partner.`,
        )
        oauthTimer.current = setTimeout(() => clearOauthBanner(), OAUTH_BANNER_MS)
      } catch (err) {
        // Even a failed link request is not proof the app is not connected (it may already be
        // connected, or a previous attempt may have landed). Check the real state first; only
        // show the error when the app genuinely is not connected.
        const result = await verifyConnection(app, { tries: 1 })
        if (result !== 'connected') {
          setActionError(err instanceof Error ? err.message : 'Could not start connect')
        }
      } finally {
        setBusy(null)
      }
    },
    [clearOauthBanner, isNoAuth, refreshStatus, verifyConnection, verifyAndNote],
  )

  // Chat sends https://transovo.ai/app/agent-lab/connections?connect=<app>: API-key apps open the key form right
  // away; sign-in apps need a click (browsers block pop-ups that a page opens by itself).
  const deepLinked = useRef(false)
  useEffect(() => {
    if (deepLinked.current || typeof window === 'undefined') return
    deepLinked.current = true
    const slug = (new URLSearchParams(window.location.search).get('connect') || '').trim().toLowerCase()
    if (!slug) return
    const app = apps.find((a) => a.slug === slug)
    if (!app) {
      setActionError(`No app called "${slug}" in the catalog. Search for it below.`)
      return
    }
    setQ(app.name)
    if (app.connect === 'api_key') void onConnect(app)
    else if (app.connect !== 'no_auth') setConnectHint(app)
  }, [apps, onConnect])

  // After sign-in the browser is sent back here (?connected=<app>). The return URL is NOT a verdict:
  // the sign-in provider may land here after showing its own error even when the account was created
  // (Outlook, 2026-12-06), and any status/error parameters on the return URL are ignored on purpose.
  // In the small sign-in window: close it — the page that opened it verifies the real state when it
  // closes. In a normal tab (a link sent in chat): verify the real state here and report only that.
  const signInReturned = useRef(false)
  useEffect(() => {
    if (signInReturned.current || typeof window === 'undefined') return
    signInReturned.current = true
    const done = (new URLSearchParams(window.location.search).get('connected') || '').trim().toLowerCase()
    if (!done) return
    window.history.replaceState(null, '', window.location.pathname)
    if (window.name === 'agentlab-connect') {
      window.close()
      return
    }
    const app = DATA.apps.find((a) => a.slug === done)
    if (app) void verifyAndNote(app)
    else void refreshStatus({ force: true })
  }, [refreshStatus, verifyAndNote])

  // W10: clicking Disconnect only opens the shared ConfirmDialog; the
  // disconnect itself runs in performDisconnect after the user confirms.
  const onDisconnect = useCallback((app: CatalogApp) => {
    setDisconnectApp(app)
  }, [])

  const performDisconnect = useCallback(async () => {
    const app = disconnectApp
    if (!app || busy) return
    setActionError(null)
    setConnectSuccess(null)
    setBusy(app.slug)
    try {
      const result = await api<{ ok?: boolean; error?: string } | null>('/api/agent-lab/connections/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolkit: app.slug }),
      })
      if (result && (result.ok === false || result.error)) throw new Error('Disconnect failed')
      disconnectedApps.current.add(app.slug)
      setConnected((prev) => {
        const next = { ...prev }
        delete next[app.slug]
        return next
      })
      setDisconnectApp(null)
      setDisconnectNotice(app.name + ' disconnected.')
      await refreshStatus({ force: true })
    } catch {
      setDisconnectApp(null)
      setDisconnectNotice(null)
      setActionError('Could not disconnect ' + app.name + '. It is still connected. Please try again.')
    } finally {
      setBusy(null)
    }
  }, [disconnectApp, refreshStatus, busy])

  const clearFilters = useCallback(() => {
    setQ('')
    setType('all')
    setCategory('all')
  }, [])

  async function submitApiKey() {
    if (!modalApp) return
    const fields: Record<string, string> = {}
    for (const f of modalFields) {
      const v = (modalValues[f.name] || '').trim()
      if (!v && f.required !== false) {
        setModalError(`Enter ${f.display_name || f.name}`)
        return
      }
      if (v) fields[f.name] = v
    }
    setModalSubmitting(true)
    setModalError(null)
    try {
      await api('/api/agent-lab/connections/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolkit: modalApp.slug, fields }),
      })
      setModalValues({})
      const app = modalApp
      setModalApp(null)
      // A success response is confirmed against the real state too; if it is not visible yet the
      // list refresh below still runs and no error is shown either way.
      const result = await verifyConnection(app, { tries: 3 })
      if (result !== 'connected') await refreshStatus({ force: true })
    } catch (err) {
      // The connect call can come back with an error after the app actually connected. Check the
      // real connection state before showing that error — if the app is connected, it worked.
      const result = await verifyConnection(modalApp, { tries: 2 })
      if (result === 'connected') {
        setModalValues({})
        setModalApp(null)
      } else {
        setModalError(err instanceof Error ? err.message : 'Could not connect')
      }
    } finally {
      setModalSubmitting(false)
    }
  }

  const moreRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = moreRef.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible((n) => n + PAGE_SIZE)
      },
      { rootMargin: '400px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, shown.length])

  return (
    <div className="flex flex-col gap-6">
      <SlackConnectionCard />
      <KpiGrid cols={4}>
        <Kpi label="Connected" value={statusLoading ? '—' : connectedCount} icon={Plug} tone={connectedCount ? 'success' : 'neutral'} loading={statusLoading} sub="Apps your agent can use" />
        <Kpi
          label="App triggers"
          value={`${triggers.filter((t) => t.status === 'active').length} on`}
          icon={Zap}
          sub={`${triggers.filter((t) => t.status === 'paused').length} paused · switch them under each app`}
        />
        <Kpi
          label="Need reconnect"
          value={expiredCount + triggers.filter((t) => t.status === 'needs_reconnect').length}
          icon={RefreshCw}
          tone={expiredCount + triggers.filter((t) => t.status === 'needs_reconnect').length ? 'warning' : 'neutral'}
          sub={expiredCount ? 'Sign in again to keep them working' : 'All signed in'}
        />
        <Kpi label="Apps available" value={DATA.included.toLocaleString()} icon={LayoutGrid} sub={`${oneClick.toLocaleString()} one-click · ${(DATA.counts.api_key || 0).toLocaleString()} API key`} />
      </KpiGrid>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Connections are securely handled by Composio; you&apos;ll see Composio on the sign-in screen. One-click apps open a secure sign-in tab. API-key apps ask for the key on this page, and it is never shown in the address bar. Apps that need no setup are marked Ready.
        </span>
      </p>

      {statusError ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          Could not load connection status: {statusError}{' '}
          <Button variant="custom" type="button" className="underline" onClick={() => void refreshStatus({ force: true })}>
            Retry
          </Button>
        </p>
      ) : null}
      {actionError ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {actionError}
        </p>
      ) : null}
      {disconnectNotice ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground" role="status" data-testid="disconnect-success">
          <p>{disconnectNotice}</p>
          <Button type="button" size="xs" variant="ghost" onClick={() => setDisconnectNotice(null)} className="max-md:h-11">Dismiss</Button>
        </div>
      ) : null}
      {connectSuccess ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-sm" role="status">
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
            <span>{connectSuccess} is connected — verified just now. Your agent can use it.</span>
          </p>
          <Button variant="custom" type="button" className="shrink-0 text-xs underline" onClick={() => setConnectSuccess(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}
      {connectHint ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
          <p>Connect {connectHint.name}: click to open its secure sign-in.</p>
          <Button type="button" size="sm" onClick={() => void onConnect(connectHint)}>
            Connect {connectHint.name}
          </Button>
        </div>
      ) : null}
      {triggers.length || dead.length ? (
        <section className={cn('flex flex-col gap-2 text-sm', dead.length && 'rounded-lg border px-3 py-3')} aria-label="App triggers">
          {dead.length ? (
            <ul className="flex flex-col gap-1.5">
              {dead.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-3 rounded-md bg-destructive/5 px-2 py-1.5 text-xs">
                  <span>
                    <span className="font-medium">Not handled: {triggerLabel(d.slug || 'event')}</span>
                    {d.toolkit ? ` (${d.toolkit})` : ''} — {d.error || 'failed 3 times'}
                  </span>
                  <Button variant="custom" type="button" className="shrink-0 underline" onClick={() => void onRetry(d.id)}>
                    Retry
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {oauthNote ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-foreground">
          <p>{oauthNote}</p>
          <Button variant="custom" type="button" className="shrink-0 text-xs underline" onClick={clearOauthBanner}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="relative w-full max-w-xl">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search apps"
            aria-label="Search apps"
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Connection type" className="flex flex-wrap gap-1.5">
            {TYPE_FILTERS.map((f) => (
              <Button variant="custom"
                key={f.id}
                type="button"
                role="tab"
                aria-selected={type === f.id}
                onClick={() => setType(f.id)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  type === f.id
                    ? 'border-foreground bg-foreground text-background'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label}
              </Button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Category
            <NativeSelect
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Showing {shown.length.toLocaleString()} of {filtered.length.toLocaleString()}
          {filtered.length !== DATA.included ? ` (filtered from ${DATA.included.toLocaleString()})` : ''} apps
        </p>
      </div>

      {type === 'all' && (statusLoading || connectedApps.length) ? (
        <section className="flex flex-col gap-4" aria-label="Connected apps">
          <h2 className="text-section-title font-semibold">Connected</h2>
          {statusLoading && !connectedApps.length ? (
            <p className="text-sm text-muted-foreground">Loading status…</p>
          ) : (
            connectedGrouped.map((group) => (
              <div key={group.name} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold capitalize">{group.name}</h3>
                <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
                  {group.apps.map((app) => (
                    <ConnectedRow
                      key={`connected-${app.source}-${app.slug}`}
                      app={app}
                      ready={isNoAuth(app)}
                      on={Boolean(connected[app.slug]) && connected[app.slug]?.status !== 'EXPIRED'}
                      busy={busy === app.slug}
                      expired={connected[app.slug]?.status === 'EXPIRED'}
                      missing={connected[app.slug]?.missing || NO_MISSING}
                      connectedAt={connected[app.slug]?.connected_at}
                      triggers={triggersBy.get(app.slug) || NO_TRIGGERS}
                      busyTrigger={busyTrigger}
                      saveStatus={triggerSaveStatus}
                      saveKey={saveKey}
                      onConnect={onConnect}
                      onDisconnect={onDisconnect}
                      onToggleTrigger={onToggleTrigger}
                      onToggleAutoDo={onToggleAutoDo}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      ) : null}

      {filtered.length === 0 && !(type === 'all' && connectedApps.length) ? (
        <EmptyState
          icon={Search}
          title="No apps match those filters"
          description="Nothing in the catalogue matches the current search, type and category together. Clear them to see every app again."
          action={
            <Button type="button" variant="outline" onClick={clearFilters} className="max-md:h-11">
              Clear search &amp; filters
            </Button>
          }
        />
      ) : filtered.length === 0 ? null : (
        <div className="flex flex-col gap-8">
          {grouped.map((group) => (
            <section key={group.name} className="flex flex-col gap-3">
              <h2 className="text-section-title font-semibold capitalize">{group.name}</h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {group.apps.map((app) => (
                  <AppCard
                    key={`${app.source}-${app.slug}`}
                    app={app}
                    ready={isNoAuth(app)}
                    on={Boolean(connected[app.slug]) && connected[app.slug]?.status !== 'EXPIRED'}
                    busy={busy === app.slug}
                    expired={connected[app.slug]?.status === 'EXPIRED'}
                    missing={connected[app.slug]?.missing || NO_MISSING}
                    triggers={triggersBy.get(app.slug) || NO_TRIGGERS}
                    busyTrigger={busyTrigger}
                    saveStatus={triggerSaveStatus}
                    saveKey={saveKey}
                    onConnect={onConnect}
                    onDisconnect={onDisconnect}
                    onToggleTrigger={onToggleTrigger}
                    onToggleAutoDo={onToggleAutoDo}
                  />
                ))}
              </ul>
            </section>
          ))}
          {hasMore ? (
            <div ref={moreRef} className="flex justify-center">
              <Button type="button" variant="outline" onClick={() => setVisible((n) => n + PAGE_SIZE)}>
                Show more ({(filtered.length - visible).toLocaleString()} left)
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={disconnectApp !== null}
        title={disconnectApp ? `Disconnect ${disconnectApp.name}?` : 'Disconnect app?'}
        description={
          disconnectApp
            ? `Your agent will not be able to use ${disconnectApp.name} until you connect it again. Automations and triggers that rely on it will stop working. You can reconnect it at any time from this page.`
            : undefined
        }
        confirmLabel="Disconnect"
        destructive
        busy={disconnectApp ? busy === disconnectApp.slug : false}
        onConfirm={() => void performDisconnect()}
        onClose={() => {
          if (!busy) setDisconnectApp(null)
        }}
      />

      <Dialog
        open={modalApp !== null}
        onOpenChange={(open) => {
          if (!open && !modalSubmitting) {
            setModalApp(null)
            setModalValues({})
            setModalError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Connect {modalApp?.name}</DialogTitle>
            <DialogDescription>
              Your key is sent securely to the agent host and is never shown in the address bar or stored in the
              browser.
            </DialogDescription>
          </DialogHeader>
          {modalLoading ? (
            <p className="text-sm text-muted-foreground">Loading fields…</p>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                void submitApiKey()
              }}
            >
              {modalFields.map((f) => (
                <div key={f.name} className="flex flex-col gap-1.5">
                  <Label htmlFor={`conn-field-${f.name}`}>
                    {f.display_name || f.name}
                    {f.required === false ? '' : ' (required)'}
                  </Label>
                  <Input
                    id={`conn-field-${f.name}`}
                    name={f.name}
                    type={f.is_secret === false ? 'text' : 'password'}
                    autoComplete="off"
                    value={modalValues[f.name] || ''}
                    onChange={(e) => setModalValues((prev) => ({ ...prev, [f.name]: e.target.value }))}
                    required={f.required !== false}
                  />
                  {f.description ? <p className="text-xs text-muted-foreground">{f.description}</p> : null}
                </div>
              ))}
              {modalGuide ? (
                <p className="text-xs">
                  <a href={modalGuide} target="_blank" rel="noopener noreferrer" className="underline">
                    Where do I find my key?
                  </a>
                </p>
              ) : null}
              {modalError ? <p className="text-sm text-destructive">{modalError}</p> : null}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setModalApp(null)} disabled={modalSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" disabled={modalSubmitting || modalLoading || modalFields.length === 0}>
                  {modalSubmitting ? 'Connecting…' : 'Connect'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
