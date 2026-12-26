import 'server-only'
import { randomUUID } from 'node:crypto'
import { buildIsolatedAgentPrefix, fetchAllAgents } from '@/lib/server/agent-lab-agents'
import {
  harness,
  harnessCancel,
  harnessPrompt,
  invalidateHarnessChatsCache,
  noteHarnessChatKnown,
} from '@/lib/server/agent-lab-harness'
import { answerQuestionText } from '@/lib/server/agent-lab-questions'
import {
  deliverTurnToSlack,
  SLACK_APPROVE_ACTION_ID,
  SLACK_REJECT_ACTION_ID,
} from '@/lib/server/slack/deliver'
import { slackPostMessage, slackUpdateMessage } from '@/lib/server/slack/slack-api'
import {
  createThreadBinding,
  findThreadBinding,
  getDecryptedBotToken,
  markInstallStatus,
  type SlackInstallWithRoutes,
} from '@/lib/server/slack/store'

export type SlackEventPayload = {
  type?: string
  event_id?: string
  team_id?: string
  challenge?: string
  event?: {
    type?: string
    subtype?: string
    channel?: string
    channel_type?: string
    user?: string
    bot_id?: string
    text?: string
    ts?: string
    thread_ts?: string
    assistant_thread?: { channel_id?: string; thread_ts?: string }
  }
}

export type SlackInteractionPayload = {
  type?: string
  team?: { id?: string }
  user?: { id?: string; username?: string; name?: string }
  channel?: { id?: string }
  message?: { ts?: string; thread_ts?: string; text?: string }
  response_url?: string
  actions?: Array<{
    action_id?: string
    value?: string
    action_ts?: string
  }>
}

/** Pure helper: check if a Slack user is allowed by the install's allowlist. */
export function isSlackUserAllowed(allowedSlackUserIds: readonly string[], slackUserId: string | undefined): boolean {
  if (!slackUserId) return false
  if (allowedSlackUserIds.length === 0) return true
  return allowedSlackUserIds.includes(slackUserId)
}

/** Pure helper: suppress bot messages and edit/delete subtypes to prevent self-reply loops. */
export function shouldIgnoreSlackMessageEvent(
  event: NonNullable<SlackEventPayload['event']>,
  botUserId: string,
): boolean {
  if (event.bot_id) return true
  if (event.user && event.user === botUserId) return true
  if (event.subtype && event.subtype !== 'file_share' && event.subtype !== 'thread_broadcast') {
    return true
  }
  return false
}

/** Strip a leading <@BOT_ID> mention from a Slack message without touching the rest of the text. */
export function stripLeadingBotMention(text: string, botUserId: string): string {
  const trimmed = text.trim()
  const prefix = `<@${botUserId}>`
  if (trimmed.startsWith(prefix)) {
    return trimmed.slice(prefix.length).replace(/^[:,\s]+/, '').trim()
  }
  return trimmed
}

/**
 * Process a verified, deduplicated Slack Events API envelope asynchronously.
 * Note: typed "approve" in Slack chat is treated as an ordinary user message and
 * NEVER approves a pending approval card (only HMAC-verified Block Kit button callbacks do).
 */
export async function handleSlackEventEnvelope(params: {
  install: SlackInstallWithRoutes
  envelope: SlackEventPayload
  appOrigin?: string
}): Promise<{ handled: boolean; reason?: string; conversationId?: string }> {
  const { install, envelope } = params
  const event = envelope.event
  if (!event || !event.type) return { handled: false, reason: 'no_event' }

  if (event.type === 'app_uninstalled' || event.type === 'tokens_revoked') {
    await markInstallStatus(install.id, 'revoked')
    return { handled: true, reason: event.type }
  }

  if (event.type === 'agent_session_stopped') {
    const channelId = event.assistant_thread?.channel_id || event.channel
    const threadTs = event.assistant_thread?.thread_ts || event.thread_ts || event.ts
    if (channelId && threadTs) {
      const binding = await findThreadBinding(install.id, channelId, threadTs)
      if (binding) {
        await harnessCancel(binding.conversationId).catch(() => {})
        return { handled: true, reason: 'stopped', conversationId: binding.conversationId }
      }
    }
    return { handled: false, reason: 'stop_no_binding' }
  }

  if (event.type !== 'app_mention' && event.type !== 'message') {
    return { handled: false, reason: `ignored_type:${event.type}` }
  }

  if (shouldIgnoreSlackMessageEvent(event, install.botUserId)) {
    return { handled: false, reason: 'bot_or_subtype' }
  }

  const channelId = event.channel?.trim()
  const messageTs = event.ts?.trim()
  const threadTs = (event.thread_ts || event.ts || '').trim()
  const userId = event.user?.trim()
  if (!channelId || !messageTs || !threadTs || !userId) {
    return { handled: false, reason: 'missing_fields' }
  }

  const isDm = event.channel_type === 'im' || channelId.startsWith('D')
  const isAppMention =
    event.type === 'app_mention' ||
    Boolean(event.text && event.text.includes(`<@${install.botUserId}>`))

  const existingThread = await findThreadBinding(install.id, channelId, threadTs)

  const channelRoute = isDm
    ? install.routes.find((r) => r.channelId === 'DM') ?? null
    : install.routes.find((r) => r.channelId === channelId) ?? null

  if (!isDm && !isAppMention && !existingThread) {
    const requireMention = channelRoute ? channelRoute.requireMention : true
    if (requireMention) {
      return { handled: false, reason: 'mention_required' }
    }
  }

  const botToken = getDecryptedBotToken(install)

  if (!isSlackUserAllowed(install.allowedSlackUserIds, userId)) {
    await slackPostMessage({
      botToken,
      channel: channelId,
      threadTs,
      text: "You're not allowed to direct this agent.",
    }).catch(() => {})
    return { handled: false, reason: 'user_not_allowed' }
  }

  const rawText = stripLeadingBotMention(event.text ?? '', install.botUserId)
  if (!rawText) return { handled: false, reason: 'empty_text' }

  const allAgents = await fetchAllAgents().catch(() => ({ items: [], default_id: '' }))
  const resolvedAgentId =
    existingThread?.agentId ||
    channelRoute?.agentId ||
    install.defaultAgentId ||
    allAgents.default_id ||
    ''
  const resolvedProjectSlug = existingThread?.projectSlug ?? channelRoute?.projectSlug ?? null
  const agentName = allAgents.items.find((a) => a.id === resolvedAgentId)?.name

  const unmappedChannel = !isDm && !channelRoute && !existingThread
  if (unmappedChannel) {
    await slackPostMessage({
      botToken,
      channel: channelId,
      threadTs,
      text: `This channel isn't mapped to a specific agent yet — routing to ${agentName || 'your default agent'}. You can map channels in Agent Lab → Connections → Slack.`,
    }).catch(() => {})
  }

  const conversationId = existingThread?.conversationId || randomUUID()
  const isNewThread = !existingThread

  if (isNewThread) {
    await createThreadBinding({
      installId: install.id,
      customerId: install.customerId,
      teamId: install.teamId,
      channelId,
      threadTs,
      conversationId,
      agentId: resolvedAgentId,
      projectSlug: resolvedProjectSlug,
      unmappedNoticed: unmappedChannel,
    })
  }

  const afterMs = Date.now()
  const projectNote = resolvedProjectSlug ? `[Slack context: project=${resolvedProjectSlug}]\n` : ''
  const [agentPrefix, preparedClient] = await Promise.all([
    buildIsolatedAgentPrefix(conversationId, resolvedAgentId || undefined).catch(() => ''),
    harness(conversationId, { agentId: resolvedAgentId || undefined, main: true }),
  ])

  await harnessPrompt(conversationId, agentPrefix + projectNote + rawText, {
    agentId: resolvedAgentId || undefined,
    main: true,
    requestId: randomUUID(),
    client: preparedClient,
  })
  invalidateHarnessChatsCache()
  noteHarnessChatKnown(conversationId, { agentId: resolvedAgentId || null })

  await deliverTurnToSlack({
    install,
    botToken,
    channelId,
    threadTs,
    messageTs,
    conversationId,
    afterMs,
    agentName,
    appOrigin: params.appOrigin,
  })

  return { handled: true, conversationId }
}

/** Parse a Block Kit approval button value ("<chatId>:<key>"). */
export function parseApprovalButtonValue(raw: string | undefined): { chatId: string; key: string } | null {
  if (!raw) return null
  const idx = raw.indexOf(':')
  if (idx <= 0 || idx === raw.length - 1) return null
  const chatId = raw.slice(0, idx).trim()
  const key = raw.slice(idx + 1).trim()
  if (!chatId || !key) return null
  return { chatId, key }
}

/**
 * Process a verified Slack Interactive Block Kit button callback (Approve / Reject).
 * Wired directly to answerQuestionText (the exact same mechanism as the web approval card).
 */
export async function handleSlackInteractionPayload(params: {
  install: SlackInstallWithRoutes
  payload: SlackInteractionPayload
}): Promise<{ handled: boolean; status: 'approved' | 'rejected' | 'gone' | 'forbidden' | 'ignored' }> {
  const { install, payload } = params
  if (payload.type !== 'block_actions' || !Array.isArray(payload.actions) || payload.actions.length === 0) {
    return { handled: false, status: 'ignored' }
  }

  const action = payload.actions[0]
  const actionId = action?.action_id
  if (actionId !== SLACK_APPROVE_ACTION_ID && actionId !== SLACK_REJECT_ACTION_ID) {
    return { handled: false, status: 'ignored' }
  }

  const userId = payload.user?.id?.trim()
  const botToken = getDecryptedBotToken(install)
  const channelId = payload.channel?.id
  const messageTs = payload.message?.ts

  if (!isSlackUserAllowed(install.allowedSlackUserIds, userId)) {
    if (channelId && messageTs) {
      await slackPostMessage({
        botToken,
        channel: channelId,
        threadTs: payload.message?.thread_ts || messageTs,
        text: `<@${userId || 'unknown'}> is not allowed to approve actions for this agent.`,
      }).catch(() => {})
    }
    return { handled: false, status: 'forbidden' }
  }

  const parsed = parseApprovalButtonValue(action?.value)
  if (!parsed) return { handled: false, status: 'ignored' }

  const isApprove = actionId === SLACK_APPROVE_ACTION_ID
  const decisionText = isApprove ? 'Approve' : 'Reject'
  const result = answerQuestionText(parsed.chatId, parsed.key, decisionText)

  const summaryLine =
    result === 'ok'
      ? isApprove
        ? `✅ *Approved* by <@${userId}>`
        : `❌ *Rejected* by <@${userId}>`
      : `ℹ️ This approval request is no longer open (already answered or expired).`

  const updatedBlocks = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: summaryLine,
      },
    },
  ]

  if (channelId && messageTs) {
    await slackUpdateMessage({
      botToken,
      channel: channelId,
      ts: messageTs,
      text: summaryLine,
      blocks: updatedBlocks,
    }).catch(() => {})
  }

  if (result === 'gone') return { handled: true, status: 'gone' }
  return { handled: true, status: isApprove ? 'approved' : 'rejected' }
}
