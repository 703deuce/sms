// @vitest-environment happy-dom
import { createElement } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SlackConnectionCard } from '@/components/agent-lab/slack-connection-card'
import { normalizeSlackState, resolveSlackChannel, slackApi } from '@/lib/agent-lab/slack-connection'
import { planModeForChat } from '@/lib/agent-lab/plan-mode-gate'

const root = join(__dirname, '../..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')
const BASE = '/api/agent-lab/slack'

type Call = { path: string; method: string; body: any }
let calls: Call[]
let server: any
let unavailable: number
let failPath: string

function connectedState() {
  return {
    status: 'connected',
    mode: 'manual',
    install_id: 'install_123',
    team_name: 'Harbor Studio',
    bot_name: 'Transovo',
    bot_token_saved: true,
    signing_secret_saved: true,
    bot_token: 'xoxb-server-must-never-appear',
    signing_secret: 'server-secret-must-never-appear',
    approvals_in_slack: true,
    require_mention: true,
    post_responsibility_updates: false,
    allowed_slack_user_ids: ['UINSTALLER'],
    routes: [
      {
        channel_id: 'C12345678',
        channel_name: 'engineering',
        agent_id: 'eng',
        project_slug: 'launch',
        require_mention: true,
        post_responsibility_updates: false,
      },
    ],
  }
}

// Serialize the fixture exactly as the backend's toSafeInstallView does.
function wireRoute(r: any) {
  return {
    channelId: r.channel_id,
    channelName: r.channel_name || (r.channel_id === 'DM' ? 'Direct Messages' : r.channel_id),
    agentId: r.agent_id,
    projectSlug: r.project_slug,
    requireMention: r.require_mention,
    postResponsibilityUpdates: r.post_responsibility_updates,
  }
}
function wire(state: any) {
  if (state.status !== 'connected') {
    return {
      connected: false,
      oauthConfigured: true,
      install: null,
      manualSetup: {
        suggestedInstallId: 'install_123',
        eventsUrl: window.location.origin + BASE + '/events/install_123',
        interactionsUrl: window.location.origin + BASE + '/interactions/install_123',
      },
    }
  }
  return {
    connected: true,
    oauthConfigured: true,
    install: {
      id: state.install_id,
      installId: state.install_id,
      mode: state.mode,
      teamName: state.team_name,
      botUserId: state.bot_name,
      status: state.status,
      hasBotToken: true,
      hasSigningSecret: true,
      botToken: state.bot_token,
      signingSecret: state.signing_secret,
      approvalsInSlack: state.approvals_in_slack,
      allowedSlackUserIds: state.allowed_slack_user_ids,
      eventsUrl: window.location.origin + BASE + '/events/' + state.install_id,
      interactionsUrl: window.location.origin + BASE + '/interactions/' + state.install_id,
      routes: state.routes.map(wireRoute),
    },
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  calls = []
  server = { status: 'disconnected' }
  unavailable = 0
  failPath = ''
  window.history.replaceState(null, '', '/app/agent-lab/connections')
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method || 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ path, method, body })
    if (path === failPath) return json({ error: 'raw provider error xoxb-leak' }, 500)
    if (path === '/api/agent-lab/gb14/agents') {
      return json({ items: [
        { id: 'main', name: 'Main Agent', is_default: true },
        { id: 'eng', name: 'Engineering Agent', is_default: false },
      ], default_id: 'main' })
    }
    if (path === '/api/agent-lab/projects') return json({ projects: [{ slug: 'launch', title: 'Launch project' }] })
    if (path.startsWith(BASE) && unavailable) return json({ error: 'missing' }, unavailable)
    if (path === BASE + '/status') return json(wire(server))
    if (path === BASE + '/channels') return json({ channels: [
      { id: 'C12345678', name: 'engineering' },
      { id: 'C87654321', name: 'general' },
      { id: 'C99999999', name: 'security', isPrivate: true },
    ] })
    if (path === BASE + '/install') {
      server = { ...connectedState(), routes: server.routes || [] }
      return json({ ok: true, ...wire(server) })
    }
    if (path === BASE + '/test') return json({ ok: true, teamName: 'Harbor Studio' })
    if (path === BASE + '/routes') {
      server = {
        ...server,
        approvals_in_slack: body.approvalsInSlack,
        allowed_slack_user_ids: body.allowedSlackUserIds,
        routes: body.routes.map((r: any) => ({
          channel_id: r.channelId,
          channel_name: r.channelName,
          agent_id: r.agentId,
          project_slug: r.projectSlug,
          require_mention: r.requireMention,
          post_responsibility_updates: r.postResponsibilityUpdates,
        })),
      }
      const result = wire(server)
      return json({ ok: true, install: result.install, routes: result.install?.routes })
    }
    if (path === BASE + '/disconnect') {
      server = { status: 'disconnected' }
      return json({ ok: true, disconnected: true })
    }
    return json({}, 404)
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const count = (path: string) => calls.filter((c) => c.path === path).length
const writes = (path: string) => calls.filter((c) => c.path === path && c.method !== 'GET')

async function mount(connected = false) {
  if (connected) server = connectedState()
  const view = render(createElement(SlackConnectionCard))
  await waitFor(() => expect(screen.getByTestId('slack-status').textContent).toBe(connected ? 'Connected' : 'Not connected'))
  await waitFor(() => expect(count('/api/agent-lab/projects')).toBe(1))
  if (connected) await waitFor(() => expect(count(BASE + '/channels')).toBe(1))
  return view
}

async function openTab(name: string) {
  const tab = screen.getByRole('tab', { name })
  fireEvent.click(tab)
  await waitFor(() => expect(tab.getAttribute('aria-selected')).toBe('true'))
}

async function choose(label: string, option: string) {
  const trigger = screen.getByRole('combobox', { name: label })
  fireEvent.click(trigger)
  const item = await screen.findByRole('option', { name: option })
  fireEvent.pointerDown(item)
  fireEvent.pointerUp(item)
  fireEvent.click(item)
  await waitFor(() => expect(screen.getByRole('combobox', { name: label }).textContent).toContain(option))
}

describe('Slack connection UI', () => {
  it('offers both connection paths and loads agents and projects once', async () => {
    await mount()
    const oauth = screen.getByRole('button', { name: 'Add to Slack' }) as HTMLButtonElement
    await waitFor(() => expect(oauth.disabled).toBe(false))
    expect((screen.getByRole('button', { name: 'Test Connection' }) as HTMLButtonElement).disabled).toBe(true)
    expect(count(BASE + '/status')).toBe(1)
    expect(count('/api/agent-lab/gb14/agents')).toBe(1)
    expect(count('/api/agent-lab/projects')).toBe(1)
    expect(count(BASE + '/channels')).toBe(0)
    expect(read('lib/agent-lab/slack-connection.ts')).toContain("oauthStart: '/api/agent-lab/slack/oauth/start'")
    expect(read('components/agent-lab/slack-connection-card.tsx')).toContain('window.location.assign(SLACK_API.oauthStart +')
  })

  it('starts the OAuth installation flow', async () => {
    await mount()
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {})
    const button = screen.getByRole('button', { name: 'Add to Slack' }) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(false))
    fireEvent.click(button)
    expect(assign).toHaveBeenCalledWith('/api/agent-lab/slack/oauth/start?returnTo=%2Fapp%2Fagent-lab%2Fconnections')
  })

  it('saves manual credentials as write-only values and shows personal callback URLs', async () => {
    await mount()
    await openTab('Manual Setup')
    const token = screen.getByLabelText('Bot Token') as HTMLInputElement
    const secret = screen.getByLabelText('Signing Secret') as HTMLInputElement
    expect(token.type).toBe('password')
    expect(secret.type).toBe('password')
    expect(screen.getByText('5-minute Slack App setup')).toBeTruthy()

    fireEvent.change(token, { target: { value: 'xoxb-user-token' } })
    fireEvent.change(secret, { target: { value: 'user-signing-secret' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Connect Slack app' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.submit(token.closest('form')!)

    await waitFor(() => expect(screen.getByTestId('slack-status').textContent).toBe('Connected'))
    expect(writes(BASE + '/install')).toEqual([
      { path: BASE + '/install', method: 'POST', body: { botToken: 'xoxb-user-token', signingSecret: 'user-signing-secret', installId: 'install_123' } },
    ])
    const savedToken = screen.getByLabelText('Bot Token') as HTMLInputElement
    const savedSecret = screen.getByLabelText('Signing Secret') as HTMLInputElement
    expect(savedToken.value).toBe('')
    expect(savedSecret.value).toBe('')
    expect(savedToken.placeholder).toBe('Saved • enter new value to rotate')
    expect(savedSecret.placeholder).toBe('Saved • enter new value to rotate')
    for (const secretValue of ['xoxb-user-token', 'user-signing-secret', 'xoxb-server-must-never-appear', 'server-secret-must-never-appear']) {
      expect(document.body.innerHTML).not.toContain(secretValue)
    }
    expect(screen.getByText(window.location.origin + BASE + '/events/install_123')).toBeTruthy()
    expect(screen.getByText(window.location.origin + BASE + '/interactions/install_123')).toBeTruthy()

    fireEvent.change(savedToken, { target: { value: 'xoxb-rotated-token' } })
    fireEvent.change(savedSecret, { target: { value: 'rotated-secret-123456' } })
    fireEvent.submit(savedSecret.closest('form')!)
    await waitFor(() => expect(writes(BASE + '/install')).toHaveLength(2))
    expect(writes(BASE + '/install')[1].body).toEqual({
      botToken: 'xoxb-rotated-token',
      signingSecret: 'rotated-secret-123456',
      installId: 'install_123',
      approvalsInSlack: true,
      allowedSlackUserIds: ['UINSTALLER'],
    })
  })

  it('restricts a new manual connection to the supplied installer', async () => {
    await mount()
    await openTab('Manual Setup')
    fireEvent.change(screen.getByLabelText('Bot Token'), { target: { value: 'xoxb-user-token' } })
    fireEvent.change(screen.getByLabelText('Signing Secret'), { target: { value: 'user-signing-secret' } })
    fireEvent.change(screen.getByLabelText('Your Slack member ID (optional)'), { target: { value: 'uinstaller' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Connect Slack app' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.submit(screen.getByLabelText('Bot Token').closest('form')!)
    await waitFor(() => expect(writes(BASE + '/install')).toHaveLength(1))
    expect(writes(BASE + '/install')[0].body).toMatchObject({
      installerSlackUserId: 'UINSTALLER',
      allowedSlackUserIds: ['UINSTALLER'],
    })
  })

  it('rejects incomplete or non-bot credentials without sending them', async () => {
    await mount()
    await openTab('Manual Setup')
    const token = screen.getByLabelText('Bot Token') as HTMLInputElement
    await waitFor(() => expect((screen.getByRole('button', { name: 'Connect Slack app' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.submit(token.closest('form')!)
    expect(await screen.findByText('Enter both your Slack Bot Token and Signing Secret.')).toBeTruthy()
    fireEvent.change(token, { target: { value: 'xoxp-user' } })
    fireEvent.change(screen.getByLabelText('Signing Secret'), { target: { value: 'secret-1234567890' } })
    fireEvent.submit(token.closest('form')!)
    expect(await screen.findByText('Use a Bot User OAuth Token that starts with xoxb-.')).toBeTruthy()
    expect(writes(BASE + '/install')).toHaveLength(0)
  })

  it('copies the per-install Events and Interactivity URLs', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Manage connection setup' }))
    await openTab('Manual Setup')
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Events URL' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.origin + BASE + '/events/install_123'))
    expect(await screen.findByText('Copied')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copy Interactivity URL' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.origin + BASE + '/interactions/install_123'))
  })

  it('reports OAuth callback results using the verified server status', async () => {
    window.history.replaceState(null, '', '/app/agent-lab/connections?slack=connected&keep=1')
    await mount(true)
    expect(await screen.findByText(/Slack is connected to Harbor Studio/)).toBeTruthy()
    await waitFor(() => expect(window.location.search).toBe('?keep=1'))
    cleanup()

    window.history.replaceState(null, '', '/app/agent-lab/connections?slack=error&slack_error=raw-secret')
    server = { status: 'disconnected' }
    render(createElement(SlackConnectionCard))
    expect(await screen.findByText(/Slack connection was cancelled or could not be completed/)).toBeTruthy()
    expect(document.body.textContent).not.toContain('raw-secret')
  })

  it('does not claim success when a callback is not backed by a connection', async () => {
    window.history.replaceState(null, '', '/app/agent-lab/connections?slack=connected')
    await mount()
    expect(await screen.findByText('Slack did not finish connecting. Please try again.')).toBeTruthy()
  })

  it('tests the connection and shows customer-safe success and failure feedback', async () => {
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Test Connection' }))
    expect(await screen.findByText(/Connection verified — Harbor Studio/)).toBeTruthy()
    expect(writes(BASE + '/test')).toEqual([{ path: BASE + '/test', method: 'POST', body: {} }])
    failPath = BASE + '/test'
    fireEvent.click(screen.getByRole('button', { name: 'Test Connection' }))
    expect(await screen.findByText('Slack is temporarily unavailable. Please try again.')).toBeTruthy()
    expect(document.body.textContent).not.toContain('raw provider error')
  })

  it('disconnects only after confirmation', async () => {
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    let dialog = await screen.findByRole('alertdialog')
    expect(writes(BASE + '/disconnect')).toHaveLength(0)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(writes(BASE + '/disconnect')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect Slack' }))
    await waitFor(() => expect(screen.getByTestId('slack-status').textContent).toBe('Not connected'))
    expect(writes(BASE + '/disconnect')).toEqual([{ path: BASE + '/disconnect', method: 'POST', body: {} }])
    expect(screen.queryByText('#engineering')).toBeNull()
  })

  it('adds direct-message mappings and edits and removes channel mappings', async () => {
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Set up direct messages' }))
    let dialog = await screen.findByRole('dialog')
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Save mapping' }).closest('form')!)
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(1))
    expect(writes(BASE + '/routes')[0]).toMatchObject({
      method: 'PUT',
      body: {
        routes: [
          expect.objectContaining({ channelId: 'C12345678' }),
          {
            channelId: 'DM',
            channelName: 'Direct Messages',
            agentId: 'main',
            projectSlug: null,
            requireMention: false,
            postResponsibilityUpdates: false,
          },
        ],
      },
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Edit mapping for #engineering' }))
    dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Post Responsibility updates here' }))
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Save mapping' }).closest('form')!)
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(2))
    expect(writes(BASE + '/routes')[1].body.routes[0]).toEqual({
      channelId: 'C12345678',
      channelName: 'engineering',
      agentId: 'eng',
      projectSlug: 'launch',
      requireMention: true,
      postResponsibilityUpdates: true,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Remove mapping for #engineering' }))
    dialog = await screen.findByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove mapping' }))
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(3))
    expect(writes(BASE + '/routes')[2].body.routes.map((r: any) => r.channelId)).toEqual(['DM'])
  })

  it('maps a manually entered channel and prevents duplicate mappings', async () => {
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }))
    let dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enter manually' }))
    fireEvent.change(within(dialog).getByLabelText('Slack channel'), { target: { value: '#engineering' } })
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Save mapping' }).closest('form')!)
    expect(await within(dialog).findByText(/already has a mapping/)).toBeTruthy()
    expect(writes(BASE + '/routes')).toHaveLength(0)

    fireEvent.change(within(dialog).getByLabelText('Slack channel'), { target: { value: '#security' } })
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Save mapping' }).closest('form')!)
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(1))
    expect(writes(BASE + '/routes')[0].body.routes[1]).toMatchObject({
      channelId: 'C99999999', channelName: 'security', agentId: 'main', projectSlug: null,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    dialog = screen.getByTestId('slack-routing')
    expect(within(dialog).getByText('#security')).toBeTruthy()
  })

  it('maps a channel, agent, and project selected from dropdowns', async () => {
    await mount(true)
    fireEvent.click(screen.getByRole('button', { name: 'Add mapping' }))
    const dialog = await screen.findByRole('dialog')
    await choose('Slack channel', '#general')
    await choose('Agent', 'Engineering Agent')
    await choose('Project (optional)', 'Launch project')
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Save mapping' }).closest('form')!)
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(1))
    expect(writes(BASE + '/routes')[0].body.routes[1]).toEqual({
      channelId: 'C87654321',
      channelName: 'general',
      agentId: 'eng',
      projectSlug: 'launch',
      requireMention: true,
      postResponsibilityUpdates: false,
    })
  })

  it('saves all three behavior switches', async () => {
    await mount(true)
    const switches = [
      ['Send Approve/Reject cards in Slack', 'approvals_in_slack', false],
      ['Require @mention in channels', 'require_mention', false],
      ['Post Responsibility updates', 'post_responsibility_updates', true],
    ] as const
    for (let i = 0; i < switches.length; i++) {
      const [label, key, value] = switches[i]
      const control = screen.getByRole('switch', { name: label })
      await waitFor(() => expect(control.hasAttribute('data-disabled')).toBe(false))
      fireEvent.click(control)
      await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(i + 1))
      const body = writes(BASE + '/routes')[i].body
      if (key === 'approvals_in_slack') expect(body.approvalsInSlack).toBe(value)
      if (key === 'require_mention') expect(body.routes[0].requireMention).toBe(value)
      if (key === 'post_responsibility_updates') expect(body.routes[0].postResponsibilityUpdates).toBe(value)
    }
    expect(server.routes[0].require_mention).toBe(false)
    expect(server.routes[0].post_responsibility_updates).toBe(true)
  })

  it('adds and removes allowed Slack users without opening access to everyone', async () => {
    await mount(true)
    const input = screen.getByLabelText('Slack member ID') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'UINSTALLER' } })
    fireEvent.submit(input.closest('form')!)
    expect(await screen.findByText('This Slack member is already allowed.')).toBeTruthy()

    fireEvent.change(input, { target: { value: 'U123TEAM' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(writes(BASE + '/routes')).toHaveLength(1))
    expect(writes(BASE + '/routes')[0].body.allowedSlackUserIds).toEqual(['UINSTALLER', 'U123TEAM'])
    await screen.findByRole('button', { name: 'Remove allowed user U123TEAM' })
    await waitFor(() => expect(input.value).toBe(''))

    for (const user of ['U123TEAM', 'UINSTALLER']) {
      const button = screen.getByRole('button', { name: 'Remove allowed user ' + user }) as HTMLButtonElement
      await waitFor(() => expect(button.disabled).toBe(false))
      fireEvent.click(button)
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove allowed user ' + user })).toBeNull())
    }
    expect(server.allowed_slack_user_ids).toEqual([])
    expect(screen.getByText(/All workspace members can currently direct your agents/)).toBeTruthy()
  })

  it('keeps saved settings when an update fails', async () => {
    await mount(true)
    failPath = BASE + '/routes'
    const control = screen.getByRole('switch', { name: 'Send Approve/Reject cards in Slack' })
    fireEvent.click(control)
    expect(await screen.findByText('Slack is temporarily unavailable. Please try again.')).toBeTruthy()
    expect(control.getAttribute('aria-checked')).toBe('true')
  })

  it.each([404, 501])('handles unavailable Slack service (%s) gracefully', async (status) => {
    unavailable = status
    const error = vi.spyOn(console, 'error')
    await mount()
    expect(await screen.findByText('Slack conversations are not available yet. Please try again later.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add to Slack' }) as HTMLButtonElement).disabled).toBe(true)
    expect(error).not.toHaveBeenCalled()
  })

  it('discards secrets from API data and resolves channel identifiers', async () => {
    const normalized = JSON.stringify(normalizeSlackState(wire(connectedState())))
    expect(normalized).not.toContain('xoxb-server-must-never-appear')
    expect(normalized).not.toContain('server-secret-must-never-appear')
    const status = await slackApi.status()
    expect(status.status).toBe('disconnected')
    expect(resolveSlackChannel('C12345678', [])).toEqual({ channel_id: 'C12345678', channel_name: '' })
    expect(resolveSlackChannel('#general', [{ id: 'C87654321', name: 'general', is_private: false }]))
      .toEqual({ channel_id: 'C87654321', channel_name: 'general' })
  })

  it('does not poll while idle', async () => {
    const interval = vi.spyOn(globalThis, 'setInterval')
    await mount(true)
    const initial = calls.length
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(20000)
    expect(calls.length).toBe(initial)
    // Testing Library uses its own short interval for waitFor; the component must not create any.
    const componentIntervals = interval.mock.calls.filter(([callback]) => (callback as () => void).name !== 'checkRealTimersCallback')
    expect(componentIntervals).toEqual([])
  })
})

describe('Slack integration guardrails', () => {
  it('reuses one card on the Connections page and in Settings, using only shadcn controls', () => {
    const card = read('components/agent-lab/slack-connection-card.tsx')
    const lib = read('lib/agent-lab/slack-connection.ts')
    const connections = read('components/agent-lab/agent-lab-connections.tsx')
    expect(card + lib).not.toMatch(/setInterval|usePolled/)
    expect(card).not.toMatch(/<(button|select|textarea|input)\b/)
    for (const primitive of ['card', 'button', 'input', 'select', 'switch', 'tabs', 'badge', 'dialog', 'alert-dialog']) {
      expect(card).toContain("from '@/components/ui/" + primitive + "'")
    }
    expect(connections.match(/<SlackConnectionCard\s*\/>/g)).toHaveLength(1)
    expect(connections).toContain('Slack (agent can post)')
    expect(read('components/agent-lab/agent-settings-drawer.tsx')).toContain('<AgentLabConnections />')
    expect(read('app/app/agent-lab/connections/page.tsx')).toContain('<AgentLabConnections />')
    expect(card).toContain('max-md:min-h-11')
  })

  it('preserves P2-02 composer Stop and P2-16 Builder-only plan mode', () => {
    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).toContain('aria-label="Stop run"')
    expect(chat).not.toContain('active-worker-bar')
    expect(chat).not.toContain('worker-stop-btn')
    expect(chat).toContain('/workers/abort')
    expect(chat).toContain('/jobs/cancel')
    expect(planModeForChat('agent', true)).toBe(false)
    expect(planModeForChat('builder', true)).toBe(true)
    expect(read('components/agent-lab/slack-connection-card.tsx')).not.toContain('plan_mode')
  })
})
