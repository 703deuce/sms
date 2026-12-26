'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, Sparkles, X } from 'lucide-react'
import { AgentAvatar, setAgentAvatarOverride } from '@/components/agent-lab/team/agent-avatar'
import {
  TOVO_CUBE_COLORWAYS,
  encodeAvatarColor,
  getColorway,
  nextUnusedColorway,
  tovoCubeSrc,
  type TovoCubeColorwayId,
} from '@/lib/agent-avatars'
import type { TeamAgent } from '@/lib/agent-lab/team'
import { gbPost } from '@/components/agent-lab/ops/gb14'
import { AGENT_THREADS_CHANGED_EVENT } from '@/components/shell/sidebar-recent-threads'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/** Mobile Agents sheet asks the (always-mounted) switcher to open the same + New Agent modal. */
export const NEW_AGENT_OPEN_EVENT = 'agentlab:new-agent-open'
/** Desktop hero header badge asks the switcher to open its dropdown. */
export const AGENT_SWITCHER_OPEN_EVENT = 'agentlab:agent-switcher-open'

export function AgentSwitcher({
  agents,
  currentAgent,
  onSelectAgent,
  onAgentCreated,
  compact = false,
  iconOnly = false,
  working = false,
  statusLine,
}: {
  agents: TeamAgent[]
  currentAgent: TeamAgent | null
  onSelectAgent: (agent: TeamAgent) => void
  onAgentCreated: (agent: TeamAgent) => void
  compact?: boolean
  /** Show only the small avatar + chevron (the chat header's hero badge carries the name). */
  iconOnly?: boolean
  /** Agent is streaming / running work: avatar floats gently with a color-matched glow. */
  working?: boolean
  /** Plain-English one-line live status shown under the agent name while working. */
  statusLine?: string | null
}) {
  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [soul, setSoul] = useState('')
  const [memory, setMemory] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [colorway, setColorway] = useState<TovoCubeColorwayId | null>(null)
  const pickedColor: TovoCubeColorwayId = colorway ?? nextUnusedColorway(agents)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      // The desktop hero header badge opens this dropdown on click; don't treat its mousedown as an outside click.
      if ((e.target as HTMLElement | null)?.closest?.('[data-testid="desktop-agent-header"]')) return
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  useEffect(() => {
    const onOpen = () => {
      setOpen(false)
      setCreateOpen(true)
    }
    window.addEventListener(NEW_AGENT_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(NEW_AGENT_OPEN_EVENT, onOpen)
  }, [])

  useEffect(() => {
    const onOpenSwitcher = () => setOpen(true)
    window.addEventListener(AGENT_SWITCHER_OPEN_EVENT, onOpenSwitcher)
    return () => window.removeEventListener(AGENT_SWITCHER_OPEN_EVENT, onOpenSwitcher)
  }, [])

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    const cleanName = name.trim()
    if (!cleanName || saving) return
    setSaving(true)
    setErr(null)
    try {
      const payload: Record<string, string> = {
        name: cleanName,
        role: role.trim() || 'Specialist Agent',
        instructions: soul.trim(),
      }
      if (soul.trim()) payload.soul = soul.trim()
      if (memory.trim()) payload.memory = memory.trim()
      payload.color = encodeAvatarColor(pickedColor)
      const created = await gbPost<TeamAgent>('agents', payload)
      if (created?.id) {
        if (created.color !== payload.color) {
          try {
            await gbPost('agents/' + encodeURIComponent(created.id), { color: payload.color })
            created.color = payload.color
          } catch {
            /* avatar falls back to a deterministic colorway */
          }
        }
        setAgentAvatarOverride(created.id, { color: payload.color })
      }
      setCreateOpen(false)
      setName('')
      setRole('')
      setSoul('')
      setMemory('')
      setColorway(null)
      window.dispatchEvent(new CustomEvent(AGENT_THREADS_CHANGED_EVENT))
      onAgentCreated(created)
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not create agent.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div ref={ref} className="relative min-w-0">
        <Button variant="custom"
          type="button"
          data-testid="agent-switcher-trigger"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            'inline-flex max-w-full items-center gap-2 rounded-xl border border-border/80 bg-white px-2.5 py-1.5 text-left transition hover:border-primary/40 hover:bg-muted/40',
            compact ? 'h-10 px-2' : 'h-9',
          )}
        >
          <AgentAvatar
            avatar={currentAgent?.avatar}
            name={currentAgent?.name ?? 'your agent'}
            color={currentAgent?.color}
            agentId={currentAgent?.id}
            isDefault={currentAgent?.is_default ?? true}
            size="sm"
            working={working}
            running={currentAgent?.running}
          />
          <span className={cn('min-w-0 flex-1', iconOnly && 'hidden')}>
            <span className="block truncate text-sm font-semibold leading-tight text-foreground">
              {currentAgent?.name ?? 'your agent'}
            </span>
            {working ? (
              <span className="block max-w-[11rem] truncate text-[11px] leading-tight text-primary sm:max-w-[16rem]" data-testid="agent-working-status" aria-live="polite">
                {statusLine || 'Working on your request'}
              </span>
            ) : !compact && currentAgent?.role ? (
              <span className="hidden truncate text-[11px] leading-tight text-muted-foreground sm:block">
                {currentAgent.role}
              </span>
            ) : null}
          </span>
          <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </Button>

        {open ? (
          <div
            data-testid="agent-switcher-menu"
            className="absolute left-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-border bg-white shadow-xl"
          >
            <div className="border-b border-border/70 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Your Agents ({agents.length})
              </p>
              <p className="text-[11px] text-muted-foreground">
                Each agent has its own isolated SOUL.md, MEMORY.md, skills &amp; schedule.
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto p-1.5">
              {agents.map((a) => {
                const active = a.id === currentAgent?.id
                return (
                  <Button variant="custom"
                    key={a.id}
                    type="button"
                    data-testid={`agent-option-${a.id}`}
                    onClick={() => {
                      setOpen(false)
                      onSelectAgent(a)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-muted/70',
                      active && 'bg-[#eaf1ff]/70',
                    )}
                  >
                    <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} agentId={a.id} isDefault={a.is_default} size="sm" running={a.running} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <span className="truncate">{a.name}</span>
                        {a.is_default ? (
                          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Main
                          </span>
                        ) : null}
                      </span>
                      {a.role ? <span className="block truncate text-xs text-muted-foreground">{a.role}</span> : null}
                    </span>
                    {active ? <Check className="size-4 shrink-0 text-primary" /> : null}
                  </Button>
                )
              })}
            </div>
            <div className="border-t border-border/70 p-1.5">
              <Button variant="custom"
                type="button"
                data-testid="new-agent-button"
                onClick={() => {
                  setOpen(false)
                  setCreateOpen(true)
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                <Plus className="size-3.5" />
                <span>New Agent</span>
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {createOpen && typeof document !== 'undefined' ? createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={(e) => void handleCreate(e)}
            data-testid="create-agent-modal"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#1652f0]">
                  <Sparkles className="size-4" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-foreground">Create a New Agent</h2>
                  <p className="text-xs text-muted-foreground">
                    Genuinely isolated SOUL.md, MEMORY.md, skills, schedule &amp; threads.
                  </p>
                </div>
              </div>
              <Button variant="custom"
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close new agent modal"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {err ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {err}
                </div>
              ) : null}
              <div className="rounded-xl border border-border bg-[#f8fafc] p-3" data-testid="new-agent-colorway">
                <div className="flex items-center gap-3">
                  <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-white ring-1 ring-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={tovoCubeSrc(pickedColor)} alt="" width={320} height={320} className="size-12 object-contain" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">Bot Colorway</p>
                    <p className="text-[11px] text-muted-foreground">
                      {getColorway(pickedColor).label}
                      {colorway ? '' : ' · picked automatically'}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-6 gap-1.5 sm:grid-cols-12" role="radiogroup" aria-label="Bot colorway">
                  {TOVO_CUBE_COLORWAYS.map((c) => {
                    const active = c.id === pickedColor
                    return (
                      <Button variant="custom"
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={c.label}
                        title={c.label}
                        data-testid={'new-agent-colorway-' + c.id}
                        onClick={() => setColorway(c.id)}
                        className={cn(
                          'grid aspect-square place-items-center rounded-lg bg-white p-0.5 ring-1 transition hover:ring-primary/50',
                          active ? 'ring-2 ring-primary' : 'ring-border',
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={tovoCubeSrc(c.id)} alt="" width={320} height={320} className="h-full w-full object-contain" />
                      </Button>
                    )
                  })}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Agent Name *</label>
                <Input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Marketer, Sales Rep, Web Designer"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Role</label>
                <Input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g., Growth & Brand Strategist"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">SOUL.md (Personality &amp; Standing Rules)</label>
                <Textarea
                  rows={4}
                  value={soul}
                  onChange={(e) => setSoul(e.target.value)}
                  placeholder="Define how this agent thinks, writes, and makes decisions (layers on top of core AGENTS.md)..."
                  className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Initial MEMORY.md (Optional)</label>
                <Textarea
                  rows={3}
                  value={memory}
                  onChange={(e) => setMemory(e.target.value)}
                  placeholder="Facts, preferences, or goals isolated strictly to this agent..."
                  className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-5 py-3">
              <Button variant="custom"
                type="button"
                onClick={() => setCreateOpen(false)}
                className="h-9 rounded-xl border border-border bg-white px-4 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </Button>
              <Button variant="custom"
                type="submit"
                disabled={saving || !name.trim()}
                className="h-9 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? 'Creating…' : 'Create Agent'}
              </Button>
            </div>
          </form>
        </div>,
        document.body,
      ) : null}
    </>
  )
}
