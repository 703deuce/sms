/**
 * GB-18 team of named agents, business brain, goals and hand-offs (client side).
 * Runner contract: agentlab-takeover-kit/docs/GB14_API.md ("GB-18"), served through /api/agent-lab/gb14/*.
 */
export type TeamAgent = {
  id: string
  name: string
  role?: string | null
  instructions?: string | null
  avatar?: string | null
  color?: string | null
  model?: string | null
  phone_number?: string | null
  conversation_id?: string | null
  is_default: boolean
  status: string
  running?: boolean
  goals_active?: number
  handoffs_open?: number
  last_activity_at?: number | null
  own_skills?: number
  /** Newest readable message in its chat, for the agent list. */
  last_message?: { text: string; at: number; from: 'agent' | 'you' | 'teammate' } | null
}

export type AgentsDoc = { items: TeamAgent[]; default_id: string; split?: { shared: string[]; per_agent: string[] } }

export type BrainEntry = {
  id: string
  title?: string | null
  text: string
  category?: string | null
  source_agent?: string | null
  via?: string | null
  /** Business-brain section this entry belongs to (service, policy, faq, team, note, or a one-value field). */
  section?: string | null
  /** A service/product price, when the entry has one. */
  price?: string | null
  created_at: number
  updated_at: number
}

/** One field or list section of the business brain, from the runner's schema. */
export type BrainField = { key: string; label: string; hint?: string; basic?: boolean }

export type BrainDoc = {
  items: BrainEntry[]
  schema?: { scalars: BrainField[]; lists: BrainField[] }
  /** Basics the customer has not filled in (or skipped) yet. */
  missing?: string[]
}

export type Goal = {
  id: string
  agent_id: string
  agent_name: string
  agent_avatar?: string | null
  title: string
  metric?: string | null
  unit?: string | null
  target: number | null
  current: number | null
  baseline?: number | null
  deadline?: string | null
  status: 'active' | 'achieved' | 'missed' | 'paused' | 'archived'
  responsibility_ids: string[]
  progress: number | null
  notes?: string | null
  created_at: number
  updated_at: number
  updates: { at: number; value: number | null; note: string; by: string }[]
}

export type Handoff = {
  id: string
  from_agent: string
  to_agent: string
  from_name: string
  to_name: string
  from_avatar?: string | null
  to_avatar?: string | null
  from_cid?: string | null
  to_cid?: string | null
  task: string
  status: 'queued' | 'delivering' | 'sent' | 'reported' | 'returning' | 'done' | 'failed' | 'cancelled'
  result?: string | null
  created_at: number
  sent_at?: number | null
  finished_at?: number | null
  delivered_at?: number | null
}

export const AVATARS = ['🧭', '📣', '🔎', '💼', '🛠️', '📊', '✍️', '📞', '🧾', '🎨', '🤝', '🗓️']

export const HANDOFF_OPEN = new Set(['queued', 'delivering', 'sent', 'reported', 'returning'])

export function handoffLabel(h: Handoff): string {
  if (h.status === 'queued' || h.status === 'delivering') return 'Handing over'
  if (h.status === 'sent') return 'Working on it'
  if (h.status === 'reported' || h.status === 'returning') return 'Sending result back'
  if (h.status === 'done') return 'Done'
  if (h.status === 'failed') return 'Not finished'
  return h.status
}

/** Header the runner puts on hand-off messages: "[Hand-off from X · dlg_id]" / "[Hand-off result from Y · dlg_id · done]". */
const HANDOFF_HEAD = /^\[Hand-off (result )?from (.+?) · (dlg_[A-Za-z0-9]+)(?: · ([a-z ]+))?\]\s*\n?/

export type HandoffMessage = { kind: 'request' | 'result'; from: string; id: string; state: string | null; body: string }

export function parseHandoff(text: string): HandoffMessage | null {
  const m = HANDOFF_HEAD.exec(text)
  if (!m) return null
  // The runner ends a result with a bracketed note about the asker's other open hand-offs; it is for the agent, not the customer.
  const body = text.slice(m[0].length).replace(/\n*\[(?:Still waiting on from this chat|No other hand-offs from this chat)[^\]]*\]\s*$/, '').trim()
  return { kind: m[1] ? 'result' : 'request', from: m[2], id: m[3], state: m[4] ?? null, body }
}

/**
 * A message another agent sent into this chat (the harness relays it into the session with a fixed first line:
 * "Session session-<chat id> sent a message:" between two chats, "Agent <name> sent a message:" from a subagent).
 * These are agent-to-agent traffic, never the customer typing: the chat renders them as a hand-off card, not a bubble.
 */
const RELAY_SESSION_HEAD = /^Session (session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) sent a message:\s*/
const RELAY_AGENT_HEAD = /^Agent (.+?) sent a message:\s*/

export type RelayMessage = { fromSession: string | null; fromName: string | null; body: string }

export function parseRelayMessage(text: string): RelayMessage | null {
  const m = RELAY_SESSION_HEAD.exec(text)
  if (m) return { fromSession: m[1], fromName: null, body: text.slice(m[0].length).trim() }
  const a = RELAY_AGENT_HEAD.exec(text)
  if (a) return { fromSession: null, fromName: a[1], body: text.slice(a[0].length).trim() }
  return null
}

export function agentHref(id: string): string {
  return `/app/agent-lab?agent=${encodeURIComponent(id)}`
}

export function goalPct(g: Goal): number | null {
  return g.progress == null ? null : Math.round(g.progress * 100)
}

export function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—'
  return Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
