/**
 * BT-33: a conversation belongs to exactly one agent. The chat page may only show, or post into, a conversation that
 * belongs to the agent that is selected; anything else starts a new, empty conversation for the selected agent.
 *
 * Who owns a conversation (first match wins):
 *  1. this page created it for that agent a moment ago (the server's map has not caught up yet),
 *  2. the server's conversation map (conversation id -> agent id),
 *  3. an agent whose own main chat it is (agent.conversation_id),
 *  4. the main agent (older chats from before named agents have no entry).
 */
import type { TeamAgent } from '@/lib/agent-lab/team'

export type OwnerContext = {
  /** Conversations this page created for an agent in this session. */
  local?: ReadonlyMap<string, string>
  convMap: Record<string, string>
  agents: readonly Pick<TeamAgent, 'id' | 'conversation_id'>[]
  defaultAgentId: string
}

/** The agent id a conversation belongs to. */
export function conversationOwner(id: string, ctx: OwnerContext): string {
  return ctx.local?.get(id) ?? ctx.convMap[id] ?? ctx.agents.find((a) => a.conversation_id === id)?.id ?? ctx.defaultAgentId
}

/** True when `id` belongs to `agentId`. */
export function conversationBelongsTo(id: string, agentId: string, ctx: OwnerContext): boolean {
  return conversationOwner(id, ctx) === agentId
}

/** True when something other than the "no entry = main agent" default says who owns the conversation. */
export function ownerIsKnown(id: string, ctx: OwnerContext): boolean {
  return Boolean(ctx.local?.has(id) || ctx.convMap[id] || ctx.agents.some((a) => a.conversation_id === id))
}

export type AddressInput = OwnerContext & {
  /** ?agent= */
  agentParam: string | null
  /** ?c=, already checked to look like a conversation id. */
  cParam: string | null
  /** The agent list has arrived. */
  agentsLoaded: boolean
  /** The conversation map has arrived (or could not be loaded). */
  convMapLoaded: boolean
  /** The agent in ?agent= is still not in the list after the list was refreshed: it does not exist. */
  agentMissingForGood: boolean
}

export type AddressDecision =
  /** Not enough is known yet: show an empty chat and do not send. */
  | { kind: 'wait' }
  /** ?c= names a conversation of another agent than ?agent=: ignore the ?c=. */
  | { kind: 'drop-c' }
  /** Open this conversation under this agent. */
  | { kind: 'conversation'; id: string; agentId: string }
  /** Open this agent's own chat (conversationId null = a new, empty chat). fallback = ?agent= named no agent, so the main agent opened. */
  | { kind: 'agent'; agentId: string; conversationId: string | null; fallback: boolean }

/** What the address (?agent=, ?c=) should open. Never a conversation that belongs to a different agent than the one in ?agent=. */
export function resolveChatAddress(input: AddressInput): AddressDecision {
  const { agentParam, cParam, agents, defaultAgentId } = input
  const listed = Boolean(agentParam && agents.some((a) => a.id === agentParam))
  // A just-created agent is named in the address before the agent list has it: wait for the list, never fall back to the main agent's chat.
  if (agentParam && !listed && !(input.agentsLoaded && input.agentMissingForGood)) return { kind: 'wait' }
  const agentId = listed ? agentParam : null
  if (cParam) {
    if (!agentId) return { kind: 'conversation', id: cParam, agentId: conversationOwner(cParam, input) }
    if (!input.convMapLoaded && !ownerIsKnown(cParam, input)) return { kind: 'wait' }
    if (!conversationBelongsTo(cParam, agentId, input)) return { kind: 'drop-c' }
    return { kind: 'conversation', id: cParam, agentId }
  }
  if (!input.agentsLoaded) return { kind: 'wait' }
  const want = agentId ?? defaultAgentId
  const a = agents.find((x) => x.id === want)
  return { kind: 'agent', agentId: want, conversationId: a?.conversation_id ?? null, fallback: Boolean(agentParam) && !agentId }
}
