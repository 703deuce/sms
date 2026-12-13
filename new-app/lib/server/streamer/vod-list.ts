import type { ClipProjectStatus } from '@prisma/client'
import { canRetryClipProject } from '@/lib/server/clips/can-retry-clip-project'
import { getPrisma } from '@/lib/server/db'
import {
  resolveStreamPipelinePhase,
  streamPipelineLabel,
  type StreamPipelinePhase,
} from '@/lib/server/streamer/pipeline-status'

const TERMINAL: ClipProjectStatus[] = ['READY', 'FAILED', 'CANCELED']

const loggedStreamerErrors = new Set<string>()

/** Never send raw worker errors, command lines, storage keys, or signed URLs to the browser. */
function friendlyStreamerError(raw: string | null, ctx: { projectId: string; vodId: string }): string | null {
  if (!raw) return null
  const normalized = raw.toLowerCase()
  let code = 'other'
  let message = 'Stream processing failed. Please retry the import.'
  if (normalized.includes('storage_object_missing') || normalized.includes('no such key') || normalized.includes('object not found')) {
    code = 'storage_missing'
    message = 'The source video is no longer available. Please import or upload it again.'
  } else if (normalized.includes('range_outside_media') || normalized.includes('outside media')) {
    code = 'range_outside_media'
    message = 'The requested portion of the stream was unavailable. Try importing the VOD again.'
  } else if (normalized.includes('list index out of range') || normalized.includes('indexerror')) {
    code = 'index_error'
    message = 'We had trouble reading the stream. Please retry the import.'
  } else if (normalized.includes('ffmpeg') || normalized.includes('command failed') || normalized.includes('subprocess')) {
    code = 'video_processing'
    message = 'The video could not be processed. Please retry or upload a different recording.'
  } else if (normalized.includes('timeout') || normalized.includes('timed out') || normalized.includes('stalled')) {
    code = 'timeout'
    message = 'Stream processing timed out. Please retry the import.'
  }
  // Log once per project+code per process (list is rebuilt on every page load). Never log the raw error text.
  const logKey = `${ctx.projectId}:${code}`
  if (!loggedStreamerErrors.has(logKey)) {
    if (loggedStreamerErrors.size > 2000) loggedStreamerErrors.clear()
    loggedStreamerErrors.add(logKey)
    const detail = { code, mapped: code !== 'other', projectId: ctx.projectId, vodId: ctx.vodId, rawLength: raw.length }
    if (code === 'other') {
      console.warn('[streamer:error]', detail)
    } else {
      console.info('[streamer:error]', detail)
    }
  }
  return message
}


export type StreamerVodRow = {
  vodId: string
  projectId: string
  title: string
  platform: string
  url: string | null
  status: ClipProjectStatus
  stage: string | null
  progress: number
  etaSec: number
  chunkDone?: number
  chunkTotal?: number
  waitingForWorker?: boolean
  queuedElapsedSec?: number
  createdAt: string
  triggeredBy: string
  pipelinePhase: StreamPipelinePhase
  pipelineLabel: string
  error: string | null
  canRetry: boolean
  channelId: string | null
}

function etaForProject(project: {
  status: ClipProjectStatus
  stage: string | null
  progress: number
  rangeEndMs: number
  rangeStartMs: number
  settings: unknown
  createdAt: Date
}) {
  const sourceMin = Math.max(1, Math.ceil((project.rangeEndMs - project.rangeStartMs) / 60_000))
  const settings = (project.settings ?? {}) as Record<string, unknown>
  const sp = (settings.streamerProgress ?? {}) as Record<string, number>
  const workerEta = typeof sp.etaSeconds === 'number' ? sp.etaSeconds : 0
  if (TERMINAL.includes(project.status)) return { etaSec: 0, waitingForWorker: false, queuedElapsedSec: 0 }
  const hasWorkerProgress =
    workerEta > 0 ||
    (typeof sp.chunkDone === 'number' && sp.chunkDone > 0) ||
    project.progress > 0 ||
    Boolean(project.stage && !['queued', 'Queued'].includes(project.stage))
  if (project.status === 'QUEUED' && !hasWorkerProgress) {
    return {
      etaSec: 0,
      waitingForWorker: true,
      queuedElapsedSec: Math.max(0, Math.floor((Date.now() - project.createdAt.getTime()) / 1000)),
    }
  }
  if (hasWorkerProgress) {
    return { etaSec: workerEta > 0 ? workerEta : 0, waitingForWorker: false, queuedElapsedSec: 0 }
  }
  return { etaSec: sourceMin * 45, waitingForWorker: false, queuedElapsedSec: 0 }
}

async function pendingAutopullProjectIds(projectIds: string[]): Promise<Set<string>> {
  if (!projectIds.length) return new Set()
  const prisma = getPrisma()
  const jobs = await prisma.clipJob.findMany({
    where: {
      projectId: { in: projectIds },
      type: { in: ['STREAM_AUTOPULL', 'STREAM_IMPORT'] },
      status: { in: ['QUEUED', 'RUNNING'] },
    },
    select: { projectId: true },
    distinct: ['projectId'],
  })
  return new Set(jobs.map((j) => j.projectId))
}

function mapStreamerVodRow(
  v: {
    id: string
    projectId: string
    title: string | null
    platform: string
    url: string | null
    triggeredBy: string
    channelId: string | null
    error: string | null
    createdAt: Date
    project: {
      id: string
      status: ClipProjectStatus
      stage: string | null
      progress: number
      settings: unknown
      rangeEndMs: number
      rangeStartMs: number
      createdAt: Date
      error: string | null
    }
  },
  pendingAutopull: boolean,
  clipCount: number,
  liveRolling = false,
): StreamerVodRow {
  const settings = (v.project.settings ?? {}) as Record<string, unknown>
  const sp = (settings.streamerProgress ?? {}) as Record<string, number>
  const eta = etaForProject(v.project)
  const phase = resolveStreamPipelinePhase({
    status: v.project.status,
    stage: v.project.stage,
    triggeredBy: v.triggeredBy,
    waitingForWorker: eta.waitingForWorker,
    pendingAutopull,
    liveRolling,
  })
  const err = v.project.error || v.error
  return {
    vodId: v.id,
    projectId: v.projectId,
    title: v.title?.trim() || 'Stream import',
    platform: v.platform,
    url: v.url,
    status: v.project.status,
    stage: v.project.stage,
    progress: v.project.progress,
    etaSec: eta.etaSec,
    waitingForWorker: eta.waitingForWorker,
    queuedElapsedSec: eta.queuedElapsedSec,
    chunkDone: typeof sp.chunkDone === 'number' ? sp.chunkDone : undefined,
    chunkTotal: typeof sp.chunkTotal === 'number' ? sp.chunkTotal : undefined,
    createdAt: v.createdAt.toISOString(),
    triggeredBy: v.triggeredBy,
    pipelinePhase: phase,
    pipelineLabel: streamPipelineLabel(phase, { platform: v.platform }),
    error: friendlyStreamerError(err, { projectId: v.projectId, vodId: v.id }),
    canRetry: canRetryClipProject({
      status: v.project.status,
      error: err,
      clipCount,
    }),
    channelId: v.channelId,
  }
}

export async function listStreamerVodsForWorkspace(workspaceId: string): Promise<StreamerVodRow[]> {
  const prisma = getPrisma()
  const queryStarted = Date.now()
  const rows = await prisma.streamVod.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      projectId: true,
      title: true,
      platform: true,
      url: true,
      triggeredBy: true,
      channelId: true,
      error: true,
      createdAt: true,
      state: true,
      project: {
        select: {
          id: true,
          status: true,
          stage: true,
          progress: true,
          settings: true,
          rangeEndMs: true,
          rangeStartMs: true,
          createdAt: true,
          error: true,
        },
      },
    },
  })
  console.info('[page:timing]', { path: '/app/streamer', query: 'vod_rows', elapsedMs: Date.now() - queryStarted, rows: rows.length })
  const projectIds = rows.map((r) => r.projectId)
  const relatedStarted = Date.now()
  const autopullPendingP = pendingAutopullProjectIds(projectIds)
  const clipCounts = await prisma.clip.groupBy({
    by: ['projectId'],
    where: { projectId: { in: projectIds }, deletedAt: null },
    _count: { _all: true },
  })
  const autopullPending = await autopullPendingP
  console.info('[page:timing]', { path: '/app/streamer', query: 'vod_counts_and_pending', elapsedMs: Date.now() - relatedStarted, rows: clipCounts.length, pending: autopullPending.size })
  const countByProject = new Map(clipCounts.map((c) => [c.projectId, c._count._all]))
  return rows.map((v) => {
    const st = (v.state ?? {}) as Record<string, unknown>
    const rolling = st.rolling as Record<string, unknown> | undefined
    const liveRolling = st.liveRolling === true || rolling?.live === true
    return mapStreamerVodRow(
      v,
      autopullPending.has(v.projectId),
      countByProject.get(v.projectId) ?? 0,
      liveRolling,
    )
  })
}

/** Auto-import / connected-channel pipeline rows (newest first). */
export async function listStreamerIncomingForWorkspace(workspaceId: string): Promise<StreamerVodRow[]> {
  const all = await listStreamerVodsForWorkspace(workspaceId)
  return all.filter((r) => r.triggeredBy === 'auto' || r.channelId != null)
}
