export type TurnStatusWorker = {
  leg_id: string
  label: string
  effort?: string
  status: string
}

export type TurnStatusEvent = {
  event: string
  chat_id: string | null
  project_slug: string | null
  summary_line: string | null
  active_workers: number
  started_at: string | number | null
  workers: TurnStatusWorker[]
}

export type TurnAbortedEvent = {
  event: string
  chat_id: string | null
  aborted_legs: number
  killed_jobs: number
  reason: string | null
  elapsed_ms: number | null
}

export type VoiceWorkerCompleteEvent = {
  event: string
  chat_id: string | null
  project_slug: string | null
  full_message_id: string | null
  spoken_summary: string | null
}

export const VOICE_WORKER_COMPLETE_EVENT = 'agentlab:voice-worker-complete'
export const PROJECTS_CHANGED_EVENT = 'agentlab:projects-changed'

export function parseTimestampMs(value: string | number | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Handle Unix seconds vs milliseconds
    return value > 1e12 ? value : value * 1000
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value)
    if (Number.isFinite(asNum) && asNum > 0) return asNum > 1e12 ? asNum : asNum * 1000
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

export function parseTurnStatus(raw: string): TurnStatusEvent | null {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>
    if (!p || typeof p !== 'object') return null
    const workersRaw = Array.isArray(p.workers) ? p.workers : []
    const workers: TurnStatusWorker[] = workersRaw
      .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
      .map((w) => ({
        leg_id: typeof w.leg_id === 'string' ? w.leg_id : '',
        label: typeof w.label === 'string' ? w.label : '',
        effort: typeof w.effort === 'string' ? w.effort : undefined,
        status: typeof w.status === 'string' ? w.status : 'running',
      }))
    const activeWorkers =
      typeof p.active_workers === 'number' && Number.isFinite(p.active_workers)
        ? Math.max(0, Math.floor(p.active_workers))
        : workers.filter((w) => w.status === 'running' || w.status === 'queued').length
    return {
      event: typeof p.event === 'string' ? p.event : 'turn_status',
      chat_id: typeof p.chat_id === 'string' ? p.chat_id : null,
      project_slug: typeof p.project_slug === 'string' && p.project_slug.trim() ? p.project_slug.trim() : null,
      summary_line: typeof p.summary_line === 'string' && p.summary_line.trim() ? p.summary_line.trim() : null,
      active_workers: activeWorkers,
      started_at:
        typeof p.started_at === 'string' || typeof p.started_at === 'number' ? p.started_at : null,
      workers,
    }
  } catch {
    return null
  }
}

export function parseTurnAborted(raw: string, fallbackEvent = 'turn_aborted'): TurnAbortedEvent | null {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>
    if (!p || typeof p !== 'object') return null
    return {
      event: typeof p.event === 'string' ? p.event : fallbackEvent,
      chat_id: typeof p.chat_id === 'string' ? p.chat_id : null,
      aborted_legs: typeof p.aborted_legs === 'number' ? p.aborted_legs : 0,
      killed_jobs: typeof p.killed_jobs === 'number' ? p.killed_jobs : 0,
      reason: typeof p.reason === 'string' ? p.reason : null,
      elapsed_ms: typeof p.elapsed_ms === 'number' ? p.elapsed_ms : null,
    }
  } catch {
    return null
  }
}

export function parseVoiceWorkerComplete(raw: string): VoiceWorkerCompleteEvent | null {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>
    if (!p || typeof p !== 'object') return null
    return {
      event: typeof p.event === 'string' ? p.event : 'voice_worker_complete',
      chat_id: typeof p.chat_id === 'string' ? p.chat_id : null,
      project_slug: typeof p.project_slug === 'string' && p.project_slug.trim() ? p.project_slug.trim() : null,
      full_message_id:
        typeof p.full_message_id === 'string' && p.full_message_id.trim() ? p.full_message_id.trim() : null,
      spoken_summary:
        typeof p.spoken_summary === 'string' && p.spoken_summary.trim() ? p.spoken_summary.trim() : null,
    }
  } catch {
    return null
  }
}

export function deriveWorkerStatusLine(
  turnStatus: TurnStatusEvent | null,
  primaryBgWorker: { started_at_ms?: number | null; created_at_ms?: number | null } | null,
): { line: string | null; startedAt: number | null; active: boolean } {
  if (turnStatus && turnStatus.active_workers > 0) {
    return {
      line: turnStatus.summary_line || 'Working on your request',
      startedAt: parseTimestampMs(turnStatus.started_at),
      active: true,
    }
  }
  if (primaryBgWorker) {
    return {
      line: 'Working on your request',
      startedAt: primaryBgWorker.started_at_ms ?? primaryBgWorker.created_at_ms ?? null,
      active: true,
    }
  }
  return { line: null, startedAt: null, active: false }
}
