'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight,
  AtSign,
  CheckCircle2,
  ChevronDown,
  Hash,
  LockKeyhole,
  MessageSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { CopyAction } from '@/components/agent-lab/copy-action'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  emptySlackState,
  isResolvedSlackChannel,
  isSlackMemberId,
  normalizeSlackState,
  resolveSlackChannel,
  slackApi,
  SLACK_API,
  slackErrorMessage,
  slackRouteLabel,
  slackSettings,
  type SlackAgent,
  type SlackChannel,
  type SlackProject,
  type SlackRoute,
  type SlackSettings,
  type SlackState,
} from '@/lib/agent-lab/slack-connection'
import { cn } from '@/lib/utils'

const TOUCH = 'max-md:min-h-11 max-md:min-w-11'
const NONE = '__none__'
const SWITCH_TOUCH = 'max-md:after:-inset-x-[7px] max-md:after:-inset-y-[14px]'
const SAVED = 'Saved • enter new value to rotate'

const SCOPES = [
  'app_mentions:read', 'chat:write', 'channels:history', 'groups:history', 'im:history',
  'mpim:history', 'channels:read', 'groups:read', 'im:read', 'users:read', 'files:read',
  'files:write', 'reactions:write', 'assistant:write',
]
const EVENTS = [
  'app_mention', 'message.im', 'message.channels', 'message.groups', 'message.mpim',
  'app_uninstalled', 'tokens_revoked', 'agent_session_stopped',
]

type Feedback = { kind: 'success' | 'error' | 'info'; text: string }

function SlackLogo() {
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#1652f0]/15 bg-background shadow-sm">
      <svg viewBox="0 0 122.8 122.8" className="size-6">
        <path fill="#E01E5A" d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9v12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V77.6z" />
        <path fill="#36C5F0" d="M45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9H45.2zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9h32.3z" />
        <path fill="#2EB67D" d="M97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97V45.2zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9v32.3z" />
        <path fill="#ECB22E" d="M77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97h12.9zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H77.6z" />
      </svg>
    </span>
  )
}

function Choice({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Select…',
  disabled = false,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  disabled?: boolean
}) {
  const selected = options.find((o) => o.value === value)
  return (
    <Select
      value={value || null}
      onValueChange={(v) => {
        if (typeof v === 'string') onChange(v)
      }}
      disabled={disabled}
    >
      <SelectTrigger id={id} aria-label={label} className={cn('w-full min-w-0', TOUCH)}>
        <SelectValue>
          <span className={cn('block truncate', !selected && 'text-muted-foreground')}>
            {selected?.label || placeholder}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="max-md:min-h-11">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Notice({ feedback, onDismiss }: { feedback: Feedback; onDismiss?: () => void }) {
  return (
    <div
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-[13px] leading-5',
        feedback.kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
        feedback.kind === 'error' && 'border-destructive/25 bg-destructive/5 text-destructive',
        feedback.kind === 'info' && 'border-primary/15 bg-primary/5 text-foreground',
      )}
    >
      <span className="flex min-w-0 items-start gap-2">
        {feedback.kind === 'success' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : null}
        <span className="break-words">{feedback.text}</span>
      </span>
      {onDismiss ? (
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Dismiss Slack message" onClick={onDismiss} className={cn('-my-1 shrink-0', TOUCH)}>
          <X />
        </Button>
      ) : null}
    </div>
  )
}

function UrlRow({ label, url, empty }: { label: string; url: string; empty: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 px-3.5 py-3 @lg:flex-row @lg:items-center @lg:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground">{label}</p>
        {url ? (
          <code className="mt-1 block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{url}</code>
        ) : (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{empty}</p>
        )}
      </div>
      <CopyAction
        text={url}
        label={`Copy ${label}`}
        disabled={!url}
        className="self-start border border-border bg-background px-2.5 @lg:self-center max-md:min-h-11 max-md:min-w-11"
      />
    </div>
  )
}

function CodeList({ values }: { values: string[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {values.map((v) => (
        <Badge key={v} variant="outline" className="h-auto max-w-full bg-background py-0.5 font-mono text-[11px] font-normal whitespace-normal [overflow-wrap:anywhere]">
          {v}
        </Badge>
      ))}
    </div>
  )
}

type Draft = {
  original: string | null
  kind: 'channel' | 'DM'
  channel: string
  agent: string
  project: string
  requireMention: boolean
  updates: boolean
  manual: boolean
}

export function SlackConnectionCard() {
  const uid = useId()
  const id = (name: string) => `${uid}-${name}`
  const [state, setState] = useState<SlackState>(emptySlackState)
  const stateRef = useRef(state)
  const [loading, setLoading] = useState(true)
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const busyRef = useRef(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [testFeedback, setTestFeedback] = useState<Feedback | null>(null)
  const [tab, setTab] = useState('oauth')
  const [manageOpen, setManageOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(true)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [token, setToken] = useState('')
  const [secret, setSecret] = useState('')
  const [installerId, setInstallerId] = useState('')
  const [agents, setAgents] = useState<SlackAgent[]>([])
  const [projects, setProjects] = useState<SlackProject[]>([])
  const [channels, setChannels] = useState<SlackChannel[]>([])
  const [directoryError, setDirectoryError] = useState('')
  const [channelError, setChannelError] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [userInput, setUserInput] = useState('')
  const [userError, setUserError] = useState('')
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [removeRoute, setRemoveRoute] = useState<SlackRoute | null>(null)

  const commit = (next: SlackState) => {
    stateRef.current = next
    setState(next)
  }

  useEffect(() => {
    let active = true
    const params = new URLSearchParams(window.location.search)
    const callback = params.get('slack')

    void slackApi.status().then(
      (next) => {
        if (!active) return
        commit(next)
        setAvailable(true)
        if (next.mode === 'manual') setTab('manual')
        if (callback === 'connected') {
          setFeedback(
            next.status === 'connected'
              ? { kind: 'success', text: `Slack is connected${next.team_name ? ' to ' + next.team_name : ''}. Choose which agents answer your channels and direct messages.` }
              : { kind: 'error', text: 'Slack did not finish connecting. Please try again.' },
          )
        } else if (callback === 'error' || callback === 'cancelled' || callback === 'denied') {
          setFeedback({ kind: 'error', text: 'Slack connection was cancelled or could not be completed. Try Add to Slack again, or use Manual Setup.' })
        }
      },
      (error) => {
        if (!active) return
        setAvailable(false)
        setFeedback({
          kind: 'info',
          text: callback === 'error'
            ? 'Slack connection was cancelled or could not be completed. ' + slackErrorMessage(error)
            : slackErrorMessage(error),
        })
      },
    ).finally(() => {
      if (active) setLoading(false)
    })

    void slackApi.agents().then(
      (items) => { if (active) setAgents(items) },
      () => { if (active) setDirectoryError('Could not load your agents. Reload the page to try again.') },
    )
    void slackApi.projects().then(
      (items) => { if (active) setProjects(items) },
      () => { if (active) setDirectoryError((prev) => prev || 'Could not load your projects. You can still map channels without a project.') },
    )

    return () => { active = false }
  }, [])

  // Clean callback parameters after both Strict Mode mounts have had a chance to read them.
  useEffect(() => {
    if (loading) return
    const url = new URL(window.location.href)
    if (!url.searchParams.has('slack')) return
    url.searchParams.delete('slack')
    url.searchParams.delete('slack_error')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }, [loading])

  const connected = state.status === 'connected'
  const connectionKey = connected ? `${state.install_id}:${state.team_name}:${state.mode}` : ''
  useEffect(() => {
    let active = true
    if (!connectionKey) {
      setChannels([])
      setChannelError('')
      return
    }
    void slackApi.channels().then(
      (items) => {
        if (active) {
          setChannels(items)
          setChannelError('')
        }
      },
      () => {
        if (active) {
          setChannels([])
          setChannelError('Could not load Slack channels. You can still enter a channel ID or name.')
        }
      },
    )
    return () => { active = false }
  }, [connectionKey])

  async function run(name: string, action: () => Promise<void>, onError?: (message: string) => void): Promise<boolean> {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(name)
    try {
      await action()
      return true
    } catch (error) {
      const message = slackErrorMessage(error)
      if (onError) onError(message)
      else setFeedback({ kind: 'error', text: message })
      return false
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  async function applyResponse(response: Record<string, unknown>, fallback: SlackState, fresh = false) {
    const base = fresh ? emptySlackState() : fallback
    const hasState = ['status', 'connected', 'install', 'connection', 'routes'].some((key) => key in response)
    if (hasState) {
      commit(normalizeSlackState(response, base))
      return
    }
    commit(base)
    try {
      commit(await slackApi.status())
    } catch {
      setFeedback({ kind: 'info', text: 'Your change was saved, but the latest Slack status could not be loaded. Reload the page to see it.' })
    }
  }

  async function retry() {
    await run('retry', async () => {
      commit(await slackApi.status())
      setAvailable(true)
      setFeedback(null)
    })
  }

  const rotating = state.mode === 'manual' && state.status !== 'disconnected'

  async function saveManual(e: React.FormEvent) {
    e.preventDefault()
    if (!available || busyRef.current) return
    const t = token.trim()
    const s = secret.trim()
    if (!t || !s) {
      setFeedback({ kind: 'error', text: 'Enter both your Slack Bot Token and Signing Secret.' })
      return
    }
    if (s.length < 16) {
      setFeedback({ kind: 'error', text: 'Enter the full Signing Secret from your Slack app. It must be at least 16 characters.' })
      return
    }
    if (!rotating && state.status === 'disconnected' && installerId.trim() && !isSlackMemberId(installerId)) {
      setFeedback({ kind: 'error', text: 'Enter your Slack member ID, which starts with U or W.' })
      return
    }
    if (t && !t.startsWith('xoxb-')) {
      setFeedback({ kind: 'error', text: 'Use a Bot User OAuth Token that starts with xoxb-.' })
      return
    }
    setFeedback(null)
    setTestFeedback(null)
    await run('install', async () => {
      const response = await slackApi.install(t, s, stateRef.current, installerId)
      setToken('')
      setSecret('')
      setInstallerId('')
      const previous = rotating ? stateRef.current : emptySlackState()
      const fallback: SlackState = {
        ...previous,
        status: 'connected',
        mode: 'manual',
        bot_token_saved: true,
        signing_secret_saved: true,
      }
      setFeedback({ kind: 'success', text: 'Slack credentials saved securely.' })
      await applyResponse(response, fallback, !rotating)
      setManageOpen(true)
      setTab('manual')
    })
  }

  async function testConnection() {
    setTestFeedback(null)
    await run(
      'test',
      async () => {
        const result = await slackApi.test()
        const team = typeof result.teamName === 'string' ? result.teamName : stateRef.current.team_name
        setTestFeedback({ kind: 'success', text: `Connection verified${team ? ' — ' + team : ''}. Your agents can communicate with Slack.` })
      },
      (message) => setTestFeedback({ kind: 'error', text: message }),
    )
  }

  async function disconnect() {
    await run('disconnect', async () => {
      const response = await slackApi.disconnect()
      commit(normalizeSlackState(response, emptySlackState()))
      // A successful disconnect always clears the previous installation locally.
      if (stateRef.current.status !== 'disconnected') commit(emptySlackState())
      setToken('')
      setSecret('')
      setUserInput('')
      setDraft(null)
      setChannels([])
      setTestFeedback(null)
      setConfirmDisconnect(false)
      setManageOpen(false)
      // Get fresh personal URLs for the next manual installation.
      try {
        commit(await slackApi.status())
      } catch {
        // The disconnect succeeded; a later page load will retrieve new setup URLs.
      }
      setTab('oauth')
      setFeedback({ kind: 'success', text: 'Slack conversations disconnected. Your saved Slack credentials and channel mappings were removed.' })
    })
  }

  async function saveSettings(next: SlackSettings, message: string, onError?: (message: string) => void) {
    setFeedback(null)
    return run(
      'settings',
      async () => {
        const response = await slackApi.save(next)
        const fallback = { ...stateRef.current, ...next }
        commit(normalizeSlackState(response, fallback))
        setFeedback({ kind: 'success', text: message })
      },
      onError,
    )
  }

  function toggle(key: 'approvals_in_slack' | 'require_mention' | 'post_responsibility_updates', value: boolean) {
    const current = slackSettings(stateRef.current)
    const next: SlackSettings = { ...current, [key]: value }
    if (key === 'require_mention') {
      next.routes = current.routes.map((r) => ({ ...r, require_mention: r.channel_id === 'DM' ? false : value }))
    } else if (key === 'post_responsibility_updates') {
      next.routes = current.routes.map((r) => ({ ...r, post_responsibility_updates: value }))
    }
    void saveSettings(next, 'Slack preferences saved.')
  }

  function openMapping(route?: SlackRoute, kind: 'channel' | 'DM' = 'channel') {
    setDraftError('')
    if (route) {
      setDraft({
        original: route.channel_id,
        kind: route.channel_id === 'DM' ? 'DM' : 'channel',
        channel: route.channel_id === 'DM' ? '' : route.channel_id,
        agent: route.agent_id,
        project: route.project_slug || NONE,
        requireMention: route.require_mention,
        updates: route.post_responsibility_updates,
        manual: route.channel_id !== 'DM' && !channels.some((c) => c.id === route.channel_id),
      })
    } else {
      setDraft({
        original: null,
        kind,
        channel: '',
        agent: (agents.find((a) => a.is_default) || agents[0])?.id || '',
        project: NONE,
        requireMention: kind === 'DM' ? false : state.require_mention,
        updates: state.post_responsibility_updates,
        manual: channels.length === 0,
      })
    }
  }

  async function saveMapping(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || !connected) return
    let target = draft.kind === 'DM'
      ? { channel_id: 'DM', channel_name: '' }
      : resolveSlackChannel(draft.channel, channels)
    if (!target) {
      setDraftError('Choose a Slack channel or enter its ID or name.')
      return
    }
    if (!isResolvedSlackChannel(target.channel_id)) {
      try {
        const latest = await slackApi.channels()
        setChannels(latest)
        target = resolveSlackChannel(draft.channel, latest)
      } catch {
        setDraftError('Could not look up that channel name. Enter the channel ID from Slack’s channel details.')
        return
      }
      if (!target || !isResolvedSlackChannel(target.channel_id)) {
        setDraftError('That channel was not found. Check its name, or enter the channel ID from Slack’s channel details.')
        return
      }
    }
    if (draft.original === target.channel_id && !target.channel_name) {
      const existing = stateRef.current.routes.find((r) => r.channel_id === draft.original)
      if (existing) target = { ...target, channel_name: existing.channel_name }
    }
    if (!draft.agent || !agents.some((a) => a.id === draft.agent)) {
      setDraftError('Choose an agent for this conversation.')
      return
    }
    const current = slackSettings(stateRef.current)
    const duplicate = current.routes.some(
      (r) => r.channel_id !== draft.original &&
        (r.channel_id === target.channel_id ||
          (target.channel_name && r.channel_name && r.channel_name.toLowerCase() === target.channel_name.toLowerCase())),
    )
    if (duplicate) {
      setDraftError('This Slack conversation already has a mapping. Edit the existing mapping instead.')
      return
    }
    const route: SlackRoute = {
      ...target,
      agent_id: draft.agent,
      project_slug: draft.project && draft.project !== NONE ? draft.project : null,
      require_mention: draft.kind === 'DM' ? false : draft.requireMention,
      post_responsibility_updates: draft.updates,
    }
    const routes = draft.original !== null
      ? current.routes.map((r) => (r.channel_id === draft.original ? route : r))
      : [...current.routes, route]
    setDraftError('')
    const ok = await saveSettings(
      { ...current, routes },
      `${slackRouteLabel(route)} mapping saved.`,
      setDraftError,
    )
    if (ok) setDraft(null)
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault()
    if (!connected || busyRef.current) return
    const value = userInput.trim().toUpperCase()
    if (!value) {
      setUserError('Enter a Slack member ID.')
      return
    }
    if (!isSlackMemberId(value)) {
      setUserError('Enter a Slack member ID starting with U or W, such as U012AB3CD. Find it in the member’s Slack profile.')
      return
    }
    const current = slackSettings(stateRef.current)
    if (current.allowed_slack_user_ids.some((u) => u.toLowerCase() === value.toLowerCase())) {
      setUserError('This Slack member is already allowed.')
      return
    }
    setUserError('')
    const ok = await saveSettings(
      { ...current, allowed_slack_user_ids: [...current.allowed_slack_user_ids, value] },
      'Allowed Slack members updated.',
      setUserError,
    )
    if (ok) setUserInput('')
  }

  const disabled = !connected || !available || busy !== null
  const hasDm = state.routes.some((r) => r.channel_id === 'DM')
  const defaultAgent = agents.find((a) => a.is_default)
  const statusLabel = loading
    ? 'Checking…'
    : connected
      ? 'Connected'
      : state.status === 'revoked'
        ? 'Reconnect needed'
        : state.status === 'error'
          ? 'Connection error'
          : 'Not connected'

  const setup = (
    <Tabs
      value={tab}
      onValueChange={(value) => { if (typeof value === 'string') setTab(value) }}
      className="min-w-0 gap-4"
    >
      <TabsList aria-label="Slack connection method" className="grid w-full grid-cols-2 @2xl:w-[360px] max-md:group-data-horizontal/tabs:h-auto max-md:h-auto">
        <TabsTrigger value="oauth" className={TOUCH}>Add to Slack</TabsTrigger>
        <TabsTrigger value="manual" className={TOUCH}>Manual Setup</TabsTrigger>
      </TabsList>

      <TabsContent value="oauth" keepMounted>
        <div className="grid gap-5 @2xl:grid-cols-[1.15fr_1fr] @2xl:items-center @2xl:gap-8">
          <div className="min-w-0">
            <h4 className="text-[15px] font-semibold tracking-tight text-foreground">Bring your agents into Slack</h4>
            <p className="mt-1.5 max-w-lg text-[13px] leading-6 text-muted-foreground">
              Connect your workspace in about a minute. Your team can ask agents for help in channels or direct messages, and every reply stays in the same thread.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="lg"
                disabled={!available || loading || busy !== null || !state.oauth_available}
                onClick={() => window.location.assign(SLACK_API.oauthStart + '?' + new URLSearchParams({ returnTo: '/app/agent-lab/connections' }).toString())}
                className={cn('max-md:w-full', TOUCH)}
              >
                Add to Slack <ArrowRight data-icon="inline-end" />
              </Button>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <LockKeyhole className="size-3.5" /> Secure sign-in with Slack
              </span>
            </div>
            {available && !state.oauth_available ? (
              <p className="mt-3 text-xs leading-5 text-muted-foreground">One-click connection is not available yet. Use Manual Setup to connect your own Slack app.</p>
            ) : null}
          </div>
          <ol className="grid gap-3 rounded-xl border border-[#1652f0]/10 bg-[#f3f7ff]/80 p-4 dark:border-primary/20 dark:bg-primary/5">
            {[
              ['Approve your workspace', 'Choose the Slack workspace your agents will join.'],
              ['Map channels to agents', 'Give each channel and your direct messages the right agent.'],
              ['Invite the bot', 'Use /invite @Transovo in each channel you map.'],
            ].map(([title, description], i) => (
              <li key={title} className="flex items-start gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-primary/15 bg-background text-[11px] font-semibold text-primary">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-foreground">{title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </TabsContent>

      <TabsContent value="manual" keepMounted className="space-y-5">
        <div className="grid gap-5 @3xl:grid-cols-2 @3xl:gap-6">
          <div className="min-w-0 space-y-5">
            <form onSubmit={saveManual} className="space-y-4" autoComplete="off">
              <div>
                <h4 className="text-[15px] font-semibold tracking-tight">Use your own Slack app</h4>
                <p className="mt-1 text-[13px] leading-5 text-muted-foreground">Credentials are encrypted when saved and are never shown again.</p>
              </div>
              {[
                { key: 'token', label: 'Bot Token', value: token, set: setToken, saved: rotating && state.bot_token_saved, placeholder: 'xoxb-…', hint: 'Find this under OAuth & Permissions in your Slack app.' },
                { key: 'secret', label: 'Signing Secret', value: secret, set: setSecret, saved: rotating && state.signing_secret_saved, placeholder: 'Enter your signing secret', hint: 'Find this under Basic Information → App Credentials.' },
              ].map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={id(field.key)} className="text-[13px]">{field.label}</Label>
                    {field.saved ? <Badge variant="secondary"><LockKeyhole /> Saved ••••••••</Badge> : null}
                  </div>
                  <Input
                    id={id(field.key)}
                    type="password"
                    value={field.value}
                    onChange={(e) => field.set(e.target.value)}
                    placeholder={field.saved ? SAVED : field.placeholder}
                    autoComplete="new-password"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={busy !== null}
                    aria-describedby={id(field.key + '-hint')}
                    className={TOUCH}
                  />
                  <p id={id(field.key + '-hint')} className="text-xs leading-5 text-muted-foreground">
                    {field.saved ? SAVED + '. Re-enter both credentials to rotate them.' : field.hint}
                  </p>
                </div>
              ))}
              {state.status === 'disconnected' ? (
                <div className="space-y-1.5">
                  <Label htmlFor={id('installer')} className="text-[13px]">Your Slack member ID (optional)</Label>
                  <Input
                    id={id('installer')}
                    value={installerId}
                    onChange={(e) => setInstallerId(e.target.value)}
                    placeholder="U012AB3CD"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    disabled={busy !== null}
                    aria-describedby={id('installer-hint')}
                    className={TOUCH}
                  />
                  <p id={id('installer-hint')} className="text-xs leading-5 text-muted-foreground">
                    Restrict access to yourself initially. If left empty, all workspace members can message your agents until you add allowed users.
                  </p>
                </div>
              ) : null}
              <Button type="submit" disabled={!available || loading || busy !== null} className={cn('max-md:w-full', TOUCH)}>
                {busy === 'install' ? 'Saving credentials…' : rotating ? 'Save new credentials' : 'Connect Slack app'}
              </Button>
            </form>

            <div className="overflow-hidden rounded-xl border border-border bg-[#f6f9ff]/70 dark:bg-muted/20">
              <UrlRow
                label="Events URL"
                url={state.mode === 'oauth' ? '' : state.events_url}
                empty="Your personal Events URL will appear here after you save your Slack app credentials."
              />
              <div className="border-t border-border">
                <UrlRow
                  label="Interactivity URL"
                  url={state.mode === 'oauth' ? '' : state.interactions_url}
                  empty="Your personal Interactivity URL will appear here after you save your Slack app credentials."
                />
              </div>
            </div>
          </div>

          <Collapsible open={guideOpen} onOpenChange={setGuideOpen} className="min-w-0 self-start rounded-xl border border-[#1652f0]/10 bg-[#f3f7ff]/70 dark:border-primary/20 dark:bg-primary/5">
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" className={cn('h-auto w-full justify-between px-4 py-3.5 text-left whitespace-normal', TOUCH)} />}
            >
              <span>
                <span className="block text-[13px] font-semibold text-foreground">5-minute Slack App setup</span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">One Slack app can serve all of your agents</span>
              </span>
              <ChevronDown className={cn('size-4 shrink-0 transition-transform', guideOpen && 'rotate-180')} />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ol className="space-y-4 px-4 pt-1 pb-4 text-xs leading-5 text-muted-foreground">
                <li className="flex gap-3">
                  <span className="font-semibold text-primary">1.</span>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">Create your Slack app</p>
                    <p>Open <a href="https://api.slack.com/apps" target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-medium text-primary underline-offset-2 hover:underline max-md:min-h-11">Slack API apps</a> and create an app in your workspace, or use an existing one. Enable Agents if available.</p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="font-semibold text-primary">2.</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-foreground">Add bot token scopes</p>
                      <CopyAction text={SCOPES.join(', ')} label="Copy scopes" className="max-md:min-h-11 max-md:min-w-11" />
                    </div>
                    <p>In OAuth &amp; Permissions, add these Bot Token Scopes.</p>
                    <CodeList values={SCOPES} />
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="font-semibold text-primary">3.</span>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">Subscribe to events and enable interactivity</p>
                    <p>Paste the Events URL into Event Subscriptions and the Interactivity URL into Interactivity &amp; Shortcuts. Leave Socket Mode off.</p>
                    <CodeList values={EVENTS} />
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="font-semibold text-primary">4.</span>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">Enable direct messages</p>
                    <p>In App Home, turn on the Messages tab and allow users to send messages from it. No slash commands are required.</p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="font-semibold text-primary">5.</span>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">Install and connect</p>
                    <p>Install the app to your workspace, paste its Bot User OAuth Token and Signing Secret here, then invite the bot to your channels with <code className="font-mono text-foreground">/invite @your-bot</code>.</p>
                  </div>
                </li>
              </ol>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </TabsContent>
    </Tabs>
  )

  const controls = [
    {
      key: 'approvals_in_slack' as const,
      title: 'Send Approve/Reject cards in Slack',
      description: 'Review sensitive actions with buttons in Slack. When off, Slack sends a link to the conversation in Transovo.',
    },
    {
      key: 'require_mention' as const,
      title: 'Require @mention in channels',
      description: 'Applies to all mapped channels. Direct messages and replies in existing agent threads never need a mention.',
    },
    {
      key: 'post_responsibility_updates' as const,
      title: 'Post Responsibility updates',
      description: 'Applies to all mappings. Post completed responsibility updates so your team can continue the conversation in Slack.',
    },
  ]

  return (
    <Card
      data-testid="slack-connection-card"
      aria-labelledby={id('title')}
      role="region"
      className="@container w-full min-w-0 gap-0 border border-[#1652f0]/15 bg-card py-0 shadow-[0_8px_30px_-18px_rgba(22,82,240,0.28)] ring-0"
    >
      <div className="flex flex-col gap-4 border-b border-[#1652f0]/10 bg-gradient-to-r from-[#eaf1ff] via-[#f5f8ff] to-[#eef7f6] px-4 py-5 @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:px-6 dark:border-primary/20 dark:from-primary/15 dark:via-card dark:to-card">
        <div className="flex min-w-0 items-start gap-3.5">
          <SlackLogo />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id={id('title')} className="text-base font-semibold tracking-tight text-foreground">Slack conversations</h3>
              <Badge
                variant="outline"
                data-testid="slack-status"
                className={cn(
                  'bg-background/80',
                  connected && 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
                  (state.status === 'error' || state.status === 'revoked') && 'border-destructive/30 text-destructive',
                )}
              >
                <span aria-hidden className={cn('size-1.5 rounded-full', connected ? 'bg-emerald-500' : 'bg-muted-foreground/50')} />
                {statusLabel}
              </Badge>
            </div>
            <p className="mt-1 text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">
              {connected
                ? `Connected to ${state.team_name || 'your Slack workspace'}${state.bot_name ? ' · ' + state.bot_name : ''}`
                : 'Talk to your agents from Slack. Separate from the Slack tool your agents use to post messages.'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void testConnection()} className={cn('max-md:flex-1', TOUCH)}>
            <ShieldCheck /> {busy === 'test' ? 'Testing…' : 'Test Connection'}
          </Button>
          {state.status !== 'disconnected' ? (
            <Button type="button" variant="outline" size="sm" disabled={busy !== null || !available} onClick={() => setConfirmDisconnect(true)} className={cn('text-destructive max-md:flex-1', TOUCH)}>
              Disconnect
            </Button>
          ) : null}
        </div>
      </div>

      <CardContent className="min-w-0 space-y-5 px-4 py-5 @2xl:px-6">
        {loading ? <p role="status" className="text-xs text-muted-foreground">Loading your Slack connection…</p> : null}
        {feedback ? (
          <div className="space-y-2">
            <Notice feedback={feedback} onDismiss={() => setFeedback(null)} />
            {!available && !loading ? (
              <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void retry()} className={TOUCH}>
                {busy === 'retry' ? 'Checking…' : 'Try again'}
              </Button>
            ) : null}
          </div>
        ) : null}
        {testFeedback ? <Notice feedback={testFeedback} /> : null}

        {connected ? (
          <Collapsible open={manageOpen} onOpenChange={setManageOpen} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <LockKeyhole className="size-3.5" />
                {state.mode === 'manual' ? 'Connected with your own Slack app' : 'Connected with Add to Slack'} · Credentials encrypted
              </p>
              <CollapsibleTrigger render={<Button type="button" variant="ghost" size="sm" className={TOUCH} />}>
                {manageOpen ? 'Hide connection setup' : 'Manage connection setup'}
                <ChevronDown className={cn('transition-transform', manageOpen && 'rotate-180')} />
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent keepMounted>{setup}</CollapsibleContent>
          </Collapsible>
        ) : setup}

        {!connected ? (
          <Collapsible open={previewOpen} onOpenChange={setPreviewOpen} className="border-t border-border pt-4">
            <CollapsibleTrigger render={<Button type="button" variant="ghost" className={cn('h-auto w-full justify-between px-0 py-1 text-left whitespace-normal hover:bg-transparent', TOUCH)} />}>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">Channel mapping, behavior, and access</span>
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Connect Slack to choose agents, approvals, and who can send messages.</span>
              </span>
              <ChevronDown className={cn('size-4 shrink-0 transition-transform', previewOpen && 'rotate-180')} />
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-5">{renderRouting()}</CollapsibleContent>
          </Collapsible>
        ) : (
          <div className="border-t border-border pt-5">{renderRouting()}</div>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open && !busyRef.current) setDraft(null) }}>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto p-5 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{draft?.original !== null && draft ? 'Edit Slack mapping' : 'Add Slack mapping'}</DialogTitle>
            <DialogDescription>Choose which agent answers this Slack conversation and, optionally, which project it uses.</DialogDescription>
          </DialogHeader>
          {draft ? (
            <form onSubmit={saveMapping} className="min-w-0 space-y-4">
              <Tabs
                value={draft.kind}
                onValueChange={(v) => {
                  if (v === 'channel' || v === 'DM') {
                    setDraft({ ...draft, kind: v, requireMention: v === 'DM' ? false : state.require_mention })
                    setDraftError('')
                  }
                }}
              >
                <TabsList className="grid w-full grid-cols-2 max-md:group-data-horizontal/tabs:h-auto max-md:h-auto" aria-label="Slack conversation type">
                  <TabsTrigger value="channel" className={TOUCH}>Channel</TabsTrigger>
                  <TabsTrigger value="DM" className={TOUCH}>Direct messages</TabsTrigger>
                </TabsList>
              </Tabs>

              {draft.kind === 'channel' ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={id('channel')}>Slack channel</Label>
                    {channels.length > 0 ? (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className={cn('h-auto px-0', TOUCH)}
                        onClick={() => setDraft({ ...draft, manual: !draft.manual, channel: '' })}
                      >
                        {draft.manual ? 'Choose from channels' : 'Enter manually'}
                      </Button>
                    ) : null}
                  </div>
                  {draft.manual || channels.length === 0 ? (
                    <>
                      <Input
                        id={id('channel')}
                        value={draft.channel}
                        onChange={(e) => setDraft({ ...draft, channel: e.target.value })}
                        placeholder="#engineering or C012AB3CD"
                        className={TOUCH}
                        autoComplete="off"
                      />
                      <p className="text-xs leading-5 text-muted-foreground">Enter a channel name or the channel ID from Slack’s channel details. Invite the bot to private channels so they appear here.</p>
                    </>
                  ) : (
                    <Choice
                      id={id('channel')}
                      label="Slack channel"
                      value={draft.channel}
                      onChange={(channel) => setDraft({ ...draft, channel })}
                      placeholder="Choose a channel"
                      options={channels.map((c) => ({ value: c.id, label: (c.is_private ? 'Private · ' : '') + '#' + c.name }))}
                    />
                  )}
                </div>
              ) : (
                <p className="rounded-lg border border-primary/10 bg-primary/5 px-3 py-2.5 text-[13px] leading-5 text-muted-foreground">
                  Messages sent directly to your Slack bot will go to this agent.
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor={id('agent')}>Agent</Label>
                  <Choice
                    id={id('agent')}
                    label="Agent"
                    value={draft.agent}
                    onChange={(agent) => setDraft({ ...draft, agent })}
                    placeholder="Choose an agent"
                    options={agents.map((a) => ({ value: a.id, label: a.name + (a.is_default ? ' (default)' : '') }))}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor={id('project')}>Project (optional)</Label>
                  <Choice
                    id={id('project')}
                    label="Project (optional)"
                    value={draft.project}
                    onChange={(project) => setDraft({ ...draft, project })}
                    options={[
                      { value: NONE, label: 'No project' },
                      ...projects.map((p) => ({ value: p.slug, label: p.title })),
                      ...(draft.project !== NONE && !projects.some((p) => p.slug === draft.project)
                        ? [{ value: draft.project, label: draft.project }]
                        : []),
                    ]}
                  />
                </div>
              </div>

              <div className="divide-y divide-border rounded-lg border border-border">
                {draft.kind === 'channel' ? (
                  <div className="flex min-h-11 items-center justify-between gap-3 px-3 py-2.5">
                    <Label htmlFor={id('draft-mention')} className="flex-1 text-[13px] max-md:min-h-11">Require @mention</Label>
                    <Switch aria-label="Require @mention" className={SWITCH_TOUCH} id={id('draft-mention')} checked={draft.requireMention} onCheckedChange={(v) => setDraft({ ...draft, requireMention: v })} />
                  </div>
                ) : null}
                <div className="flex min-h-11 items-center justify-between gap-3 px-3 py-2.5">
                  <Label htmlFor={id('draft-updates')} className="flex-1 text-[13px] max-md:min-h-11">Post Responsibility updates here</Label>
                  <Switch aria-label="Post Responsibility updates here" className={SWITCH_TOUCH} id={id('draft-updates')} checked={draft.updates} onCheckedChange={(v) => setDraft({ ...draft, updates: v })} />
                </div>
              </div>
              {draftError ? <Notice feedback={{ kind: 'error', text: draftError }} /> : null}
              <DialogFooter className="-mx-5 -mb-5 gap-2">
                <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setDraft(null)} className={TOUCH}>Cancel</Button>
                <Button type="submit" disabled={disabled} className={TOUCH}>{busy === 'settings' ? 'Saving…' : 'Save mapping'}</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDisconnect} onOpenChange={(open) => { if (!busyRef.current) setConfirmDisconnect(open) }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Slack conversations?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your saved Slack credentials and channel mappings. Agents will stop receiving and replying to Slack messages. Existing Agent Lab conversations will remain.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {feedback?.kind === 'error' ? <Notice feedback={feedback} /> : null}
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={busy !== null} className={TOUCH}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={busy !== null} onClick={() => void disconnect()} className={TOUCH}>
              {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect Slack'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removeRoute !== null} onOpenChange={(open) => { if (!open && !busyRef.current) setRemoveRoute(null) }}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Slack mapping?</AlertDialogTitle>
            <AlertDialogDescription>
              {removeRoute ? slackRouteLabel(removeRoute) : 'This conversation'} will use your default agent for new conversations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={busy !== null} className={TOUCH}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={disabled}
              className={TOUCH}
              onClick={async () => {
                if (!removeRoute) return
                const current = slackSettings(stateRef.current)
                const ok = await saveSettings(
                  { ...current, routes: current.routes.filter((r) => r.channel_id !== removeRoute.channel_id) },
                  'Slack mapping removed.',
                )
                if (ok) setRemoveRoute(null)
                else setRemoveRoute(null)
              }}
            >
              Remove mapping
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )

  function renderRouting() {
    return (
      <div className="min-w-0 space-y-6" data-testid="slack-routing">
        <section aria-labelledby={id('mapping-title')} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 id={id('mapping-title')} className="text-sm font-semibold tracking-tight">Channels and direct messages</h4>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Route each Slack conversation to an agent and an optional project.</p>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={disabled || agents.length === 0} onClick={() => openMapping()} className={TOUCH}>
              <Plus /> Add mapping
            </Button>
          </div>
          {directoryError ? <Notice feedback={{ kind: 'info', text: directoryError }} /> : null}
          {channelError ? <Notice feedback={{ kind: 'info', text: channelError }} /> : null}

          <div className="overflow-hidden rounded-xl border border-border">
            <div aria-hidden className="hidden grid-cols-[1.1fr_1fr_0.9fr_1.5fr_76px] gap-3 border-b border-border bg-[#f3f7ff] px-4 py-2.5 text-[11px] font-medium text-muted-foreground @3xl:grid dark:bg-muted/40">
              <span>Slack conversation</span><span>Agent</span><span>Project</span><span>Behavior</span><span />
            </div>
            <ul className="divide-y divide-border">
              {!hasDm ? (
                <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary"><MessageSquare className="size-4" /></span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium">Direct messages</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">Default agent{defaultAgent ? ' · ' + defaultAgent.name : ''}</p>
                    </div>
                  </div>
                  <Button type="button" variant="ghost" size="sm" disabled={disabled || agents.length === 0} onClick={() => openMapping(undefined, 'DM')} className={TOUCH}>
                    Set up direct messages
                  </Button>
                </li>
              ) : null}
              {state.routes.map((route) => {
                const label = slackRouteLabel(route)
                const agent = agents.find((a) => a.id === route.agent_id)
                const project = projects.find((p) => p.slug === route.project_slug)
                return (
                  <li key={route.channel_id} className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 px-4 py-3.5 @3xl:grid-cols-[1.1fr_1fr_0.9fr_1.5fr_76px] @3xl:items-center">
                    <div className="col-span-2 flex min-w-0 items-center gap-2 text-[13px] font-medium @3xl:col-span-1">
                      {route.channel_id === 'DM' ? <MessageSquare className="size-4 shrink-0 text-primary" /> : <Hash className="size-4 shrink-0 text-primary" />}
                      <span className="[overflow-wrap:anywhere]">{label}</span>
                    </div>
                    <div className="min-w-0 text-[13px] [overflow-wrap:anywhere]">
                      <span className="mb-0.5 block text-[11px] text-muted-foreground @3xl:hidden">Agent</span>
                      {agent?.name || route.agent_id}
                    </div>
                    <div className="min-w-0 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                      <span className="mb-0.5 block text-[11px] @3xl:hidden">Project</span>
                      {project?.title || route.project_slug || 'No project'}
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="h-auto py-0.5 font-normal whitespace-normal">
                        {route.channel_id === 'DM' ? 'All direct messages' : route.require_mention ? <><AtSign /> Mention required</> : 'All messages'}
                      </Badge>
                      {route.post_responsibility_updates ? <Badge variant="beta" className="h-auto py-0.5 font-normal whitespace-normal">Updates on</Badge> : null}
                    </div>
                    <div className="flex items-center justify-end gap-1">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Edit mapping for ${label}`} disabled={disabled} onClick={() => openMapping(route)} className={TOUCH}><Pencil /></Button>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove mapping for ${label}`} disabled={disabled} onClick={() => setRemoveRoute(route)} className={cn('text-muted-foreground hover:text-destructive', TOUCH)}><Trash2 /></Button>
                    </div>
                  </li>
                )
              })}
              {state.routes.filter((r) => r.channel_id !== 'DM').length === 0 ? (
                <li className="px-4 py-4 text-xs leading-5 text-muted-foreground">
                  No channels mapped yet. Mentions in unmapped channels go to your default agent.
                </li>
              ) : null}
            </ul>
          </div>
        </section>

        <div className="grid min-w-0 gap-6 @3xl:grid-cols-[1.25fr_1fr]">
          <section aria-labelledby={id('behavior-title')} className="min-w-0 space-y-3">
            <h4 id={id('behavior-title')} className="text-sm font-semibold tracking-tight">Behavior</h4>
            <div className="divide-y divide-border rounded-xl border border-border">
              {controls.map((control) => (
                <div key={control.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={id(control.key)} className="text-[13px] leading-5 max-md:min-h-11">{control.title}</Label>
                    <p id={id(control.key + '-description')} className="mt-1 text-xs leading-5 text-muted-foreground">{control.description}</p>
                  </div>
                  <Switch
                    id={id(control.key)}
                    className={SWITCH_TOUCH}
                    aria-label={control.title}
                    aria-describedby={id(control.key + '-description')}
                    checked={state[control.key]}
                    disabled={disabled}
                    onCheckedChange={(value) => toggle(control.key, value)}
                  />
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby={id('users-title')} className="min-w-0 space-y-3">
            <h4 id={id('users-title')} className="text-sm font-semibold tracking-tight">Allowed Slack Users</h4>
            <div className="space-y-3 rounded-xl border border-border p-4">
              <p id={id('users-help')} className="text-xs leading-5 text-muted-foreground">
                Add Slack member IDs to restrict who can direct your agents. With Add to Slack, the person who connects is added automatically. An empty list allows all workspace members.
              </p>
              {state.allowed_slack_user_ids.length > 0 ? (
                <ul className="flex flex-wrap gap-2" aria-label="Allowed Slack Users">
                  {state.allowed_slack_user_ids.map((user) => (
                    <li key={user} className="min-w-0 max-w-full">
                      <Badge variant="secondary" className="h-auto max-w-full gap-1 py-0.5 pr-0.5 pl-2.5">
                        <span className="min-w-0 [overflow-wrap:anywhere] whitespace-normal">{user}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove allowed user ${user}`}
                          disabled={disabled}
                          className={TOUCH}
                          onClick={() => {
                            const current = slackSettings(stateRef.current)
                            void saveSettings(
                              { ...current, allowed_slack_user_ids: current.allowed_slack_user_ids.filter((u) => u !== user) },
                              'Allowed Slack members updated.',
                            )
                          }}
                        >
                          <X />
                        </Button>
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-[#f3f7ff] px-3 py-2.5 text-xs leading-5 text-muted-foreground dark:bg-muted/40">
                  No members listed. All workspace members can currently direct your agents.
                </p>
              )}
              <form onSubmit={addUser} className="flex min-w-0 gap-2">
                <Label htmlFor={id('user')} className="sr-only">Slack member ID</Label>
                <Input
                  id={id('user')}
                  value={userInput}
                  onChange={(e) => { setUserInput(e.target.value); setUserError('') }}
                  placeholder="U012AB3CD"
                  aria-describedby={id('users-help')}
                  disabled={disabled}
                  autoComplete="off"
                  className={cn('flex-1', TOUCH)}
                />
                <Button type="submit" variant="outline" disabled={disabled} className={TOUCH}><Plus /> Add</Button>
              </form>
              {userError ? <p role="alert" className="text-xs leading-5 text-destructive">{userError}</p> : null}
            </div>
          </section>
        </div>
        {busy === 'settings' ? <p role="status" className="text-xs text-muted-foreground">Saving Slack settings…</p> : null}
      </div>
    )
  }
}
