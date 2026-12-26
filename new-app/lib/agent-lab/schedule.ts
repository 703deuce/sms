export type ScheduleRoutine = {
  id: string
  title?: string
  name?: string
  schedule?: string
  cron?: string
  next_run?: string
  status?: string
  paused?: boolean
}
export type ScheduleAutomation = { id: string; name?: string; trigger_type?: string; schedule?: string; enabled?: boolean }

async function getJson(url: string, signal?: AbortSignal): Promise<any> {
  const r = await fetch(url, { cache: 'no-store', signal })
  if (!r.ok) throw new Error('Schedule unavailable')
  return r.json()
}

/** One loader for the agent's routines and automations, shared by Settings and Tasks & Plan. */
export async function loadAgentSchedule(agentId: string, signal?: AbortSignal) {
  const [resp, auto] = await Promise.allSettled([
    getJson('/api/agent-lab/gb14/responsibilities?agent=' + encodeURIComponent(agentId), signal),
    getJson('/api/agent-lab/automations/automations', signal),
  ])
  const r = resp.status === 'fulfilled' ? resp.value : null
  const a = auto.status === 'fulfilled' ? auto.value : null
  return {
    responsibilities: (Array.isArray(r?.items) ? r.items : []) as ScheduleRoutine[],
    automations: (Array.isArray(a?.items) ? a.items : Array.isArray(a?.workflows) ? a.workflows : []) as ScheduleAutomation[],
    failed: resp.status === 'rejected' || auto.status === 'rejected',
  }
}
