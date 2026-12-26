import 'server-only'
import { after } from 'next/server'
import { extractSlackSignatureHeaders, verifySlackSignature } from '@/lib/server/slack/verify'
import {
  claimSlackEventId,
  getDecryptedSigningSecret,
  getInstallById,
  getInstallByTeamId,
  publicAppOrigin,
  type SlackInstallWithRoutes,
} from '@/lib/server/slack/store'
import {
  handleSlackEventEnvelope,
  handleSlackInteractionPayload,
  type SlackEventPayload,
  type SlackInteractionPayload,
} from '@/lib/server/slack/route-inbound'

/**
 * Shared Slack Events API webhook handler for both OAuth platform URL (/events)
 * and manual per-install URL (/events/[installId]).
 * 1. Read exact raw body BEFORE JSON parse.
 * 2. Verify HMAC-SHA256 + <= 300s timestamp replay window -> 401 on any failure.
 * 3. Respond to url_verification challenge with { challenge }.
 * 4. Deduplicate event_id atomically (ignoring Slack retries).
 * 5. Ack 200 OK immediately (< 3s) and dispatch asynchronously via Next.js after().
 */
export async function processSlackEventsWebhook(request: Request, installId?: string): Promise<Response> {
  const rawBody = await request.text()
  const { timestamp, signature } = extractSlackSignatureHeaders(request)

  let preloadedInstall: SlackInstallWithRoutes | null = null
  let signingSecret: string | null = null

  if (installId) {
    preloadedInstall = await getInstallById(installId)
    if (!preloadedInstall) {
      return Response.json({ error: 'Invalid Slack signature' }, { status: 401 })
    }
    signingSecret = getDecryptedSigningSecret(preloadedInstall)
  } else {
    signingSecret = process.env.SLACK_SIGNING_SECRET?.trim() || null
  }

  const verified = verifySlackSignature({ rawBody, timestamp, signature, signingSecret })
  if (!verified.ok) {
    return Response.json({ error: 'Invalid Slack signature', reason: verified.reason }, { status: 401 })
  }

  let envelope: SlackEventPayload
  try {
    envelope = JSON.parse(rawBody) as SlackEventPayload
  } catch {
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  if (envelope.type === 'url_verification') {
    if (typeof envelope.challenge !== 'string' || !envelope.challenge) {
      return Response.json({ error: 'Missing challenge' }, { status: 400 })
    }
    return Response.json({ challenge: envelope.challenge })
  }

  if (envelope.type !== 'event_callback') {
    return Response.json({ ok: true })
  }

  const eventId = envelope.event_id?.trim()
  if (eventId) {
    const claimed = await claimSlackEventId(eventId)
    if (!claimed) {
      return Response.json({ ok: true, duplicate: true })
    }
  }

  const install =
    preloadedInstall ??
    (envelope.team_id ? await getInstallByTeamId(envelope.team_id) : null)

  if (!install || install.status === 'revoked') {
    return Response.json({ ok: true, ignored: 'unknown_install' })
  }

  const appOrigin = publicAppOrigin(request)
  after(async () => {
    try {
      await handleSlackEventEnvelope({ install, envelope, appOrigin })
    } catch (err) {
      console.error(`[slack events] async dispatch error: ${err instanceof Error ? err.message : String(err)}`)
    }
  })

  return Response.json({ ok: true })
}

/**
 * Shared Slack Interactivity webhook handler for both OAuth platform URL (/interactions)
 * and manual per-install URL (/interactions/[installId]).
 * Verifies HMAC-SHA256 on raw application/x-www-form-urlencoded body BEFORE parsing payload=...
 */
export async function processSlackInteractionsWebhook(request: Request, installId?: string): Promise<Response> {
  const rawBody = await request.text()
  const { timestamp, signature } = extractSlackSignatureHeaders(request)

  let preloadedInstall: SlackInstallWithRoutes | null = null
  let signingSecret: string | null = null

  if (installId) {
    preloadedInstall = await getInstallById(installId)
    if (!preloadedInstall) {
      return Response.json({ error: 'Invalid Slack signature' }, { status: 401 })
    }
    signingSecret = getDecryptedSigningSecret(preloadedInstall)
  } else {
    signingSecret = process.env.SLACK_SIGNING_SECRET?.trim() || null
  }

  const verified = verifySlackSignature({ rawBody, timestamp, signature, signingSecret })
  if (!verified.ok) {
    return Response.json({ error: 'Invalid Slack signature', reason: verified.reason }, { status: 401 })
  }

  const params = new URLSearchParams(rawBody)
  const payloadRaw = params.get('payload')
  if (!payloadRaw) {
    return Response.json({ error: 'Missing payload' }, { status: 400 })
  }

  let payload: SlackInteractionPayload
  try {
    payload = JSON.parse(payloadRaw) as SlackInteractionPayload
  } catch {
    return Response.json({ error: 'Invalid payload JSON' }, { status: 400 })
  }

  const actionTs = payload.actions?.[0]?.action_ts?.trim()
  if (actionTs) {
    const claimed = await claimSlackEventId(`action:${payload.team?.id || installId || 'oauth'}:${actionTs}`)
    if (!claimed) {
      return Response.json({ ok: true, duplicate: true })
    }
  }

  const install =
    preloadedInstall ??
    (payload.team?.id ? await getInstallByTeamId(payload.team.id) : null)

  if (!install || install.status === 'revoked') {
    return Response.json({ ok: true })
  }

  after(async () => {
    try {
      await handleSlackInteractionPayload({ install, payload })
    } catch (err) {
      console.error(`[slack interactions] async dispatch error: ${err instanceof Error ? err.message : String(err)}`)
    }
  })

  return Response.json({ ok: true })
}
