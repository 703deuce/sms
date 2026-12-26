import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  deriveWorkerStatusLine,
  parseTimestampMs,
  parseTurnAborted,
  parseTurnStatus,
  parseVoiceWorkerComplete,
} from '@/lib/agent-lab/m5-events'
import { parseNotificationPayload } from '@/lib/agent-lab-notifications-events'
import { planModeForChat } from '@/lib/agent-lab/plan-mode-gate'

const root = join(__dirname, '../..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

describe('P2-01 Unified Projects BFF & UI (zero polling, shadcn/ui)', () => {
  it('exposes GET/POST /api/agent-lab/projects and DELETE /api/agent-lab/projects/[slug]', () => {
    const listCreateRoute = read('app/api/agent-lab/projects/route.ts')
    expect(listCreateRoute).toContain('export async function GET')
    expect(listCreateRoute).toContain('export async function POST')
    expect(listCreateRoute).toContain('requireAgentPrincipal')
    expect(listCreateRoute).toContain('listCustomerProjects')
    expect(listCreateRoute).toContain('createCustomerProject')

    const deleteRoute = read('app/api/agent-lab/projects/[slug]/route.ts')
    expect(deleteRoute).toContain('export async function DELETE')
    expect(deleteRoute).toContain('requireAgentPrincipal')
    expect(deleteRoute).toContain('deleteCustomerProject')

    const serverLib = read('lib/server/agent-lab-projects.ts')
    expect(serverLib).toContain('/customers/${encodeURIComponent(customer)}/projects')
    expect(serverLib).toContain('err.status === 404')
  })

  it('renders ProjectSwitcher with shadcn primitives, zero raw controls, and zero polling', () => {
    const switcher = read('components/agent-lab/project-switcher.tsx')
    expect(switcher).not.toMatch(/setInterval/)
    expect(switcher).not.toMatch(/<button\b/)
    expect(switcher).not.toMatch(/<select\b/)
    expect(switcher).not.toMatch(/<textarea\b/)
    expect(switcher).toContain("from '@/components/ui/popover'")
    expect(switcher).toContain("from '@/components/ui/dialog'")
    expect(switcher).toContain("from '@/components/ui/button'")
    expect(switcher).toContain("from '@/components/ui/input'")
    expect(switcher).toContain('min-h-11')
  })
})

describe('P2-04 / P2-05 / P2-18 M5 SSE contracts (turn_status, turn_aborted, voice_worker_complete, notifications)', () => {
  it('parses turn_status and derives a single plain-English working line', () => {
    const parsed = parseTurnStatus(
      JSON.stringify({
        event: 'turn_status',
        chat_id: 'chat-1',
        project_slug: 'q1-launch',
        summary_line: 'Researching competitors and drafting summary',
        active_workers: 2,
        started_at: 1735150000,
        workers: [{ leg_id: 'l1', label: 'Web research', effort: 'high', status: 'running' }],
      }),
    )
    expect(parsed).not.toBeNull()
    expect(parsed?.project_slug).toBe('q1-launch')
    expect(parsed?.active_workers).toBe(2)

    const status = deriveWorkerStatusLine(parsed, null)
    expect(status.active).toBe(true)
    expect(status.line).toBe('Researching competitors and drafting summary')
    expect(status.startedAt).toBe(1735150000 * 1000)

    expect(deriveWorkerStatusLine(null, { started_at_ms: 1735150000123 })).toEqual({
      line: 'Working on your request',
      startedAt: 1735150000123,
      active: true,
    })
    expect(deriveWorkerStatusLine(null, null)).toEqual({
      line: null,
      startedAt: null,
      active: false,
    })
    expect(parseTimestampMs('2026-12-25T21:00:00Z')).toBe(Date.parse('2026-12-25T21:00:00Z'))
  })

  it('parses turn_aborted / cancelled_by_user and voice_worker_complete frames cleanly', () => {
    const aborted = parseTurnAborted(
      JSON.stringify({
        event: 'cancelled_by_user',
        chat_id: 'chat-1',
        aborted_legs: 2,
        killed_jobs: 1,
        reason: 'user',
        elapsed_ms: 420,
      }),
    )
    expect(aborted).toEqual({
      event: 'cancelled_by_user',
      chat_id: 'chat-1',
      aborted_legs: 2,
      killed_jobs: 1,
      reason: 'user',
      elapsed_ms: 420,
    })

    const voice = parseVoiceWorkerComplete(
      JSON.stringify({
        event: 'voice_worker_complete',
        chat_id: 'chat-1',
        project_slug: 'q1-launch',
        full_message_id: 'msg-42',
        spoken_summary: 'Finished updating your launch deck.',
      }),
    )
    expect(voice).toEqual({
      event: 'voice_worker_complete',
      chat_id: 'chat-1',
      project_slug: 'q1-launch',
      full_message_id: 'msg-42',
      spoken_summary: 'Finished updating your launch deck.',
    })
  })

  it('parses needs_you_changed and responsibility_created notifications and wires SSE with zero polling', () => {
    const notif = parseNotificationPayload(
      JSON.stringify({
        event: 'needs_you_changed',
        kind: 'responsibility_created',
        item_id: 'resp-1',
        chat_id: 'chat-1',
        summary: 'Weekly inbox triage created',
        created_at: 1735150000,
      }),
    )
    expect(notif?.kind).toBe('responsibility_created')
    expect(notif?.summary).toBe('Weekly inbox triage created')

    const notifRoute = read('app/api/agent-lab/notifications/events/route.ts')
    expect(notifRoute).toContain("runnerStream('/notifications/events'")
    expect(notifRoute).toContain('relaySse')

    const opsHook = read('components/agent-lab/ops/use-ops-data.ts')
    expect(opsHook).toContain('subscribeNotificationsEvents')
    expect(opsHook).not.toMatch(/setInterval/)

    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).toContain("addEventListener('turn_status'")
    expect(chat).toContain("addEventListener('turn_aborted'")
    expect(chat).toContain("addEventListener('cancelled_by_user'")
    expect(chat).toContain("addEventListener('voice_worker_complete'")
    expect(chat).toContain('subscribeNotificationsEvents')
  })
})

describe('Standing guardrails preserved (P2-02 single inline Stop, P2-16 Builder-only Plan mode)', () => {
  it('keeps P2-02 single inline composer Stop and P2-16 Builder-only Plan mode', () => {
    const chat = read('components/agent-lab/agent-lab-chat.tsx')
    expect(chat).not.toContain('active-worker-bar')
    expect(chat).not.toContain('worker-stop-btn')
    expect(chat).toContain('aria-label="Stop run"')
    expect(planModeForChat('builder', true)).toBe(true)
    expect(planModeForChat('agent', true)).toBe(false)
  })
})
