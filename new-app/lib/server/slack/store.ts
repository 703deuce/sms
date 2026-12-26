import 'server-only'
import type { SlackInstall, SlackRoute, SlackThread } from '@prisma/client'
import { getPrisma } from '@/lib/server/db'
import { requireAgentPrincipal } from '@/lib/server/agent-lab-workers'
import { decryptSlackSecret, encryptSlackSecret, generateSlackInstallId } from '@/lib/server/slack/crypto'

export type SlackInstallWithRoutes = SlackInstall & { routes: SlackRoute[] }

export type SafeSlackRouteView = {
  id: string
  channel_id: string
  channel_name: string
  agent_id: string
  project_slug: string | null
  require_mention: boolean
  post_responsibility_updates: boolean
  channelId: string
  channelName: string
  agentId: string
  projectSlug: string | null
  requireMention: boolean
  postResponsibilityUpdates: boolean
}

export type SafeSlackInstallView = {
  id: string
  install_id: string
  installId: string
  customer_id: string
  customerId: string
  mode: 'oauth' | 'manual'
  team_id: string
  teamId: string
  team_name: string
  teamName: string
  bot_user_id: string
  botUserId: string
  installer_slack_user_id: string | null
  installerSlackUserId: string | null
  status: string
  approvals_in_slack: boolean
  approvalsInSlack: boolean
  allowed_slack_user_ids: string[]
  allowedSlackUserIds: string[]
  default_agent_id: string | null
  defaultAgentId: string | null
  bot_token_saved: boolean
  signing_secret_saved: boolean
  hasBotToken: boolean
  hasSigningSecret: boolean
  events_url: string
  interactions_url: string
  eventsUrl: string
  interactionsUrl: string
  oauth_available: boolean
  routes: SafeSlackRouteView[]
  createdAt: string
  updatedAt: string
}

export function publicAppOrigin(request?: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    'https://transovo.ai'
  if (configured) return configured.replace(/\/+$/, '')
  if (request) {
    try {
      const u = new URL(request.url)
      return `${u.protocol}//${u.host}`
    } catch {
      /* fallback */
    }
  }
  return 'https://transovo.ai'
}

export function isSlackOAuthConfigured(): boolean {
  return Boolean(
    process.env.SLACK_CLIENT_ID?.trim() &&
    process.env.SLACK_CLIENT_SECRET?.trim() &&
    process.env.SLACK_SIGNING_SECRET?.trim(),
  )
}

/**
 * Strictly write-only redaction: NEVER exposes botTokenEnc, signingSecretEnc,
 * or any decrypted secret in API responses or logs.
 */
export function toSafeInstallView(install: SlackInstallWithRoutes, origin = publicAppOrigin()): SafeSlackInstallView {
  const mode = install.mode === 'oauth' ? 'oauth' : 'manual'
  const base = origin.replace(/\/+$/, '')
  const hasBotToken = Boolean(install.botTokenEnc)
  const hasSigningSecret =
    mode === 'oauth' ? Boolean(process.env.SLACK_SIGNING_SECRET?.trim()) : Boolean(install.signingSecretEnc)
  const eventsUrl =
    mode === 'oauth'
      ? `${base}/api/agent-lab/slack/events`
      : `${base}/api/agent-lab/slack/events/${encodeURIComponent(install.id)}`
  const interactionsUrl =
    mode === 'oauth'
      ? `${base}/api/agent-lab/slack/interactions`
      : `${base}/api/agent-lab/slack/interactions/${encodeURIComponent(install.id)}`
  return {
    id: install.id,
    install_id: install.id,
    installId: install.id,
    customer_id: install.customerId,
    customerId: install.customerId,
    mode,
    team_id: install.teamId,
    teamId: install.teamId,
    team_name: install.teamName,
    teamName: install.teamName,
    bot_user_id: install.botUserId,
    botUserId: install.botUserId,
    installer_slack_user_id: install.installerSlackUserId ?? null,
    installerSlackUserId: install.installerSlackUserId ?? null,
    status: install.status,
    approvals_in_slack: install.approvalsInSlack,
    approvalsInSlack: install.approvalsInSlack,
    allowed_slack_user_ids: [...install.allowedSlackUserIds],
    allowedSlackUserIds: [...install.allowedSlackUserIds],
    default_agent_id: install.defaultAgentId ?? null,
    defaultAgentId: install.defaultAgentId ?? null,
    bot_token_saved: hasBotToken,
    signing_secret_saved: hasSigningSecret,
    hasBotToken,
    hasSigningSecret,
    events_url: eventsUrl,
    interactions_url: interactionsUrl,
    eventsUrl,
    interactionsUrl,
    oauth_available: isSlackOAuthConfigured(),
    routes: (install.routes ?? []).map((r) => ({
      id: r.id,
      channel_id: r.channelId,
      channel_name: r.channelName,
      agent_id: r.agentId,
      project_slug: r.projectSlug ?? null,
      require_mention: r.requireMention,
      post_responsibility_updates: r.postResponsibilityUpdates,
      channelId: r.channelId,
      channelName: r.channelName,
      agentId: r.agentId,
      projectSlug: r.projectSlug ?? null,
      requireMention: r.requireMention,
      postResponsibilityUpdates: r.postResponsibilityUpdates,
    })),
    createdAt: install.createdAt.toISOString(),
    updatedAt: install.updatedAt.toISOString(),
  }
}

export async function resolveSlackCustomer(
  request: Request,
): Promise<{ ok: true; customerId: string } | { ok: false; response: Response }> {
  const auth = await requireAgentPrincipal(request)
  if (!auth.ok) return { ok: false, response: auth.response }
  const customerId = auth.principal.isTestMode ? 'tony' : auth.principal.customerKey
  return { ok: true, customerId }
}

export async function getInstallForCustomer(customerId: string): Promise<SlackInstallWithRoutes | null> {
  const prisma = getPrisma()
  return prisma.slackInstall.findFirst({
    where: { customerId },
    include: { routes: { orderBy: { createdAt: 'asc' } } },
    orderBy: { updatedAt: 'desc' },
  })
}

export async function getInstallById(installId: string): Promise<SlackInstallWithRoutes | null> {
  const prisma = getPrisma()
  return prisma.slackInstall.findUnique({
    where: { id: installId },
    include: { routes: { orderBy: { createdAt: 'asc' } } },
  })
}

export async function getInstallByTeamId(teamId: string): Promise<SlackInstallWithRoutes | null> {
  const prisma = getPrisma()
  return prisma.slackInstall.findUnique({
    where: { teamId },
    include: { routes: { orderBy: { createdAt: 'asc' } } },
  })
}

export function getDecryptedBotToken(install: SlackInstall): string {
  const token = decryptSlackSecret(install.botTokenEnc)
  if (!token) throw new Error('Slack bot token is missing')
  return token
}

export function getDecryptedSigningSecret(install: SlackInstall): string | null {
  if (install.mode === 'oauth') {
    return process.env.SLACK_SIGNING_SECRET?.trim() || null
  }
  return decryptSlackSecret(install.signingSecretEnc)
}

export type UpsertSlackInstallInput = {
  customerId: string
  mode: 'oauth' | 'manual'
  teamId: string
  teamName: string
  botUserId: string
  botToken: string
  signingSecret?: string | null
  installerSlackUserId?: string | null
  defaultAgentId?: string | null
  approvalsInSlack?: boolean
  allowedSlackUserIds?: string[]
  installId?: string
}

/**
 * Save or update a customer's Slack install with AES-256-GCM encrypted secrets.
 * Enforces unique team_id per customer: a second customer cannot claim the same Slack workspace.
 */
export async function upsertSlackInstall(input: UpsertSlackInstallInput): Promise<SlackInstallWithRoutes> {
  const prisma = getPrisma()
  const existingByTeam = await prisma.slackInstall.findUnique({ where: { teamId: input.teamId } })
  if (existingByTeam && existingByTeam.customerId !== input.customerId) {
    const err = new Error('This Slack workspace is already connected to another Transovo account.') as Error & { status?: number }
    err.status = 409
    throw err
  }

  const botTokenEnc = encryptSlackSecret(input.botToken)
  const signingSecretEnc =
    input.mode === 'manual' && input.signingSecret?.trim()
      ? encryptSlackSecret(input.signingSecret)
      : input.mode === 'oauth'
        ? null
        : existingByTeam?.signingSecretEnc ?? null

  const cleanAllowlist = Array.from(
    new Set(
      (input.allowedSlackUserIds ??
        (existingByTeam?.allowedSlackUserIds?.length
          ? existingByTeam.allowedSlackUserIds
          : input.installerSlackUserId
            ? [input.installerSlackUserId]
            : []))
        .map((s) => s.trim())
        .filter((s) => /^[UW][A-Z0-9]{4,20}$/i.test(s)),
    ),
  )

  if (existingByTeam) {
    return prisma.slackInstall.update({
      where: { id: existingByTeam.id },
      data: {
        mode: input.mode,
        teamName: input.teamName,
        botUserId: input.botUserId,
        botTokenEnc,
        ...(signingSecretEnc !== null || input.mode === 'oauth' ? { signingSecretEnc } : {}),
        ...(input.installerSlackUserId !== undefined ? { installerSlackUserId: input.installerSlackUserId } : {}),
        ...(input.defaultAgentId !== undefined ? { defaultAgentId: input.defaultAgentId } : {}),
        ...(input.approvalsInSlack !== undefined ? { approvalsInSlack: input.approvalsInSlack } : {}),
        allowedSlackUserIds: cleanAllowlist,
        status: 'connected',
      },
      include: { routes: { orderBy: { createdAt: 'asc' } } },
    })
  }

  await prisma.slackInstall.deleteMany({ where: { customerId: input.customerId } })

  const id = input.installId?.trim() || generateSlackInstallId()
  return prisma.slackInstall.create({
    data: {
      id,
      customerId: input.customerId,
      mode: input.mode,
      teamId: input.teamId,
      teamName: input.teamName,
      botUserId: input.botUserId,
      installerSlackUserId: input.installerSlackUserId ?? null,
      botTokenEnc,
      signingSecretEnc,
      approvalsInSlack: input.approvalsInSlack ?? true,
      allowedSlackUserIds: cleanAllowlist,
      defaultAgentId: input.defaultAgentId ?? null,
      status: 'connected',
    },
    include: { routes: { orderBy: { createdAt: 'asc' } } },
  })
}

export async function updateSlackInstallSettings(
  customerId: string,
  patch: {
    approvalsInSlack?: boolean
    allowedSlackUserIds?: string[]
    defaultAgentId?: string | null
  },
): Promise<SlackInstallWithRoutes | null> {
  const prisma = getPrisma()
  const existing = await getInstallForCustomer(customerId)
  if (!existing) return null

  const cleanAllowlist =
    patch.allowedSlackUserIds !== undefined
      ? Array.from(
          new Set(
            patch.allowedSlackUserIds
              .map((s) => s.trim())
              .filter((s) => /^[UW][A-Z0-9]{4,20}$/i.test(s)),
          ),
        )
      : undefined

  return prisma.slackInstall.update({
    where: { id: existing.id },
    data: {
      ...(patch.approvalsInSlack !== undefined ? { approvalsInSlack: Boolean(patch.approvalsInSlack) } : {}),
      ...(cleanAllowlist !== undefined ? { allowedSlackUserIds: cleanAllowlist } : {}),
      ...(patch.defaultAgentId !== undefined ? { defaultAgentId: patch.defaultAgentId?.trim() || null } : {}),
    },
    include: { routes: { orderBy: { createdAt: 'asc' } } },
  })
}

export async function markInstallStatus(installId: string, status: 'connected' | 'revoked' | 'error'): Promise<void> {
  const prisma = getPrisma()
  await prisma.slackInstall.updateMany({
    where: { id: installId },
    data: { status },
  })
}

export async function deleteInstallForCustomer(customerId: string): Promise<boolean> {
  const prisma = getPrisma()
  const res = await prisma.slackInstall.deleteMany({ where: { customerId } })
  return res.count > 0
}

export type SlackRouteInput = {
  channelId: string
  channelName?: string
  agentId: string
  projectSlug?: string | null
  requireMention?: boolean
  postResponsibilityUpdates?: boolean
}

export async function replaceRoutesForCustomer(
  customerId: string,
  routes: SlackRouteInput[],
): Promise<SlackInstallWithRoutes | null> {
  const prisma = getPrisma()
  const install = await getInstallForCustomer(customerId)
  if (!install) return null

  const deduped = new Map<string, SlackRouteInput>()
  for (const r of routes) {
    const channelId = r.channelId?.trim()
    const agentId = r.agentId?.trim()
    if (!channelId || !agentId) continue
    deduped.set(channelId, {
      channelId,
      channelName: (r.channelName ?? (channelId === 'DM' ? 'Direct Messages' : channelId)).trim(),
      agentId,
      projectSlug: r.projectSlug?.trim() || null,
      requireMention: channelId === 'DM' ? false : r.requireMention !== false,
      postResponsibilityUpdates: Boolean(r.postResponsibilityUpdates),
    })
  }

  await prisma.$transaction([
    prisma.slackRoute.deleteMany({ where: { installId: install.id } }),
    ...Array.from(deduped.values()).map((r) =>
      prisma.slackRoute.create({
        data: {
          installId: install.id,
          customerId: install.customerId,
          teamId: install.teamId,
          channelId: r.channelId,
          channelName: r.channelName ?? '',
          agentId: r.agentId,
          projectSlug: r.projectSlug ?? null,
          requireMention: r.requireMention ?? (r.channelId !== 'DM'),
          postResponsibilityUpdates: Boolean(r.postResponsibilityUpdates),
        },
      }),
    ),
  ])

  return getInstallById(install.id)
}

export async function findThreadBinding(
  installId: string,
  channelId: string,
  threadTs: string,
): Promise<SlackThread | null> {
  const prisma = getPrisma()
  return prisma.slackThread.findUnique({
    where: {
      installId_channelId_threadTs: { installId, channelId, threadTs },
    },
  })
}

export async function createThreadBinding(params: {
  installId: string
  customerId: string
  teamId: string
  channelId: string
  threadTs: string
  conversationId: string
  agentId: string
  projectSlug?: string | null
  unmappedNoticed?: boolean
}): Promise<SlackThread> {
  const prisma = getPrisma()
  return prisma.slackThread.upsert({
    where: {
      installId_channelId_threadTs: {
        installId: params.installId,
        channelId: params.channelId,
        threadTs: params.threadTs,
      },
    },
    update: {
      conversationId: params.conversationId,
      agentId: params.agentId,
      projectSlug: params.projectSlug ?? null,
      ...(params.unmappedNoticed !== undefined ? { unmappedNoticed: params.unmappedNoticed } : {}),
    },
    create: {
      installId: params.installId,
      customerId: params.customerId,
      teamId: params.teamId,
      channelId: params.channelId,
      threadTs: params.threadTs,
      conversationId: params.conversationId,
      agentId: params.agentId,
      projectSlug: params.projectSlug ?? null,
      unmappedNoticed: Boolean(params.unmappedNoticed),
    },
  })
}

/**
 * Atomic event_id / action dedupe (expires after 24h).
 * Returns true if this is the FIRST time we've seen eventId; false if duplicate retry.
 */
export async function claimSlackEventId(eventId: string): Promise<boolean> {
  const clean = eventId.trim()
  if (!clean) return false
  const prisma = getPrisma()
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
  void prisma.slackEventSeen.deleteMany({ where: { receivedAt: { lt: cutoff } } }).catch(() => {})

  try {
    await prisma.slackEventSeen.create({ data: { eventId: clean } })
    return true
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code
    if (code === 'P2002') return false
    throw err
  }
}

export async function findResponsibilityRoutes(customerId: string, agentId: string, projectSlug?: string | null) {
  const install = await getInstallForCustomer(customerId)
  if (!install || install.status !== 'connected') return null
  const matching = install.routes.filter((r) => {
    if (!r.postResponsibilityUpdates) return false
    if (r.channelId === 'DM') return false
    if (r.agentId !== agentId) return false
    if (projectSlug && r.projectSlug && r.projectSlug !== projectSlug) return false
    return true
  })
  return { install, routes: matching }
}
