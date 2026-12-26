import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock server-only so Vitest can import server modules cleanly
vi.mock('server-only', () => ({}))

// Mock harness, questions, and Slack API for deterministic integration tests
const mockHarnessPrompt = vi.fn().mockResolvedValue(undefined)
const mockHarness = vi.fn().mockResolvedValue({ fresh: true })
const mockHarnessCancel = vi.fn().mockResolvedValue(undefined)
const mockAnswerQuestionText = vi.fn().mockReturnValue('ok')
const mockSlackPostMessage = vi.fn().mockResolvedValue({ ts: '1700000001.000100', channel: 'C123' })
const mockSlackUpdateMessage = vi.fn().mockResolvedValue(undefined)
const mockDeliverTurn = vi.fn().mockResolvedValue(undefined)
const mockFindThread = vi.fn().mockResolvedValue(null)
const mockCreateThread = vi.fn().mockResolvedValue({
  id: 'thr_1',
  installId: 'slk_test',
  customerId: 'tony',
  teamId: 'T123',
  channelId: 'C123',
  threadTs: '1700000000.000100',
  conversationId: 'conv-uuid-1',
  agentId: 'eng-agent',
  projectSlug: 'web-app',
  unmappedNoticed: false,
})
const mockClaimEventId = vi.fn().mockResolvedValue(true)
const mockGetInstallById = vi.fn().mockResolvedValue(null)

vi.mock('next/server', () => ({
  after: (fn: () => Promise<void> | void) => {
    void fn()
  },
}))

vi.mock('@/lib/server/agent-lab-harness', () => ({
  HISTORY_TYPES: ['assistant/message', 'turn/end'],
  harness: (...args: unknown[]) => mockHarness(...args),
  harnessPrompt: (...args: unknown[]) => mockHarnessPrompt(...args),
  harnessCancel: (...args: unknown[]) => mockHarnessCancel(...args),
  invalidateHarnessChatsCache: vi.fn(),
  noteHarnessChatKnown: vi.fn(),
  harnessFiles: vi.fn().mockResolvedValue([]),
  harnessFileBytes: vi.fn().mockResolvedValue(new Uint8Array()),
  harnessItems: vi.fn().mockReturnValue([]),
}))

vi.mock('@/lib/server/agent-lab-agents', () => ({
  buildIsolatedAgentPrefix: vi.fn().mockResolvedValue(''),
  fetchAllAgents: vi.fn().mockResolvedValue({
    items: [
      { id: 'main-agent', name: 'Main Agent', role: 'General', is_default: true },
      { id: 'eng-agent', name: 'Engineering Agent', role: 'Eng', is_default: false },
    ],
    default_id: 'main-agent',
  }),
}))

vi.mock('@/lib/server/agent-lab-questions', () => ({
  answerQuestionText: (...args: unknown[]) => mockAnswerQuestionText(...args),
  onQuestionsChange: vi.fn().mockReturnValue(() => {}),
  pendingQuestions: vi.fn().mockReturnValue([]),
}))

vi.mock('@/lib/server/slack/slack-api', () => ({
  slackPostMessage: (...args: unknown[]) => mockSlackPostMessage(...args),
  slackUpdateMessage: (...args: unknown[]) => mockSlackUpdateMessage(...args),
  slackSetThreadStatus: vi.fn().mockResolvedValue(true),
  slackAddReaction: vi.fn().mockResolvedValue(undefined),
  slackRemoveReaction: vi.fn().mockResolvedValue(undefined),
  slackUploadFile: vi.fn().mockResolvedValue({ fileId: 'F123' }),
}))

vi.mock('@/lib/server/slack/deliver', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/slack/deliver')>('@/lib/server/slack/deliver')
  return {
    ...actual,
    deliverTurnToSlack: (...args: unknown[]) => mockDeliverTurn(...args),
  }
})

vi.mock('@/lib/server/slack/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/slack/store')>('@/lib/server/slack/store')
  return {
    ...actual,
    findThreadBinding: (...args: unknown[]) => mockFindThread(...args),
    createThreadBinding: (...args: unknown[]) => mockCreateThread(...args),
    claimSlackEventId: (...args: unknown[]) => mockClaimEventId(...args),
    getInstallById: (...args: unknown[]) => mockGetInstallById(...args),
    getInstallByTeamId: vi.fn().mockResolvedValue(null),
    markInstallStatus: vi.fn().mockResolvedValue(undefined),
  }
})

import { verifySlackSignature, signSlackRequest } from '@/lib/server/slack/verify'
import {
  encryptSlackSecret,
  decryptSlackSecret,
  signSlackOAuthState,
  verifySlackOAuthState,
  redactSlackSecrets,
} from '@/lib/server/slack/crypto'
import { markdownToMrkdwn, splitSlackMessage } from '@/lib/server/slack/mrkdwn'
import { toSafeInstallView, type SlackInstallWithRoutes } from '@/lib/server/slack/store'
import {
  handleSlackEventEnvelope,
  handleSlackInteractionPayload,
  isSlackUserAllowed,
  shouldIgnoreSlackMessageEvent,
  stripLeadingBotMention,
} from '@/lib/server/slack/route-inbound'
import { processSlackEventsWebhook } from '@/lib/server/slack/webhook-handlers'
import { buildApprovalBlocks, SLACK_APPROVE_ACTION_ID, SLACK_REJECT_ACTION_ID } from '@/lib/server/slack/deliver'

function makeInstall(overrides: Partial<SlackInstallWithRoutes> = {}): SlackInstallWithRoutes {
  const rawToken = ['xoxb', '1111111111', '2222222222', 'SuperSecretTokenValue'].join('-')
  const rawSecret = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6'
  return {
    id: 'slk_test_install',
    customerId: 'tony',
    teamId: 'T01234567',
    teamName: 'Acme Corp',
    botUserId: 'U_BOT_999',
    installerSlackUserId: 'U_TONY_01',
    mode: 'manual',
    botTokenEnc: encryptSlackSecret(rawToken),
    signingSecretEnc: encryptSlackSecret(rawSecret),
    approvalsInSlack: true,
    allowedSlackUserIds: ['U_TONY_01'],
    defaultAgentId: 'main-agent',
    status: 'connected',
    createdAt: new Date('2026-12-26T12:00:00Z'),
    updatedAt: new Date('2026-12-26T12:00:00Z'),
    routes: [
      {
        id: 'rt_dm',
        installId: 'slk_test_install',
        customerId: 'tony',
        teamId: 'T01234567',
        channelId: 'DM',
        channelName: 'Direct Messages',
        agentId: 'main-agent',
        projectSlug: null,
        requireMention: false,
        postResponsibilityUpdates: false,
        createdAt: new Date('2026-12-26T12:00:00Z'),
        updatedAt: new Date('2026-12-26T12:00:00Z'),
      },
      {
        id: 'rt_eng',
        installId: 'slk_test_install',
        customerId: 'tony',
        teamId: 'T01234567',
        channelId: 'C_ENG_01',
        channelName: 'engineering',
        agentId: 'eng-agent',
        projectSlug: 'web-app',
        requireMention: true,
        postResponsibilityUpdates: true,
        createdAt: new Date('2026-12-26T12:00:00Z'),
        updatedAt: new Date('2026-12-26T12:00:00Z'),
      },
    ],
    ...overrides,
  }
}

describe('Slack HMAC-SHA256 verification', () => {
  const secret = 'test_signing_secret_0123456789abcdef'
  const rawBody = JSON.stringify({ type: 'url_verification', challenge: 'abc123' })
  const nowSec = 1766770000

  it('accepts a valid v0 signature within 300s', () => {
    const sig = signSlackRequest(rawBody, secret, nowSec - 10)
    const res = verifySlackSignature({
      rawBody,
      timestamp: String(nowSec - 10),
      signature: sig,
      signingSecret: secret,
      nowSec,
    })
    expect(res).toEqual({ ok: true, timestampSec: nowSec - 10 })
  })

  it('rejects a tampered body or wrong signature', () => {
    const sig = signSlackRequest(rawBody, secret, nowSec)
    const res = verifySlackSignature({
      rawBody: rawBody + ' ',
      timestamp: String(nowSec),
      signature: sig,
      signingSecret: secret,
      nowSec,
    })
    expect(res).toEqual({ ok: false, reason: 'invalid_signature' })
  })

  it('rejects stale timestamps older than 5 minutes (> 300s)', () => {
    const staleTs = nowSec - 301
    const sig = signSlackRequest(rawBody, secret, staleTs)
    const res = verifySlackSignature({
      rawBody,
      timestamp: String(staleTs),
      signature: sig,
      signingSecret: secret,
      nowSec,
    })
    expect(res).toEqual({ ok: false, reason: 'stale_timestamp' })
  })

  it('rejects missing headers', () => {
    expect(
      verifySlackSignature({ rawBody, timestamp: null, signature: null, signingSecret: secret, nowSec }),
    ).toEqual({ ok: false, reason: 'missing_headers' })
  })
})

describe('AES-256-GCM encryption, write-only redaction, and OAuth state', () => {
  it('encrypts secrets with AES-256-GCM and never stores plaintext', () => {
    const raw = ['xoxb', '9999999', '8888888', 'PlainSecretXYZ'].join('-')
    const enc = encryptSlackSecret(raw)
    expect(enc).not.toContain('xoxb-')
    expect(enc).not.toContain('PlainSecretXYZ')
    expect(enc.startsWith('enc:v1:') || enc.startsWith('senc:v1:')).toBe(true)
    expect(decryptSlackSecret(enc)).toBe(raw)
  })

  it('toSafeInstallView never leaks tokens or ciphertext', () => {
    const install = makeInstall()
    const safe = toSafeInstallView(install, 'https://transovo.ai')
    const serialized = JSON.stringify(safe)
    expect(safe.hasBotToken).toBe(true)
    expect(safe.hasSigningSecret).toBe(true)
    expect(safe.eventsUrl).toBe('https://transovo.ai/api/agent-lab/slack/events/slk_test_install')
    expect(safe.interactionsUrl).toBe('https://transovo.ai/api/agent-lab/slack/interactions/slk_test_install')
    expect(serialized).not.toContain('xoxb-')
    expect(serialized).not.toContain('SuperSecretTokenValue')
    expect(serialized).not.toContain('botTokenEnc')
    expect(serialized).not.toContain('signingSecretEnc')
    expect(serialized).not.toContain('enc:v1:')
  })

  it('redacts Slack tokens from error strings', () => {
    expect(redactSlackSecrets('failed with ' + ['xoxb', '123', '456', 'abc'].join('-'))).toBe('failed with [REDACTED_SLACK_TOKEN]')
  })

  it('signs and verifies OAuth CSRF state and rejects tampered/expired state', () => {
    const state = signSlackOAuthState('tony', '/agent-lab?tab=connections')
    const ok = verifySlackOAuthState(state)
    expect(ok?.customerId).toBe('tony')
    expect(ok?.returnTo).toBe('/agent-lab?tab=connections')
    expect(verifySlackOAuthState(state + 'tamper')).toBeNull()
    expect(verifySlackOAuthState(state, Date.now() + 15 * 60 * 1000)).toBeNull()
  })
})

describe('Slack Events webhook url_verification & signature gate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 200 { challenge } for validly signed url_verification and 401 for bad signature', async () => {
    const rawSecret = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6'
    const install = makeInstall({ signingSecretEnc: encryptSlackSecret(rawSecret) })
    mockGetInstallById.mockResolvedValue(install)

    const body = JSON.stringify({ type: 'url_verification', challenge: 'challenge_xyz_987' })
    const ts = Math.floor(Date.now() / 1000)
    const sig = signSlackRequest(body, rawSecret, ts)

    const validReq = new Request('https://transovo.ai/api/agent-lab/slack/events/slk_test_install', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-slack-request-timestamp': String(ts),
        'x-slack-signature': sig,
      },
      body,
    })
    const okRes = await processSlackEventsWebhook(validReq, 'slk_test_install')
    expect(okRes.status).toBe(200)
    expect(await okRes.json()).toEqual({ challenge: 'challenge_xyz_987' })

    const badReq = new Request('https://transovo.ai/api/agent-lab/slack/events/slk_test_install', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-slack-request-timestamp': String(ts),
        'x-slack-signature': 'v0=deadbeef',
      },
      body,
    })
    const badRes = await processSlackEventsWebhook(badReq, 'slk_test_install')
    expect(badRes.status).toBe(401)
  })
})

describe('Inbound routing, allowlist, bot-loop suppression & thread persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFindThread.mockResolvedValue(null)
  })

  it('suppresses bot self-messages and message_changed subtypes', () => {
    expect(shouldIgnoreSlackMessageEvent({ bot_id: 'B1', user: 'U1', text: 'hi' }, 'U_BOT_999')).toBe(true)
    expect(shouldIgnoreSlackMessageEvent({ user: 'U_BOT_999', text: 'hi' }, 'U_BOT_999')).toBe(true)
    expect(shouldIgnoreSlackMessageEvent({ user: 'U_TONY_01', subtype: 'message_changed', text: 'hi' }, 'U_BOT_999')).toBe(true)
    expect(shouldIgnoreSlackMessageEvent({ user: 'U_TONY_01', text: 'hi' }, 'U_BOT_999')).toBe(false)
    expect(stripLeadingBotMention('<@U_BOT_999>: deploy now', 'U_BOT_999')).toBe('deploy now')
  })

  it('blocks unauthorized Slack users without calling harnessPrompt', async () => {
    expect(isSlackUserAllowed(['U_TONY_01'], 'U_INTRUDER')).toBe(false)
    const install = makeInstall()
    const res = await handleSlackEventEnvelope({
      install,
      envelope: {
        type: 'event_callback',
        event_id: 'Ev01',
        team_id: 'T01234567',
        event: {
          type: 'message',
          channel: 'D_DM_01',
          channel_type: 'im',
          user: 'U_INTRUDER',
          text: 'run a command',
          ts: '1700000000.000100',
        },
      },
    })
    expect(res).toEqual({ handled: false, reason: 'user_not_allowed' })
    expect(mockHarnessPrompt).not.toHaveBeenCalled()
    expect(mockSlackPostMessage).toHaveBeenCalledWith(
      expect.objectContaining({ text: "You're not allowed to direct this agent." }),
    )
  })

  it('ignores unmentioned channel chatter when requireMention is true', async () => {
    const install = makeInstall()
    const res = await handleSlackEventEnvelope({
      install,
      envelope: {
        type: 'event_callback',
        event_id: 'Ev02',
        team_id: 'T01234567',
        event: {
          type: 'message',
          channel: 'C_ENG_01',
          channel_type: 'channel',
          user: 'U_TONY_01',
          text: 'just chatting with teammates',
          ts: '1700000000.000200',
        },
      },
    })
    expect(res).toEqual({ handled: false, reason: 'mention_required' })
    expect(mockHarnessPrompt).not.toHaveBeenCalled()
  })

  it('routes @mention in mapped channel to mapped agent + persists thread, and continues thread without mention', async () => {
    const install = makeInstall()
    const first = await handleSlackEventEnvelope({
      install,
      envelope: {
        type: 'event_callback',
        event_id: 'Ev03',
        team_id: 'T01234567',
        event: {
          type: 'app_mention',
          channel: 'C_ENG_01',
          channel_type: 'channel',
          user: 'U_TONY_01',
          text: '<@U_BOT_999> check the build',
          ts: '1700000000.000300',
        },
      },
    })
    expect(first.handled).toBe(true)
    expect(first.conversationId).toBeTruthy()
    expect(mockCreateThread).toHaveBeenCalledWith(
      expect.objectContaining({
        channelId: 'C_ENG_01',
        threadTs: '1700000000.000300',
        agentId: 'eng-agent',
        projectSlug: 'web-app',
      }),
    )

    // Follow-up reply inside the same thread without @mention reuses the exact conversationId
    mockFindThread.mockResolvedValueOnce({
      id: 'thr_1',
      installId: install.id,
      customerId: 'tony',
      teamId: 'T01234567',
      channelId: 'C_ENG_01',
      threadTs: '1700000000.000300',
      conversationId: first.conversationId,
      agentId: 'eng-agent',
      projectSlug: 'web-app',
      unmappedNoticed: false,
    })

    const second = await handleSlackEventEnvelope({
      install,
      envelope: {
        type: 'event_callback',
        event_id: 'Ev04',
        team_id: 'T01234567',
        event: {
          type: 'message',
          channel: 'C_ENG_01',
          channel_type: 'channel',
          user: 'U_TONY_01',
          text: 'also check tests',
          ts: '1700000005.000400',
          thread_ts: '1700000000.000300',
        },
      },
    })
    expect(second.handled).toBe(true)
    expect(second.conversationId).toBe(first.conversationId)
  })
})

describe('Block Kit approvals vs typed "approve" rejection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAnswerQuestionText.mockReturnValue('ok')
  })

  it('typed "approve" in Slack chat NEVER calls answerQuestionText', async () => {
    const install = makeInstall()
    await handleSlackEventEnvelope({
      install,
      envelope: {
        type: 'event_callback',
        event_id: 'Ev05',
        team_id: 'T01234567',
        event: {
          type: 'message',
          channel: 'D_DM_01',
          channel_type: 'im',
          user: 'U_TONY_01',
          text: 'approve',
          ts: '1700000010.000500',
        },
      },
    })
    expect(mockAnswerQuestionText).not.toHaveBeenCalled()
    expect(mockHarnessPrompt).toHaveBeenCalledTimes(1)
  })

  it('Block Kit Approve & Reject buttons invoke answerQuestionText and update message', async () => {
    const install = makeInstall()
    const blocks = buildApprovalBlocks('chat-abc', {
      key: 'q-key-1',
      createdAt: '2026-12-26T12:00:00Z',
      questions: [{ id: '1', header: 'Send email?', question: 'Send email to customer?' }],
    })
    expect(JSON.stringify(blocks)).toContain(SLACK_APPROVE_ACTION_ID)
    expect(JSON.stringify(blocks)).toContain('chat-abc:q-key-1')

    const approveRes = await handleSlackInteractionPayload({
      install,
      payload: {
        type: 'block_actions',
        user: { id: 'U_TONY_01' },
        channel: { id: 'C_ENG_01' },
        message: { ts: '1700000020.000100' },
        actions: [{ action_id: SLACK_APPROVE_ACTION_ID, value: 'chat-abc:q-key-1', action_ts: '1700000021.000100' }],
      },
    })
    expect(approveRes).toEqual({ handled: true, status: 'approved' })
    expect(mockAnswerQuestionText).toHaveBeenCalledWith('chat-abc', 'q-key-1', 'Approve')
    expect(mockSlackUpdateMessage).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('Approved') }),
    )

    const rejectRes = await handleSlackInteractionPayload({
      install,
      payload: {
        type: 'block_actions',
        user: { id: 'U_TONY_01' },
        channel: { id: 'C_ENG_01' },
        message: { ts: '1700000022.000100' },
        actions: [{ action_id: SLACK_REJECT_ACTION_ID, value: 'chat-abc:q-key-2', action_ts: '1700000023.000100' }],
      },
    })
    expect(rejectRes).toEqual({ handled: true, status: 'rejected' })
    expect(mockAnswerQuestionText).toHaveBeenCalledWith('chat-abc', 'q-key-2', 'Reject')
  })

  it('rejects Block Kit Approve click from unauthorized user', async () => {
    const install = makeInstall()
    const res = await handleSlackInteractionPayload({
      install,
      payload: {
        type: 'block_actions',
        user: { id: 'U_UNAUTHORIZED' },
        channel: { id: 'C_ENG_01' },
        message: { ts: '1700000030.000100' },
        actions: [{ action_id: SLACK_APPROVE_ACTION_ID, value: 'chat-abc:q-key-3' }],
      },
    })
    expect(res).toEqual({ handled: false, status: 'forbidden' })
    expect(mockAnswerQuestionText).not.toHaveBeenCalled()
  })
})

describe('Markdown -> Slack mrkdwn conversion & chunking', () => {
  it('converts headings, bold, links, bullets, and preserves code blocks verbatim', () => {
    const md = [
      '## Release Notes',
      'Check [Transovo](https://transovo.ai) for **details** and ~~old~~.',
      '- Item one with `const x = **not_bold**`',
      '```ts',
      'const a = [1, 2] // **keep verbatim**',
      '```',
    ].join('\n')
    const out = markdownToMrkdwn(md)
    expect(out).toContain('*Release Notes*')
    expect(out).toContain('<https://transovo.ai|Transovo>')
    expect(out).toContain('*details*')
    expect(out).toContain('~old~')
    expect(out).toContain('• Item one with `const x = **not_bold**`')
    expect(out).toContain('const a = [1, 2] // **keep verbatim**')
  })

  it('splits long messages into <= 3800 char chunks', () => {
    const long = Array.from({ length: 120 }, (_, i) => `Paragraph ${i}: ` + 'x'.repeat(50)).join('\n\n')
    const chunks = splitSlackMessage(long, 1000)
    expect(chunks.length).toBeGreaterThan(3)
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000)
  })
})
