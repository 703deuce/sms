import { runnerJson } from '@/lib/server/agent-lab'

export type AgentSoulPayload = {
  agent_id: string
  name: string
  role: string
  soul: string
  memory: string
  soul_updated_at: string | null
  memory_updated_at: string | null
  isolated_dir: string
}

export type TeammateSummary = {
  id: string
  name: string
  role: string
  is_default?: boolean
}

const injectedVersion = new Map<string, string>()
const AGENT_META_TTL_MS = 15_000
let allAgentsCache: { at: number; value: { items: TeammateSummary[]; default_id: string } } | null = null
const soulCache = new Map<string, { at: number; value: AgentSoulPayload | null }>()

function fastHash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export async function fetchAgentSoulMemory(agentId: string): Promise<AgentSoulPayload | null> {
  if (!agentId || !/^[A-Za-z0-9_.-]{1,120}$/.test(agentId)) return null
  const hit = soulCache.get(agentId)
  if (hit && Date.now() - hit.at < AGENT_META_TTL_MS) return hit.value
  try {
    const val = await runnerJson<AgentSoulPayload>(`/gb14/agents/${encodeURIComponent(agentId)}/soul`, { timeoutMs: 5_000 })
    soulCache.set(agentId, { at: Date.now(), value: val })
    if (soulCache.size > 100) {
      const first = soulCache.keys().next().value
      if (first) soulCache.delete(first)
    }
    return val
  } catch {
    return null
  }
}

export async function fetchAllAgents(): Promise<{ items: TeammateSummary[]; default_id: string }> {
  if (allAgentsCache && Date.now() - allAgentsCache.at < AGENT_META_TTL_MS) return allAgentsCache.value
  try {
    const d = await runnerJson<{ items?: Array<{ id: string; name?: string; role?: string; is_default?: boolean }>; default_id?: string }>('/gb14/agents', {
      timeoutMs: 5_000,
    })
    const value = {
      items: (d.items ?? []).filter((a) => a.id !== 'admin').map((a) => ({
        id: a.id,
        name: a.name || a.id,
        role: a.role || '',
        is_default: Boolean(a.is_default),
      })),
      default_id: d.default_id && d.default_id !== 'admin' ? d.default_id : ((d.items ?? []).find((a) => a.id !== 'admin')?.id ?? ''),
    }
    allAgentsCache = { at: Date.now(), value }
    return value
  } catch {
    return { items: [], default_id: '' }
  }
}

/**
 * Build the per-agent isolated SOUL.md + MEMORY.md + Teammate Roster context block for a conversation turn.
 * Injects on the first turn of a session or whenever SOUL.md / MEMORY.md / roster changes (never bloats unchanged turns).
 */
export async function buildIsolatedAgentPrefix(conversationId: string, requestedAgentId?: string | null): Promise<string> {
  const reqId = (requestedAgentId || '').trim()
  let items: TeammateSummary[]
  let default_id: string
  let soulDoc: AgentSoulPayload | null
  if (reqId) {
    const [all, soul] = await Promise.all([fetchAllAgents(), fetchAgentSoulMemory(reqId)])
    items = all.items
    default_id = all.default_id
    soulDoc = soul
  } else {
    const all = await fetchAllAgents()
    items = all.items
    default_id = all.default_id
    const fallbackId = default_id.trim()
    if (!fallbackId) return ''
    soulDoc = await fetchAgentSoulMemory(fallbackId)
  }
  const agentId = (reqId || default_id || '').trim()
  if (!agentId) return ''
  if (!soulDoc) return ''

  const teammates = items.filter((a) => a.id !== agentId)
  const rosterLines = teammates.length
    ? teammates.map((t) => `- ${t.name} (id: ${t.id})${t.role ? ` — ${t.role}` : ''}`).join('\n')
    : '- (No other teammates yet; the user can create additional agents anytime via + New Agent.)'

  const block = [
    `[AGENT IDENTITY & ISOLATED CONTEXT — ${soulDoc.name} (${soulDoc.agent_id})]`,
    'Core system AGENTS.md mechanics apply underneath. Layer the following isolated SOUL.md and MEMORY.md strictly for THIS agent only — never bleed memories from other agents.',
    '',
    '### SOUL.md',
    soulDoc.soul.trim(),
    '',
    '### MEMORY.md (Isolated to this agent)',
    soulDoc.memory.trim(),
    '',
    '### Teammates (Agent-to-Agent Handoffs)',
    rosterLines,
    'When delegating or coordinating with a teammate above, use the send_to_agent tool / POST /api/agent-lab/agents/message (max 3 hops).',
    '[END AGENT IDENTITY & ISOLATED CONTEXT]',
    '',
  ].join('\n')

  const key = `${conversationId}::${agentId}`
  const ver = fastHash(block)
  if (injectedVersion.get(key) === ver) return ''
  injectedVersion.set(key, ver)
  if (injectedVersion.size > 400) {
    const first = injectedVersion.keys().next().value
    if (first) injectedVersion.delete(first)
  }
  return block + '\n'
}
