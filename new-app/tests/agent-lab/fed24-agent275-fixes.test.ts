// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveWorkspaceFileLink, workspaceFileUrl } from '@/lib/agent-lab/file-url'
import { splitDisplayedAttachments } from '@/lib/agent-lab/repeat'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'
import { classifyPreviewUrl } from '@/lib/agent-lab/preview-url'
import { AgentApiError, THREAD_UNAVAILABLE, isTerminalThreadError } from '@/lib/agent-lab/live-availability'
import { applyTheme, readLocalPreferences, sanitizePreferences, savePreferences } from '@/lib/agent-lab/preferences'
import { isBlankDesktop } from '@/components/agent-lab/desktop-video'

const root = join(__dirname, '../..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')
const chat = read('components/agent-lab/agent-lab-chat.tsx')
const dock = read('components/agent-lab/agent-workspace-dock.tsx')
const id = '002f21ea-e3f6-45d7-8b0a-acfccead1621'

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.documentElement.classList.remove('dark', 'light')
  document.documentElement.removeAttribute('data-theme')
})

describe('FE-275-01 files', () => {
  const files = [
    { name: 'out/tea-article-wrapup.md', path: 'opaque-output-token' },
    { name: 'inputs/my484yyr-bv27-attach.txt', path: 'opaque-input-token' },
  ]
  it('uses the server-issued token for preview and download', () => {
    expect(workspaceFileUrl(files[0])).toBe('/api/agent-lab/file?f=opaque-output-token')
    expect(workspaceFileUrl(files[0], true)).toBe('/api/agent-lab/file?f=opaque-output-token&download=1')
    expect(dock).not.toContain('fileUrl(f.name')
    expect(dock).not.toContain('fileUrl(selectedFile.name')
    expect(dock).not.toContain('fileUrl(activeCodeFile.name')
  })
  it('resolves reply links and uploaded attachments without opening /workspace', () => {
    const ctx = { conversation: id, files, origin: 'https://transovo.ai' }
    expect(resolveWorkspaceFileLink('/workspace/jobs/' + id + '/out/tea-article-wrapup.md', ctx)).toBe('/api/agent-lab/file?f=opaque-output-token')
    expect(resolveWorkspaceFileLink('out/other.md', ctx)).toBe('/api/agent-lab/files/resolve?conversation=' + id + '&file=out%2Fother.md')
    expect(resolveWorkspaceFileLink('https://example.com/out/a.md', ctx)).toBeNull()
    expect(resolveWorkspaceFileLink('/workspace/jobs/' + id + '/../secret.txt', ctx)).toBeNull()
    const actual = splitDisplayedAttachments('See this' + String.fromCharCode(10, 10) + String.fromCodePoint(0x1f4ce) + ' bv27-attach.txt')
    expect(actual).toEqual({ body: 'See this', files: ['bv27-attach.txt'] })
    expect(read('components/agent-lab/chat-files.tsx')).toContain("data-testid=\"sent-attachment\"")
  })
})

describe('FE-275-02 layout', () => {
  it('constrains the group dialog, stacks the mobile calendar and lets notification rows grow', () => {
    expect(read('components/agent-lab/agent-group-chat-dialog.tsx')).toContain('grid-cols-[minmax(0,1fr)]')
    const cal = read('components/agent-lab/ops/work-pages.tsx')
    expect(cal).not.toContain('min-w-[56rem] grid-cols-7')
    expect(cal).toContain('grid-cols-1 divide-y divide-border md:grid-cols-7')
    expect(read('components/shell/notifications-popover.tsx')).toContain('h-auto min-h-14 w-full min-w-0 shrink-0')
  })
})

describe('FE-275-03 search and new thread', () => {
  it('keeps the clear button stable and starts a new thread from the mobile menu', () => {
    const clear = chat.slice(chat.indexOf('aria-label="Clear search"'), chat.indexOf('data-testid="new-thread-btn"'))
    expect(clear).toContain("setThreadSearch('')")
    expect(clear).toContain("setDebouncedSearch('')")
    expect(clear).toContain('active:translate-none')
    expect(chat).not.toContain('newHandled')
    expect(read('components/shell/sidebar-recent-threads.tsx')).toContain('AGENT_NEW_THREAD_EVENT')
    expect(chat).toContain('window.addEventListener(AGENT_NEW_THREAD_EVENT, onNewThread)')
  })
})

describe('FE-275-04 timestamps', () => {
  it('formats milliseconds, seconds and ISO times as local calendar time', () => {
    const ms = Date.parse('2026-12-26T09:35:00Z')
    expect(formatActivityTime(ms, 'America/New_York', 'en-US')).toBe('Dec 26, 4:35 AM')
    expect(formatActivityTime(ms / 1000, 'America/New_York', 'en-US')).toBe('Dec 26, 4:35 AM')
    expect(formatActivityTime('2026-12-26T09:35:00Z', 'America/New_York', 'en-US')).toBe('Dec 26, 4:35 AM')
    expect(formatActivityTime(null)).toBe('')
    expect(chat).not.toContain('fmtClock(parseEventTime(it.ts))')
  })
})

describe('FE-275-05 live screen and theme', () => {
  it('opens the screen tab and persists dark and light themes', async () => {
    expect(chat).toContain("setDockTab('screen')")
    expect(chat).not.toContain('onToggleLiveScreen={() => setShowScreen((v) => !v)}')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ preferences: {} }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    applyTheme('dark')
    await savePreferences({ theme: 'dark' })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(readLocalPreferences().theme).toBe('dark')
    expect(fetchMock).toHaveBeenCalledWith('/api/agent-lab/preferences', expect.objectContaining({ method: 'PATCH' }))
    applyTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(sanitizePreferences({ theme: 'purple', compactMode: 'yes', notifyDesktop: false })).toEqual({ notifyDesktop: false })
  })
})

describe('FE-275-06 unavailable threads and zero polling', () => {
  it('treats HTTP failures as terminal and closes unavailable streams', () => {
    expect(isTerminalThreadError(new AgentApiError('unavailable', 503))).toBe(true)
    expect(isTerminalThreadError(new AgentApiError('missing', 404))).toBe(true)
    expect(isTerminalThreadError(new TypeError('network'))).toBe(false)
    const live = read('app/api/agent-lab/conversations/[id]/live/route.ts')
    expect(live).toContain("send('unavailable', { status: 503 })")
    expect(chat).toContain("es.addEventListener('unavailable', () => {")
    expect(chat).toContain('if (isTerminalThreadError(e)) stopUnavailable()')
  })
  it('shares agent-list data and does not reload chats when the agent list object changes', () => {
    const ops = read('components/agent-lab/ops/use-ops-data.ts')
    expect(ops).not.toMatch(/setInterval/)
    expect(ops).toContain('sharedEntries')
    expect(read('components/agent-lab/team/use-team.ts')).not.toContain('window.addEventListener')
    expect(chat).not.toContain('[agentsQ.data, activeId, loadConversations]')
    expect(read('components/agent-lab/agent-plan-views.tsx')).not.toMatch(/setInterval/)
  })
})

describe('FE-275-07 missing controls', () => {
  it('provides all ten controls and preserves the single composer Stop', () => {
    expect(dock).toContain('label="Copy code"')
    expect(dock).toContain('label="Copy file path"')
    expect(read('components/agent-lab/agent-meetings-sheet.tsx')).toContain('data-testid="meeting-prep-in-chat"')
    expect(chat).toContain('onAskAgentInChat=')
    const voice = read('components/agent-lab/agent-voice-call-dialog.tsx')
    expect(voice).toContain('data-testid="voice-picker"')
    expect(voice).toContain('data-testid="voice-live-transcript"')
    expect(voice).toContain('data-testid="voice-send-to-chat"')
    expect(chat).toContain('currentAgent?.conversation_id, ...agentConversations.map')
    expect(read('components/agent-lab/agent-settings-drawer.tsx')).toContain('data-testid="settings-new-agent"')
    expect(dock).toContain('<AllTasksView')
    expect(dock).toContain('<ScheduleView')
    expect(chat).toContain('task?.milestones')
    expect(chat).toContain('aria-label="Stop run"')
    expect(chat).not.toContain('active-worker-bar')
    expect(chat).not.toContain('worker-stop-btn')
  })
})

describe('FE-275-08 connections', () => {
  it('updates connection state immediately and shows a customer-safe error', () => {
    const c = read('components/agent-lab/agent-lab-connections.tsx')
    const body = c.slice(c.indexOf('const performDisconnect'), c.indexOf('const clearFilters'))
    expect(body).toContain('/api/agent-lab/connections/disconnect')
    expect(body).toContain('delete next[app.slug]')
    expect(body).toContain('It is still connected. Please try again.')
    expect(body).not.toContain('err.message')
  })
})

describe('FE-275-09 polish', () => {
  it('embeds only allowed previews and offers a fallback for external pages', () => {
    const o = 'https://transovo.ai'
    expect(classifyPreviewUrl('/app/agent-lab', o).kind).toBe('embed')
    expect(classifyPreviewUrl('https://coffee-roastery.sites.transovo.ai', o).kind).toBe('embed')
    expect(classifyPreviewUrl('https://example.com', o).kind).toBe('external')
    expect(classifyPreviewUrl('javascript:alert(1)', o).kind).toBe('invalid')
    expect(dock).toContain('data-testid="preview-fallback"')
  })
  it('detects a blank desktop and keeps minimize separate from hide', () => {
    expect(isBlankDesktop([0, 0, 0, 255, 2, 2, 2, 255])).toBe(true)
    expect(isBlankDesktop([0, 0, 0, 255, 240, 240, 240, 255])).toBe(false)
    expect(read('components/agent-lab/desktop-video.tsx')).toContain('#noVNC_status')
    expect(dock).toContain('onClick={onToggleTerminalMinimize}')
    expect(dock).toContain('hidden={terminalMinimized}')
    expect(chat).not.toContain('minimized={false}\n                    onToggleMinimize={() => setTerminalOpen(false)}')
    expect(chat).toContain('onToggleTerminalMinimize={() => setTerminalMinimized((m) => !m)}')
  })
})

describe('FE-275-07 voice picker focus', () => {
  it('allows focus to remain in a select popup opened from a dialog', () => {
    const dialog = read('components/ui/dialog.tsx')
    const line = dialog.split('\n').find((l) => l.includes('target.closest(')) ?? ''
    const selector = line.split("'")[1]
    const popup = document.createElement('div')
    popup.setAttribute('data-slot', 'select-content')
    document.body.appendChild(popup)
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    try {
      expect(popup.closest(selector)).toBe(popup)
      expect(outside.closest(selector)).toBeNull()
    } finally {
      popup.remove()
      outside.remove()
    }
  })
})

describe('Stage-3 remaining live failures', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    cleanup()
    globalThis.fetch = originalFetch
    window.sessionStorage.clear()
  })

  class FakeEvents {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSED = 2
    readyState = 1
    url: string
    constructor(url: string) { this.url = url }
    addEventListener() {}
    removeEventListener() {}
    close() { this.readyState = 2 }
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  function setupBrowser() {
    vi.stubGlobal('EventSource', FakeEvents)
    window.EventSource = FakeEvents as unknown as typeof EventSource
    Element.prototype.scrollIntoView = function () {}
    class Observer {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', Observer)
  }

  it('#13 exits the loading skeleton as soon as an empty conversation resolves', async () => {
    setupBrowser()
    vi.doMock('next/navigation', () => ({
      useSearchParams: () => new URLSearchParams('c=' + id),
      useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
      usePathname: () => '/app/agent-lab',
    }))
    let resolveHistory!: (r: Response) => void
    const history = new Promise<Response>((resolve) => { resolveHistory = resolve })
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/agent-lab/conversations/' + id || url === '/api/agent-lab/conversations/' + id + '?limit=20') return history.then((r) => r.clone())
      if (url.includes('working-on') || url.includes('/jobs')) return json({ jobs: [], active: 0 })
      if (url.includes('/tasks')) return json({ task: null })
      if (url.includes('conversation-map')) return json({ map: { [id]: 'agent-lab' } })
      if (url.includes('/api/agent-lab/conversations')) return json({ conversations: [{ id, status: 'finished', title: 'New conversation' }], hasMore: false })
      if (url.includes('/agents')) return json({ items: [{ id: 'agent-lab', name: 'AgentLab', is_default: true, conversation_id: id }], default_id: 'agent-lab' })
      return json({ items: [], files: [], handoffs: [], map: {}, workers: [], jobs: [] })
    }))
    const { AgentLabChat } = await import('@/components/agent-lab/agent-lab-chat')
    const { SidebarProvider } = await import('@/components/ui/sidebar')
    render(createElement(SidebarProvider, null, createElement(AgentLabChat)))
    await waitFor(() => expect(document.querySelector('[aria-label="Loading conversation"]')).not.toBeNull())
    await act(async () => {
      resolveHistory(json({ items: [], status: 'finished', lastTs: null, hasMore: false }))
    })
    await waitFor(() => {
      expect(document.querySelector('[aria-label="Loading conversation"]')).toBeNull()
      expect(document.querySelector('[data-testid="agent-empty-action-cards"]')).not.toBeNull()
    })
    expect(document.body.textContent).not.toContain(THREAD_UNAVAILABLE)
    expect(document.body.textContent).not.toContain('Could not load this chat.')
  }, 20000)

  async function terminalSetup() {
    setupBrowser()
    vi.doMock('@xterm/xterm', () => ({
      Terminal: class {
        cols = 100
        rows = 30
        loadAddon() {}
        open(host: HTMLElement) { host.textContent = 'shell' }
        onData() { return { dispose() {} } }
        focus() {}
        reset() {}
        write() {}
        writeln() {}
        dispose() {}
      },
    }))
    vi.doMock('@xterm/addon-fit', () => ({ FitAddon: class { fit() {} } }))
    let enabled = true
    let failSave = false
    let count = 0
    const calls: { url: string; method: string; body: any }[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method || 'GET'
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ url, method, body })
      if (url === '/api/agent-lab/code/terminal/sandbox') {
        if (method === 'POST') {
          if (failSave) return json({ error: 'failed' }, 500)
          enabled = body.enabled
        }
        return json({ ok: true, enabled, sandbox: enabled })
      }
      if (url === '/api/agent-lab/code/terminal') return json({ session: 'session-' + (++count), cwd: '/workspace' })
      return json({ ok: true })
    }))
    const { CodeTerminal } = await import('@/components/agent-lab/code/code-terminal')
    return { CodeTerminal, calls, fail: () => { failSave = true } }
  }

  it('#103 creates independent fresh terminal tabs and preserves them when switching', async () => {
    const { CodeTerminal, calls } = await terminalSetup()
    render(createElement(CodeTerminal, { projectId: id, activityKey: id }))
    const starts = () => calls.filter((c) => c.url === '/api/agent-lab/code/terminal')
    await waitFor(() => expect(starts()).toHaveLength(1))
    expect(starts()[0].body.fresh).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'New terminal tab' }))
    await waitFor(() => expect(starts()).toHaveLength(2))
    expect(starts()[1].body).toMatchObject({ project: id, fresh: true })
    const second = screen.getByRole('tabpanel', { name: 'Shell 2' })
    expect(second.classList.contains('hidden')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Shell 1' }))
    expect(second.classList.contains('hidden')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Shell 2' }))
    expect(second.classList.contains('hidden')).toBe(false)
    expect(starts()).toHaveLength(2)
    expect(document.body.textContent).not.toContain('Rust backend pending')
    fireEvent.click(screen.getByRole('button', { name: 'Close Shell 2' }))
    expect(screen.queryByRole('tabpanel', { name: 'Shell 2' })).toBeNull()
  })

  it('#107 loads and persists the terminal sandbox and rolls back failed saves', async () => {
    const { CodeTerminal, calls, fail } = await terminalSetup()
    const first = render(createElement(CodeTerminal, { projectId: id, activityKey: id }))
    fireEvent.click(screen.getByRole('button', { name: 'Sandbox' }))
    const toggle = await screen.findByRole('switch', { name: 'Terminal sandbox' })
    await waitFor(() => expect(toggle.getAttribute('aria-disabled') === 'true' || toggle.hasAttribute('data-disabled')).toBe(false))
    expect(calls.filter((c) => c.url.endsWith('/terminal/sandbox') && c.method === 'GET')).toHaveLength(1)
    fireEvent.click(toggle)
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/terminal/sandbox') && c.method === 'POST' && c.body.enabled === false)).toBe(true))
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
    expect(document.body.textContent).not.toContain('Rust toggle pending')
    first.unmount()

    render(createElement(CodeTerminal, { projectId: id, activityKey: id }))
    fireEvent.click(screen.getByRole('button', { name: 'Sandbox' }))
    const restored = await screen.findByRole('switch', { name: 'Terminal sandbox' })
    await waitFor(() => expect(restored.getAttribute('aria-checked')).toBe('false'))
    fail()
    fireEvent.click(restored)
    await screen.findByText('Could not save the sandbox setting. Your previous setting has been restored.')
    expect(restored.getAttribute('aria-checked')).toBe('false')
  })

  it('#141 renders and posts to the selected group room and reloads its history', async () => {
    setupBrowser()
    const messages: any[] = []
    const calls: { url: string; method: string; body: any }[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method || 'GET'
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ url, method, body })
      if (url === '/api/agent-lab/gb14/groups/group-1' && method === 'GET') {
        return json({ id: 'group-1', name: 'Launch team', member_ids: ['agent-lab'], conversation_id: '', messages })
      }
      if (url === '/api/agent-lab/gb14/groups/group-1/messages' && method === 'POST') {
        const message = { id: 'm1', room_id: 'group-1', ...body, created_at: 1798285405 }
        messages.push(message)
        return json({ ok: true, message })
      }
      return json({ error: 'not found' }, 404)
    }))
    const { AgentGroupRoomView } = await import('@/components/agent-lab/agent-group-room')
    const onBack = vi.fn()
    const props = {
      room: { id: 'group-1', name: 'Launch team', agentIds: ['agent-lab'], agentNames: ['Research Agent'], createdAt: '' },
      agents: [],
      onBack,
      onDeleted: vi.fn(),
    }
    const view = render(createElement(AgentGroupRoomView, props))
    const input = await screen.findByPlaceholderText('Message Launch team…') as HTMLTextAreaElement
    await waitFor(() => expect(input.disabled).toBe(false))
    expect(screen.getByRole('heading', { level: 1, name: 'Launch team' })).toBeTruthy()
    expect(screen.getByText('Research Agent')).toBeTruthy()
    fireEvent.change(input, { target: { value: 'Hello group' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send group message' }))
    await screen.findByText('Hello group')
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({
      url: '/api/agent-lab/gb14/groups/group-1/messages',
      body: { text: 'Hello group', role: 'user' },
    })
    view.unmount()
    render(createElement(AgentGroupRoomView, props))
    await screen.findByText('Hello group')
    fireEvent.click(screen.getByRole('button', { name: 'Back to agent chat' }))
    expect(onBack).toHaveBeenCalledOnce()
    expect(chat).toContain('<AgentGroupRoomView')
    expect(chat).toContain("className={activeGroupId ? 'hidden' : 'contents'}")
  })
})
