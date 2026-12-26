// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveWorkspaceFileLink, workspaceFileUrl } from '@/lib/agent-lab/file-url'
import { splitDisplayedAttachments } from '@/lib/agent-lab/repeat'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'
import { classifyPreviewUrl } from '@/lib/agent-lab/preview-url'
import { AgentApiError, isTerminalThreadError } from '@/lib/agent-lab/live-availability'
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
