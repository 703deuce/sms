/** Customer-facing two-way Slack API. Field names follow the Slack integration data model. */
export const SLACK_API = {
  status: '/api/agent-lab/slack/status',
  oauthStart: '/api/agent-lab/slack/oauth/start',
  install: '/api/agent-lab/slack/install',
  test: '/api/agent-lab/slack/test',
  disconnect: '/api/agent-lab/slack/disconnect',
  channels: '/api/agent-lab/slack/channels',
  routes: '/api/agent-lab/slack/routes',
  agents: '/api/agent-lab/gb14/agents',
  projects: '/api/agent-lab/projects',
} as const

export type SlackRoute = {
  channel_id: string
  channel_name: string
  agent_id: string
  project_slug: string | null
  require_mention: boolean
  post_responsibility_updates: boolean
}

export type SlackSettings = {
  routes: SlackRoute[]
  approvals_in_slack: boolean
  require_mention: boolean
  post_responsibility_updates: boolean
  allowed_slack_user_ids: string[]
}

export type SlackState = SlackSettings & {
  status: 'connected' | 'disconnected' | 'revoked' | 'error'
  mode: 'oauth' | 'manual' | null
  install_id: string
  team_name: string
  bot_name: string
  bot_token_saved: boolean
  signing_secret_saved: boolean
  events_url: string
  interactions_url: string
  oauth_available: boolean
}

export type SlackChannel = { id: string; name: string; is_private: boolean }
export type SlackAgent = { id: string; name: string; is_default: boolean }
export type SlackProject = { slug: string; title: string }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)

export const emptySlackState = (): SlackState => ({
  status: 'disconnected',
  mode: null,
  install_id: '',
  team_name: '',
  bot_name: '',
  bot_token_saved: false,
  signing_secret_saved: false,
  events_url: '',
  interactions_url: '',
  oauth_available: true,
  routes: [],
  approvals_in_slack: true,
  require_mention: true,
  post_responsibility_updates: false,
  allowed_slack_user_ids: [],
})

export class SlackError extends Error {
  constructor(message: string, public status = 0) {
    super(message)
    this.name = 'SlackError'
  }
}

export const SLACK_UNAVAILABLE = 'Slack conversations are not available yet. Please try again later.'

async function request(path: string, method = 'GET', body?: unknown): Promise<Obj> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new SlackError('Could not reach Transovo. Check your connection and try again.')
  }
  if (!res.ok) {
    if (res.status === 404 || res.status === 501) throw new SlackError(SLACK_UNAVAILABLE, res.status)
    if (res.status === 401) throw new SlackError('Please sign in again to manage Slack.', res.status)
    if (res.status === 403) throw new SlackError('You do not have permission to change this Slack connection.', res.status)
    if (res.status === 409) throw new SlackError('This Slack workspace or mapping conflicts with an existing connection. Review your settings and try again.', res.status)
    if (res.status === 429) throw new SlackError('Too many requests. Wait a moment and try again.', res.status)
    if (res.status === 400 || res.status === 422) {
      throw new SlackError(
        path === SLACK_API.install
          ? 'Slack could not accept these credentials. Check your Bot Token, Signing Secret, and app permissions.'
          : 'These Slack settings could not be saved. Check your entries and try again.',
        res.status,
      )
    }
    throw new SlackError('Slack is temporarily unavailable. Please try again.', res.status)
  }
  const data = obj(await res.json().catch(() => ({})))
  if (data.ok === false) throw new SlackError('Slack could not complete this request. Check your connection and try again.', res.status)
  return data
}

function safeUrl(value: unknown, origin: string): string {
  const raw = str(value)
  if (!raw) return ''
  try {
    const url = new URL(raw, origin)
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.origin === origin)) return ''
    if (url.origin !== origin && url.origin !== 'https://transovo.ai') return ''
    if (!url.pathname.startsWith('/api/agent-lab/slack/')) return ''
    return url.toString()
  } catch {
    return ''
  }
}

/** Translate the server's public Slack view into the UI model without retaining credentials. */
function adaptSlackResponse(raw: unknown): Obj {
  const root = obj(raw)
  const install = obj(root.install)
  const manual = obj(root.manualSetup)
  const out: Obj = { ...root }
  if ('oauthConfigured' in root) out.oauth_available = root.oauthConfigured
  if ('install' in root && root.install === null) {
    out.status = 'disconnected'
    out.install_id = str(manual.suggestedInstallId)
    out.events_url = str(manual.eventsUrl)
    out.interactions_url = str(manual.interactionsUrl)
    out.routes = []
    out.allowed_slack_user_ids = []
    delete out.install
    return out
  }
  if ('installId' in install) {
    const mapped: Obj = {
      install_id: str(install.installId),
      status: install.status,
      mode: install.mode,
      team_name: str(install.teamName),
      bot_user_id: str(install.botUserId),
      bot_token_saved: install.hasBotToken === true,
      signing_secret_saved: install.hasSigningSecret === true,
      events_url: str(install.eventsUrl),
      interactions_url: str(install.interactionsUrl),
      approvals_in_slack: install.approvalsInSlack,
      allowed_slack_user_ids: install.allowedSlackUserIds,
      routes: install.routes,
    }
    out.install = mapped
  }
  const source = Array.isArray(root.routes) ? root.routes : Array.isArray(obj(out.install).routes) ? arr(obj(out.install).routes) : null
  if (source) {
    out.routes = source.map(obj).map((r) => 'channelId' in r ? {
      channel_id: str(r.channelId),
      channel_name: r.channelId === 'DM' ? '' : str(r.channelName),
      agent_id: str(r.agentId),
      project_slug: str(r.projectSlug) || null,
      require_mention: r.requireMention,
      post_responsibility_updates: r.postResponsibilityUpdates,
    } : r)
  }
  if (root.disconnected !== undefined && !('install' in root)) out.status = 'disconnected'
  return out
}

/** Whitelist public fields. Credential values are never retained, even if a server returns them. */
export function normalizeSlackState(raw: unknown, previous: SlackState = emptySlackState()): SlackState {
  const root = adaptSlackResponse(raw)
  const nested = obj(root.install ?? root.connection)
  const d: Obj = { ...root, ...nested }
  if (Array.isArray(root.routes)) d.routes = root.routes
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://transovo.ai'
  const status =
    d.status === 'connected' || d.status === 'revoked' || d.status === 'error' || d.status === 'disconnected'
      ? d.status
      : d.connected === true
        ? 'connected'
        : d.connected === false
          ? 'disconnected'
          : previous.status
  const connected = status === 'connected'
  const mode = d.mode === 'oauth' || d.mode === 'manual' ? d.mode : status === 'disconnected' ? null : previous.mode
  const installId = 'install_id' in d ? str(d.install_id) : status === 'disconnected' ? '' : previous.install_id

  const routes: SlackRoute[] = Array.isArray(d.routes)
    ? d.routes.map(obj).filter((r) => str(r.channel_id)).map((r) => ({
        channel_id: str(r.channel_id),
        channel_name: str(r.channel_name),
        agent_id: str(r.agent_id),
        project_slug: str(r.project_slug) || null,
        require_mention: r.channel_id === 'DM' ? false : bool(r.require_mention, true),
        post_responsibility_updates: bool(r.post_responsibility_updates, false),
      }))
    : status === 'disconnected' && previous.status !== 'disconnected'
      ? []
      : previous.routes
  const channels = routes.filter((r) => r.channel_id !== 'DM')

  let events = ''
  let interactions = ''
  if (installId) {
    const id = encodeURIComponent(installId)
    events = `${origin}/api/agent-lab/slack/events/${id}`
    interactions = `${origin}/api/agent-lab/slack/interactions/${id}`
  } else if (mode === 'oauth') {
    events = `${origin}/api/agent-lab/slack/events`
    interactions = `${origin}/api/agent-lab/slack/interactions`
  }

  const saved = (flag: unknown, fallback: boolean) => bool(flag, fallback)
  return {
    status,
    mode,
    install_id: installId,
    team_name: 'team_name' in d ? str(d.team_name) : status === 'disconnected' ? '' : previous.team_name,
    bot_name: str(d.bot_name) || str(d.bot_user_id) || (status === 'disconnected' ? '' : previous.bot_name),
    bot_token_saved: status === 'disconnected' ? false : saved(d.bot_token_saved ?? d.has_bot_token, connected || previous.bot_token_saved),
    signing_secret_saved:
      status === 'disconnected' || mode === 'oauth'
        ? false
        : saved(d.signing_secret_saved ?? d.has_signing_secret, (connected && mode === 'manual') || previous.signing_secret_saved),
    events_url: safeUrl(d.events_url, origin) || events,
    interactions_url: safeUrl(d.interactions_url ?? d.interactivity_url, origin) || interactions,
    oauth_available: bool(d.oauth_available, previous.oauth_available),
    routes,
    approvals_in_slack: bool(d.approvals_in_slack, previous.approvals_in_slack),
    require_mention: bool(d.require_mention, channels.length ? channels.every((r) => r.require_mention) : previous.require_mention),
    post_responsibility_updates: bool(
      d.post_responsibility_updates,
      channels.length ? channels.some((r) => r.post_responsibility_updates) : previous.post_responsibility_updates,
    ),
    allowed_slack_user_ids: Array.isArray(d.allowed_slack_user_ids)
      ? d.allowed_slack_user_ids.filter((v): v is string => typeof v === 'string' && Boolean(v))
      : status === 'disconnected'
        ? []
        : previous.allowed_slack_user_ids,
  }
}

// Share only concurrent mount requests (including React Strict Mode); no persistent cache or timers.
const inFlight = new Map<string, Promise<Obj>>()
function sharedGet(path: string): Promise<Obj> {
  const existing = inFlight.get(path)
  if (existing) return existing
  const p = request(path).finally(() => inFlight.delete(path))
  inFlight.set(path, p)
  return p
}

export const slackApi = {
  status: async () => normalizeSlackState(await sharedGet(SLACK_API.status)),
  agents: async (): Promise<SlackAgent[]> => {
    const d = await sharedGet(SLACK_API.agents)
    return arr(d.items ?? d.agents).map(obj).filter((a) => str(a.id)).map((a) => ({
      id: str(a.id),
      name: str(a.name) || str(a.id),
      is_default: a.is_default === true || a.id === d.default_id,
    }))
  },
  projects: async (): Promise<SlackProject[]> => {
    const d = await sharedGet(SLACK_API.projects)
    return arr(d.projects).map(obj).filter((p) => str(p.slug)).map((p) => ({
      slug: str(p.slug),
      title: str(p.title) || str(p.name) || str(p.slug),
    }))
  },
  channels: async (): Promise<SlackChannel[]> => {
    const d = await sharedGet(SLACK_API.channels)
    return arr(d.channels ?? d.items).map(obj).filter((c) => str(c.id)).map((c) => ({
      id: str(c.id),
      name: str(c.name) || str(c.id),
      is_private: c.isPrivate === true || c.is_private === true,
    }))
  },
  install: (botToken: string, signingSecret: string, current: SlackState, installerId = '') => {
    const body: Record<string, unknown> = {
      botToken: botToken.trim(),
      signingSecret: signingSecret.trim(),
    }
    if (current.install_id && current.mode !== 'oauth') body.installId = current.install_id
    if (current.status !== 'disconnected') {
      body.approvalsInSlack = current.approvals_in_slack
      body.allowedSlackUserIds = current.allowed_slack_user_ids
    } else if (installerId.trim()) {
      const installer = installerId.trim().toUpperCase()
      body.installerSlackUserId = installer
      body.allowedSlackUserIds = [installer]
    }
    return request(SLACK_API.install, 'POST', body)
  },
  test: () => request(SLACK_API.test, 'POST', {}),
  disconnect: () => request(SLACK_API.disconnect, 'POST', {}),
  save: (settings: SlackSettings) => request(SLACK_API.routes, 'PUT', {
    routes: settings.routes.map((r) => ({
      channelId: r.channel_id,
      channelName: r.channel_name || (r.channel_id === 'DM' ? 'Direct Messages' : r.channel_id),
      agentId: r.agent_id,
      projectSlug: r.project_slug,
      requireMention: r.channel_id === 'DM' ? false : r.require_mention,
      postResponsibilityUpdates: r.post_responsibility_updates,
    })),
    approvalsInSlack: settings.approvals_in_slack,
    allowedSlackUserIds: settings.allowed_slack_user_ids,
  }),
}

export function slackSettings(s: SlackState): SlackSettings {
  return {
    routes: s.routes,
    approvals_in_slack: s.approvals_in_slack,
    require_mention: s.require_mention,
    post_responsibility_updates: s.post_responsibility_updates,
    allowed_slack_user_ids: s.allowed_slack_user_ids,
  }
}

function isSlackChannelId(value: string): boolean {
  if (value.length < 8 || (value[0] !== 'C' && value[0] !== 'G')) return false
  for (const ch of value) {
    const upper = ch >= 'A' && ch <= 'Z'
    const digit = ch >= '0' && ch <= '9'
    if (!upper && !digit) return false
  }
  return true
}

export function resolveSlackChannel(input: string, channels: SlackChannel[]): { channel_id: string; channel_name: string } | null {
  const value = input.trim()
  const name = value.startsWith('#') ? value.slice(1).trim() : value
  if (!name) return null
  const found = channels.find(
    (c) => c.id === value || c.name.toLowerCase() === name.toLowerCase(),
  )
  if (found) return { channel_id: found.id, channel_name: found.name }
  if (isSlackChannelId(value)) return { channel_id: value, channel_name: '' }
  return { channel_id: name, channel_name: name }
}

export function slackRouteLabel(route: Pick<SlackRoute, 'channel_id' | 'channel_name'>): string {
  if (route.channel_id === 'DM') return 'Direct messages'
  if (route.channel_name) return '#' + (route.channel_name.startsWith('#') ? route.channel_name.slice(1) : route.channel_name)
  return route.channel_id
}

export function slackErrorMessage(error: unknown): string {
  return error instanceof SlackError ? error.message : 'Something went wrong with Slack. Please try again.'
}

export function isSlackMemberId(value: string): boolean {
  const id = value.trim().toUpperCase()
  if (id.length < 5 || id.length > 21 || (id[0] !== 'U' && id[0] !== 'W')) return false
  return Array.from(id.slice(1)).every((ch) => (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9'))
}

export function isResolvedSlackChannel(id: string): boolean {
  return id === 'DM' || isSlackChannelId(id)
}
