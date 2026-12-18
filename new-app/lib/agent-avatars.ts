/**
 * Tovo Cube bot colorways for Transovo Agents (Dec 18 2026).
 * Static 320x320 transparent PNGs in /public/agents/tovo-cube — $0 runtime cost.
 *
 * Persistence (backward compatible): the colorway id is stored in the agent's existing
 * `color` field as "cube:<id>" and an optional custom image in the existing `avatar` field
 * (`avatarUrl`). Older agents whose `color`/`avatar` hold legacy values (emoji, "sky", ...)
 * are untouched and simply get a deterministic Tovo Cube colorway from their id.
 */

export type TovoCubeColorwayId =
  | 'cobalt' | 'coral' | 'emerald' | 'amber' | 'violet' | 'teal'
  | 'crimson' | 'indigo' | 'rose' | 'sage' | 'terracotta' | 'charcoal'

export type TovoCubeColorway = { id: TovoCubeColorwayId; label: string; hex: string; glow: string }

export const TOVO_CUBE_COLORWAYS: readonly TovoCubeColorway[] = [
  { id: 'cobalt', label: 'Harbor Cobalt', hex: '#1D4ED8', glow: 'rgba(29,78,216,0.38)' },
  { id: 'coral', label: 'Warm Coral', hex: '#F06449', glow: 'rgba(240,100,73,0.40)' },
  { id: 'emerald', label: 'Forest Emerald', hex: '#10B981', glow: 'rgba(16,185,129,0.40)' },
  { id: 'amber', label: 'Amber Gold', hex: '#F59E0B', glow: 'rgba(245,158,11,0.42)' },
  { id: 'violet', label: 'Deep Violet', hex: '#7C3AED', glow: 'rgba(124,58,237,0.38)' },
  { id: 'teal', label: 'Ocean Teal', hex: '#0D9488', glow: 'rgba(13,148,136,0.40)' },
  { id: 'crimson', label: 'Studio Crimson', hex: '#DC2626', glow: 'rgba(220,38,38,0.38)' },
  { id: 'indigo', label: 'Midnight Indigo', hex: '#4338CA', glow: 'rgba(67,56,202,0.38)' },
  { id: 'rose', label: 'Berry Rose', hex: '#E11D48', glow: 'rgba(225,29,72,0.38)' },
  { id: 'sage', label: 'Botanical Sage', hex: '#65A30D', glow: 'rgba(101,163,13,0.40)' },
  { id: 'terracotta', label: 'Warm Terracotta', hex: '#C2410C', glow: 'rgba(194,65,12,0.38)' },
  { id: 'charcoal', label: 'Graphite Slate', hex: '#334155', glow: 'rgba(100,116,139,0.42)' },
] as const

const IDS = new Set<string>(TOVO_CUBE_COLORWAYS.map((c) => c.id))
const PREFIX = 'cube:'

export function isTovoCubeColorway(v: unknown): v is TovoCubeColorwayId {
  return typeof v === 'string' && IDS.has(v)
}

export function getColorway(id: TovoCubeColorwayId): TovoCubeColorway {
  return TOVO_CUBE_COLORWAYS.find((c) => c.id === id) ?? TOVO_CUBE_COLORWAYS[0]
}

/** Value written to the agent record's `color` field. */
export function encodeAvatarColor(id: TovoCubeColorwayId): string {
  return PREFIX + id
}

/** Reads a stored colorway from `color` ("cube:coral" or a bare "coral"); null when unset/legacy. */
export function decodeAvatarColor(color?: string | null): TovoCubeColorwayId | null {
  if (!color) return null
  const v = color.startsWith(PREFIX) ? color.slice(PREFIX.length) : color
  return isTovoCubeColorway(v) ? v : null
}

export type AvatarAgent = {
  id?: string | null
  name?: string | null
  color?: string | null
  avatar?: string | null
  avatarColor?: string | null
  avatarUrl?: string | null
  is_default?: boolean
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Saved colorway if any; otherwise the flagship default agent is Harbor Cobalt and others hash their id. */
export function resolveAvatarColor(agent: AvatarAgent | null | undefined): TovoCubeColorwayId {
  if (!agent) return 'cobalt'
  const saved = decodeAvatarColor(agent.avatarColor) ?? decodeAvatarColor(agent.color)
  if (saved) return saved
  if (agent.is_default) return 'cobalt'
  const key = (agent.id || agent.name || '').trim()
  if (!key) return 'cobalt'
  return TOVO_CUBE_COLORWAYS[hash(key) % TOVO_CUBE_COLORWAYS.length].id
}

/** First colorway not yet used by an existing agent (wraps around once all 12 are taken). */
export function nextUnusedColorway(agents: readonly AvatarAgent[]): TovoCubeColorwayId {
  const used = new Set(agents.map((a) => resolveAvatarColor(a)))
  const free = TOVO_CUBE_COLORWAYS.find((c) => !used.has(c.id))
  return free ? free.id : TOVO_CUBE_COLORWAYS[agents.length % TOVO_CUBE_COLORWAYS.length].id
}

function customUrl(agent: AvatarAgent | null | undefined): string | null {
  const u = (agent?.avatarUrl || agent?.avatar || '').trim()
  if (!u) return null
  if (u.startsWith('/') && !u.startsWith('//')) return u
  if (u.startsWith('https://')) return u
  return null
}

export function tovoCubeSrc(id: TovoCubeColorwayId): string {
  return `/agents/tovo-cube/${id}.png`
}

/** Custom avatar image when the agent has one, else its Tovo Cube colorway. */
export function getAgentAvatarSrc(agent: AvatarAgent | null | undefined): string {
  return customUrl(agent) ?? tovoCubeSrc(resolveAvatarColor(agent))
}

/** Fired on window after a colorway is saved so every avatar on the page updates at once. */
export const AGENT_AVATAR_CHANGED_EVENT = 'transovo:agent-avatar-changed'
