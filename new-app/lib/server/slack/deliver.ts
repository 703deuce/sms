import 'server-only'
import { HISTORY_TYPES, harnessFiles, harnessFileBytes, harnessItems } from '@/lib/server/agent-lab-harness'
import { redactSecrets } from '@/lib/server/agent-lab'
import { feedFrames, openLiveFeed } from '@/lib/server/agent-lab-read'
import { onQuestionsChange, pendingQuestions, type PendingQuestion } from '@/lib/server/agent-lab-questions'
import { markdownToMrkdwn, splitSlackMessage } from '@/lib/server/slack/mrkdwn'
import {
  slackAddReaction,
  slackPostMessage,
  slackRemoveReaction,
  slackSetThreadStatus,
  slackUploadFile,
} from '@/lib/server/slack/slack-api'
import {
  findResponsibilityRoutes,
  getDecryptedBotToken,
  publicAppOrigin,
  type SlackInstallWithRoutes,
} from '@/lib/server/slack/store'

export const SLACK_APPROVE_ACTION_ID = 'transovo_approve'
export const SLACK_REJECT_ACTION_ID = 'transovo_reject'

const TURN_MAX_WAIT_MS = 10 * 60 * 1000
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024
const MAX_FILES_PER_TURN = 4

export function buildApprovalBlocks(conversationId: string, q: PendingQuestion, appOrigin = publicAppOrigin()): unknown[] {
  const first = q.questions[0]
  const title = first?.header?.trim() || 'Approval required'
  const summary = redactSecrets(first?.question?.trim() || 'Your agent needs approval before continuing.')
  const detail = first?.detail ? redactSecrets(first.detail.trim()).slice(0, 1200) : ''
  const value = `${conversationId}:${q.key}`
  const approveLabel = first?.intent?.approve?.trim() || 'Approve'
  const rejectLabel = first?.intent?.reject?.trim() || 'Reject'

  const blocks: unknown[] = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${title}*\n${markdownToMrkdwn(summary)}`,
      },
    },
  ]
  if (detail) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `\`${detail.replace(/`/g, "'")}\`` }],
    })
  }
  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        action_id: SLACK_APPROVE_ACTION_ID,
        style: 'primary',
        text: { type: 'plain_text', text: approveLabel.slice(0, 75) },
        value,
      },
      {
        type: 'button',
        action_id: SLACK_REJECT_ACTION_ID,
        style: 'danger',
        text: { type: 'plain_text', text: rejectLabel.slice(0, 75) },
        value,
      },
    ],
  })
  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `<${appOrigin}/agent-lab?chat=${encodeURIComponent(conversationId)}|Open in Agent Lab> • Only clicking Approve or Reject responds (typing "approve" in chat does not approve).`,
      },
    ],
  })
  return blocks
}

async function uploadNewWorkspaceFiles(params: {
  botToken: string
  channelId: string
  threadTs: string
  conversationId: string
  beforeFiles: Map<string, string>
}): Promise<void> {
  const after = await harnessFiles(params.conversationId).catch(() => [])
  const fresh = after
    .filter((f) => {
      if (f.size <= 0 || f.size > MAX_UPLOAD_BYTES) return false
      if (f.path.startsWith('inputs/')) return false
      const prev = params.beforeFiles.get(f.path)
      return !prev || prev !== f.modifiedAt
    })
    .slice(0, MAX_FILES_PER_TURN)

  for (const f of fresh) {
    try {
      const buf = await harnessFileBytes(params.conversationId, f.path)
      if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) continue
      await slackUploadFile({
        botToken: params.botToken,
        channel: params.channelId,
        threadTs: params.threadTs,
        filename: f.name || f.path.split('/').pop() || 'attachment',
        bytes: buf,
        title: f.description || f.name,
      })
    } catch (err) {
      console.warn(`[slack deliver] file upload skipped for ${f.path}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}

/**
 * Subscribe to the live SSE feed for one harness turn (ZERO polling),
 * stream working status + approval cards, then post the final mrkdwn reply
 * and any newly created files back into the Slack thread.
 */
export async function deliverTurnToSlack(params: {
  install: SlackInstallWithRoutes
  botToken: string
  channelId: string
  threadTs: string
  messageTs: string
  conversationId: string
  afterMs: number
  agentName?: string
  appOrigin?: string
}): Promise<void> {
  const { install, botToken, channelId, threadTs, messageTs, conversationId, afterMs } = params
  const origin = params.appOrigin || publicAppOrigin()

  const beforeList = await harnessFiles(conversationId).catch(() => [])
  const beforeFiles = new Map(beforeList.map((f) => [f.path, f.modifiedAt]))

  const usedAssistantStatus = await slackSetThreadStatus({
    botToken,
    channel: channelId,
    threadTs,
    status: params.agentName ? `${params.agentName} is working...` : 'is working...',
  })
  if (!usedAssistantStatus && messageTs) {
    await slackAddReaction({ botToken, channel: channelId, timestamp: messageTs, name: 'eyes' })
  }

  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TURN_MAX_WAIT_MS)
  const postedQuestionKeys = new Set<string>()

  const postPendingQuestions = async () => {
    const qs = pendingQuestions(conversationId)
    for (const q of qs) {
      if (postedQuestionKeys.has(q.key)) continue
      postedQuestionKeys.add(q.key)
      try {
        if (install.approvalsInSlack) {
          await slackPostMessage({
            botToken,
            channel: channelId,
            threadTs,
            text: q.questions[0]?.question || 'Approval required in Agent Lab.',
            blocks: buildApprovalBlocks(conversationId, q, origin),
          })
        } else {
          await slackPostMessage({
            botToken,
            channel: channelId,
            threadTs,
            text: `Approval required to continue: <${origin}/agent-lab?chat=${encodeURIComponent(conversationId)}|Review in Agent Lab>`,
          })
        }
      } catch (err) {
        console.warn(`[slack deliver] failed posting approval card: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  const offQuestions = onQuestionsChange(conversationId, () => {
    void postPendingQuestions()
  })
  void postPendingQuestions()

  const agentTexts: string[] = []
  let turnEnded = false

  try {
    let reader = await openLiveFeed(conversationId, afterMs, HISTORY_TYPES, abort.signal)
    if (!reader && !abort.signal.aborted) {
      await new Promise((r) => setTimeout(r, 600))
      reader = await openLiveFeed(conversationId, afterMs, HISTORY_TYPES, abort.signal)
    }

    if (reader) {
      for await (const frame of feedFrames(reader)) {
        if (abort.signal.aborted) break
        const events: any[] =
          frame.event === 'init' && Array.isArray(frame.data?.events)
            ? frame.data.events
            : frame.data && typeof frame.data === 'object'
              ? [frame.data]
              : []

        for (const e of events) {
          if (!e || typeof e !== 'object') continue
          if (typeof e.time === 'number' && e.time < afterMs - 2_000) continue
          const items = harnessItems([e])
          for (const item of items) {
            if (item.type === 'message' && item.role === 'agent' && typeof item.text === 'string' && item.text.trim()) {
              agentTexts.push(redactSecrets(item.text.trim()))
            }
          }
          if (e.type === 'turn/end') {
            turnEnded = true
            break
          }
        }
        if (turnEnded) break
      }
    }

    const finalText = agentTexts.length > 0 ? agentTexts[agentTexts.length - 1] : ''
    if (finalText) {
      const mrkdwn = markdownToMrkdwn(finalText)
      const chunks = splitSlackMessage(mrkdwn)
      for (const chunk of chunks) {
        await slackPostMessage({
          botToken,
          channel: channelId,
          threadTs,
          text: chunk,
        })
      }
    } else if (!abort.signal.aborted) {
      await slackPostMessage({
        botToken,
        channel: channelId,
        threadTs,
        text: `Finished working — view full details in <${origin}/agent-lab?chat=${encodeURIComponent(conversationId)}|Agent Lab>.`,
      })
    }

    await uploadNewWorkspaceFiles({
      botToken,
      channelId,
      threadTs,
      conversationId,
      beforeFiles,
    })
  } catch (err) {
    console.warn(`[slack deliver] stream error for ${conversationId}: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    clearTimeout(timer)
    offQuestions()
    abort.abort()
    if (usedAssistantStatus) {
      await slackSetThreadStatus({ botToken, channel: channelId, threadTs, status: '' })
    } else if (messageTs) {
      await slackRemoveReaction({ botToken, channel: channelId, timestamp: messageTs, name: 'eyes' })
    }
  }
}

/**
 * Proactive Responsibility completion hook: posts a concise update into any mapped
 * Slack channel with postResponsibilityUpdates enabled (zero polling).
 */
export async function postResponsibilityUpdateToSlack(params: {
  customerId: string
  agentId: string
  projectSlug?: string | null
  title: string
  summary: string
  conversationId?: string | null
  appOrigin?: string
}): Promise<{ posted: number; channels: string[] }> {
  const found = await findResponsibilityRoutes(params.customerId, params.agentId, params.projectSlug)
  if (!found || found.routes.length === 0) return { posted: 0, channels: [] }

  const botToken = getDecryptedBotToken(found.install)
  const origin = params.appOrigin || publicAppOrigin()
  const cleanSummary = markdownToMrkdwn(redactSecrets(params.summary))
  const link = params.conversationId
    ? `\n<${origin}/agent-lab?chat=${encodeURIComponent(params.conversationId)}|Open in Agent Lab>`
    : ''
  const text = `*${params.title.trim() || 'Responsibility update'}*\n${cleanSummary}${link}`

  const postedChannels: string[] = []
  for (const route of found.routes) {
    try {
      await slackPostMessage({
        botToken,
        channel: route.channelId,
        text: splitSlackMessage(text)[0] ?? text.slice(0, 3800),
      })
      postedChannels.push(route.channelId)
    } catch (err) {
      console.warn(`[slack responsibility] post failed for ${route.channelId}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return { posted: postedChannels.length, channels: postedChannels }
}
