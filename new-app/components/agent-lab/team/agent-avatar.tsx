'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  AGENT_AVATAR_CHANGED_EVENT,
  getAgentAvatarSrc,
  getColorway,
  resolveAvatarColor,
  tovoCubeSrc,
  type TovoCubeColorwayId,
} from '@/lib/agent-avatars'

type Override = { color?: string | null; avatar?: string | null }

/** Latest saved colorway per agent id (so a save in Agent Settings repaints every avatar immediately). */
const overrides = new Map<string, Override>()

/**
 * Tovo Cube bot avatar (Dec 18 2026). Renders the agent's saved colorway, or a deterministic one from its id.
 * `working` adds a gentle float + soft color-matched ring glow (disabled by prefers-reduced-motion in globals).
 */
export function AgentAvatar({
  avatar,
  name,
  size = 'md',
  running,
  working,
  className,
  color,
  agentId,
  isDefault,
  colorway,
}: {
  avatar?: string | null
  name: string
  size?: 'sm' | 'md' | 'lg'
  running?: boolean
  working?: boolean
  className?: string
  color?: string | null
  agentId?: string | null
  isDefault?: boolean
  /** Force a colorway (picker previews). */
  colorway?: TovoCubeColorwayId
}) {
  const [, bump] = useState(0)
  useEffect(() => {
    const on = () => bump((n) => n + 1)
    window.addEventListener(AGENT_AVATAR_CHANGED_EVENT, on)
    return () => window.removeEventListener(AGENT_AVATAR_CHANGED_EVENT, on)
  }, [])

  const ov = agentId ? overrides.get(agentId) : undefined
  const agent = {
    id: agentId ?? null,
    name,
    color: ov && 'color' in ov ? ov.color : color,
    avatar: ov && 'avatar' in ov ? ov.avatar : avatar,
    is_default: isDefault,
  }
  const cw = colorway ?? resolveAvatarColor(agent)
  const src = colorway ? tovoCubeSrc(colorway) : getAgentAvatarSrc(agent)
  const dims = size === 'sm' ? 'size-7' : size === 'lg' ? 'size-12' : 'size-9'
  const busy = Boolean(working)
  return (
    <span
      className={cn('tovo-avatar relative inline-grid shrink-0 place-items-center', dims, busy && 'tovo-avatar-working', className)}
      style={{ ['--tovo-glow' as string]: getColorway(cw).glow }}
      data-colorway={cw}
      data-working={busy ? 'true' : undefined}
      title={name}
      aria-hidden
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        width={320}
        height={320}
        draggable={false}
        decoding="async"
        className="tovo-avatar-img h-full w-full select-none object-contain"
      />
      {running && !busy ? <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-success ring-2 ring-background" /> : null}
    </span>
  )
}

/** Record a saved colorway locally and repaint all avatars for that agent. */
export function setAgentAvatarOverride(agentId: string, o: Override) {
  overrides.set(agentId, { ...(overrides.get(agentId) ?? {}), ...o })
  window.dispatchEvent(new Event(AGENT_AVATAR_CHANGED_EVENT))
}
