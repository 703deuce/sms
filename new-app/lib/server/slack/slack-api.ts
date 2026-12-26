import 'server-only'
import { redactSlackSecrets } from '@/lib/server/slack/crypto'

const SLACK_API_BASE = 'https://slack.com/api'

type SlackApiResponse = {
  ok: boolean
  error?: string
  [key: string]: unknown
}

async function slackRpc<T extends SlackApiResponse>(
  method: string,
  botToken: string,
  body?: Record<string, unknown>,
  timeoutMs = 15_000,
): Promise<T> {
  const res = await fetch(`${SLACK_API_BASE}/${method}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${botToken}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: body ? JSON.stringify(body) : '{}',
    signal: AbortSignal.timeout(timeoutMs),
  })
  const data = (await res.json().catch(() => ({ ok: false, error: `http_${res.status}` }))) as T
  if (!res.ok || !data.ok) {
    const err = redactSlackSecrets(String(data.error || `http_${res.status}`))
    throw new Error(`Slack ${method} failed: ${err}`)
  }
  return data
}

export type SlackAuthTestResult = {
  ok: true
  teamId: string
  teamName: string
  botUserId: string
  botId?: string
  url?: string
}

export async function slackAuthTest(botToken: string): Promise<SlackAuthTestResult> {
  const data = await slackRpc<
    SlackApiResponse & { team_id?: string; team?: string; user_id?: string; bot_id?: string; url?: string }
  >('auth.test', botToken)
  if (!data.team_id || !data.user_id) {
    throw new Error('Slack auth.test did not return team_id and user_id')
  }
  return {
    ok: true,
    teamId: data.team_id,
    teamName: data.team || data.team_id,
    botUserId: data.user_id,
    botId: data.bot_id,
    url: data.url,
  }
}

export type SlackOAuthAccessResult = {
  teamId: string
  teamName: string
  botUserId: string
  botToken: string
  installerSlackUserId: string | null
  scope: string
}

export async function slackOAuthV2Access(params: {
  clientId: string
  clientSecret: string
  code: string
  redirectUri: string
}): Promise<SlackOAuthAccessResult> {
  const form = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code: params.code,
    redirect_uri: params.redirectUri,
  })
  const res = await fetch(`${SLACK_API_BASE}/oauth.v2.access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    signal: AbortSignal.timeout(15_000),
  })
  const data = (await res.json().catch(() => ({ ok: false, error: `http_${res.status}` }))) as SlackApiResponse & {
    access_token?: string
    bot_user_id?: string
    scope?: string
    team?: { id?: string; name?: string }
    authed_user?: { id?: string }
  }
  if (!res.ok || !data.ok || !data.access_token || !data.team?.id || !data.bot_user_id) {
    throw new Error(`Slack oauth.v2.access failed: ${redactSlackSecrets(String(data.error || 'missing_fields'))}`)
  }
  return {
    teamId: data.team.id,
    teamName: data.team.name || data.team.id,
    botUserId: data.bot_user_id,
    botToken: data.access_token,
    installerSlackUserId: data.authed_user?.id ?? null,
    scope: data.scope ?? '',
  }
}

export type SlackChannelInfo = {
  id: string
  name: string
  isPrivate: boolean
  isMember: boolean
}

export async function slackListChannels(botToken: string): Promise<SlackChannelInfo[]> {
  const channels: SlackChannelInfo[] = []
  let cursor = ''
  for (let page = 0; page < 5; page++) {
    const qs = new URLSearchParams({
      types: 'public_channel,private_channel',
      exclude_archived: 'true',
      limit: '200',
      ...(cursor ? { cursor } : {}),
    })
    const res = await fetch(`${SLACK_API_BASE}/conversations.list?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${botToken}` },
      signal: AbortSignal.timeout(15_000),
    })
    const data = (await res.json().catch(() => ({ ok: false, error: `http_${res.status}` }))) as SlackApiResponse & {
      channels?: Array<{ id: string; name?: string; is_private?: boolean; is_member?: boolean }>
      response_metadata?: { next_cursor?: string }
    }
    if (!res.ok || !data.ok) {
      throw new Error(`Slack conversations.list failed: ${redactSlackSecrets(String(data.error || res.status))}`)
    }
    for (const c of data.channels ?? []) {
      if (!c.id) continue
      channels.push({
        id: c.id,
        name: c.name || c.id,
        isPrivate: Boolean(c.is_private),
        isMember: Boolean(c.is_member),
      })
    }
    cursor = data.response_metadata?.next_cursor?.trim() || ''
    if (!cursor) break
  }
  channels.sort((a, b) => a.name.localeCompare(b.name))
  return channels
}

export async function slackPostMessage(params: {
  botToken: string
  channel: string
  text: string
  threadTs?: string
  blocks?: unknown[]
  unfurlLinks?: boolean
}): Promise<{ ts: string; channel: string }> {
  const data = await slackRpc<SlackApiResponse & { ts?: string; channel?: string }>('chat.postMessage', params.botToken, {
    channel: params.channel,
    text: params.text,
    ...(params.threadTs ? { thread_ts: params.threadTs } : {}),
    ...(params.blocks ? { blocks: params.blocks } : {}),
    unfurl_links: params.unfurlLinks ?? false,
    unfurl_media: true,
  })
  return { ts: String(data.ts ?? ''), channel: String(data.channel ?? params.channel) }
}

export async function slackUpdateMessage(params: {
  botToken: string
  channel: string
  ts: string
  text: string
  blocks?: unknown[]
}): Promise<void> {
  await slackRpc('chat.update', params.botToken, {
    channel: params.channel,
    ts: params.ts,
    text: params.text,
    ...(params.blocks ? { blocks: params.blocks } : {}),
  })
}

export async function slackSetThreadStatus(params: {
  botToken: string
  channel: string
  threadTs: string
  status: string
}): Promise<boolean> {
  try {
    await slackRpc('assistant.threads.setStatus', params.botToken, {
      channel_id: params.channel,
      thread_ts: params.threadTs,
      status: params.status,
    }, 5_000)
    return true
  } catch {
    return false
  }
}

export async function slackAddReaction(params: {
  botToken: string
  channel: string
  timestamp: string
  name: string
}): Promise<void> {
  await slackRpc('reactions.add', params.botToken, {
    channel: params.channel,
    timestamp: params.timestamp,
    name: params.name,
  }, 5_000).catch(() => {})
}

export async function slackRemoveReaction(params: {
  botToken: string
  channel: string
  timestamp: string
  name: string
}): Promise<void> {
  await slackRpc('reactions.remove', params.botToken, {
    channel: params.channel,
    timestamp: params.timestamp,
    name: params.name,
  }, 5_000).catch(() => {})
}

/**
 * Upload a file/screenshot into a Slack thread using Slack's modern 2-step external upload API:
 *   1. files.getUploadURLExternal
 *   2. POST raw bytes to upload_url
 *   3. files.completeUploadExternal
 */
export async function slackUploadFile(params: {
  botToken: string
  channel: string
  threadTs?: string
  filename: string
  bytes: Uint8Array
  title?: string
  initialComment?: string
}): Promise<{ fileId: string }> {
  const step1 = await slackRpc<SlackApiResponse & { upload_url?: string; file_id?: string }>(
    'files.getUploadURLExternal',
    params.botToken,
    {
      filename: params.filename,
      length: params.bytes.byteLength,
    },
    15_000,
  )
  if (!step1.upload_url || !step1.file_id) {
    throw new Error('Slack files.getUploadURLExternal did not return upload_url/file_id')
  }

  const uploadRes = await fetch(step1.upload_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: Buffer.from(params.bytes),
    signal: AbortSignal.timeout(30_000),
  })
  if (!uploadRes.ok) {
    throw new Error(`Slack file binary upload failed: http_${uploadRes.status}`)
  }

  await slackRpc('files.completeUploadExternal', params.botToken, {
    files: [{ id: step1.file_id, title: params.title || params.filename }],
    channel_id: params.channel,
    ...(params.threadTs ? { thread_ts: params.threadTs } : {}),
    ...(params.initialComment ? { initial_comment: params.initialComment } : {}),
  })
  return { fileId: step1.file_id }
}
