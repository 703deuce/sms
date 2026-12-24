'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Brain,
  CalendarClock,
  Check,
  KeyRound,
  Monitor,
  Plug,
  Plus,
  Send,
  Trash2,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'
import { AgentAvatar, setAgentAvatarOverride } from '@/components/agent-lab/team/agent-avatar'
import { teamChanged } from '@/components/agent-lab/team/use-team'
import {
  TOVO_CUBE_COLORWAYS,
  encodeAvatarColor,
  getColorway,
  resolveAvatarColor,
  tovoCubeSrc,
  type TovoCubeColorwayId,
} from '@/lib/agent-avatars'
import type { TeamAgent } from '@/lib/agent-lab/team'
import { gbPost, gbUrl } from '@/components/agent-lab/ops/gb14'
import { VaultPanel } from '@/components/agent-lab/agent-lab-extras'
import { AgentLabConnections } from '@/components/agent-lab/agent-lab-connections'
import { cn } from '@/lib/utils'

export type AgentSettingsTab = 'soul' | 'connections' | 'skills' | 'computer' | 'vault' | 'schedule'

type SoulDoc = {
  agent_id: string
  name: string
  role: string
  soul: string
  memory: string
  soul_updated_at?: string | null
  memory_updated_at?: string | null
  isolated_dir?: string
}

type InboxMsg = {
  id: string
  direction?: 'sent' | 'received'
  from_agent_id: string
  from_name: string
  to_agent_id: string
  to_name: string
  subject?: string
  message: string
  hop: number
  max_hops: number
  at: string
}

type SkillRow = { name: string; description?: string; scope?: string }
type RespRow = { id: string; title?: string; name?: string; schedule?: string; next_run?: string; status?: string }
type AutoRow = { id: string; name?: string; trigger_type?: string; schedule?: string; enabled?: boolean }

const TABS: Array<{ id: AgentSettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'soul', label: 'Soul & Memory', icon: Brain },
  { id: 'connections', label: 'Connections', icon: Plug },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'computer', label: 'Computer', icon: Monitor },
  { id: 'vault', label: 'Vault', icon: KeyRound },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
]

export function AgentSettingsDrawer({
  open,
  initialTab = 'soul',
  agent,
  agents,
  onClose,
  onToggleLiveScreen,
  onAgentDeleted,
}: {
  open: boolean
  initialTab?: AgentSettingsTab
  agent: TeamAgent | null
  agents: TeamAgent[]
  onClose: () => void
  onToggleLiveScreen?: () => void
  onAgentDeleted?: (deletedId: string) => void
}) {
  const [tab, setTab] = useState<AgentSettingsTab>(initialTab)
  const [soulText, setSoulText] = useState('')
  const [memoryText, setMemoryText] = useState('')
  const [isolatedDir, setIsolatedDir] = useState('')
  const [loadingSoul, setLoadingSoul] = useState(false)
  const [savingSoul, setSavingSoul] = useState(false)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [soulErr, setSoulErr] = useState<string | null>(null)

  const [inbox, setInbox] = useState<InboxMsg[]>([])
  const [handoffTarget, setHandoffTarget] = useState('')
  const [handoffMsg, setHandoffMsg] = useState('')
  const [sendingHandoff, setSendingHandoff] = useState(false)
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null)

  const [skills, setSkills] = useState<{ agent: SkillRow[]; global: SkillRow[] }>({ agent: [], global: [] })
  const [responsibilities, setResponsibilities] = useState<RespRow[]>([])
  const [confirmDeleteAgent, setConfirmDeleteAgent] = useState(false)
  const [deletingAgent, setDeletingAgent] = useState(false)
  const [deleteAgentErr, setDeleteAgentErr] = useState<string | null>(null)
  const [newRoutineTitle, setNewRoutineTitle] = useState('')
  const [newRoutineCadence, setNewRoutineCadence] = useState('0 9 * * *')
  const [newRoutineCustomCron, setNewRoutineCustomCron] = useState('')
  const [newRoutinePrompt, setNewRoutinePrompt] = useState('')
  const [creatingRoutine, setCreatingRoutine] = useState(false)
  const [routineNotice, setRoutineNotice] = useState<string | null>(null)
  const [deletingRoutineId, setDeletingRoutineId] = useState<string | null>(null)
  const [automations, setAutomations] = useState<AutoRow[]>([])
  const [colorPreview, setColorPreview] = useState<TovoCubeColorwayId | null>(null)
  const [colorSaving, setColorSaving] = useState<TovoCubeColorwayId | null>(null)
  const [colorNotice, setColorNotice] = useState<string | null>(null)

  useEffect(() => {
    setColorPreview(null)
    setColorNotice(null)
  }, [agent?.id])

  async function saveColorway(id: TovoCubeColorwayId) {
    if (!agent?.id || colorSaving) return
    const prev = colorPreview
    setColorPreview(id)
    setColorSaving(id)
    setColorNotice(null)
    try {
      const stored = encodeAvatarColor(id)
      await gbPost('agents/' + encodeURIComponent(agent.id), { color: stored })
      setAgentAvatarOverride(agent.id, { color: stored })
      teamChanged()
      setColorNotice(getColorway(id).label + ' saved')
      setTimeout(() => setColorNotice(null), 2500)
    } catch {
      setColorPreview(prev)
      setColorNotice('Could not save that colorway. Please try again.')
    } finally {
      setColorSaving(null)
    }
  }

  useEffect(() => {
    if (open) setTab(initialTab)
  }, [open, initialTab])

  const loadSoulAndInbox = useCallback(async () => {
    if (!agent?.id) return
    setLoadingSoul(true)
    setSoulErr(null)
    try {
      const [soulRes, inboxRes] = await Promise.all([
        fetch(gbUrl(`agents/${encodeURIComponent(agent.id)}/soul`), { cache: 'no-store' }),
        fetch(`/api/agent-lab/agents/message?agentId=${encodeURIComponent(agent.id)}&limit=15`, { cache: 'no-store' }),
      ])
      if (soulRes.ok) {
        const d = (await soulRes.json()) as SoulDoc
        setSoulText(d.soul ?? '')
        setMemoryText(d.memory ?? '')
        setIsolatedDir(d.isolated_dir ?? `agents/${agent.id}`)
      } else {
        setSoulErr('Could not load SOUL.md / MEMORY.md for this agent.')
      }
      if (inboxRes.ok) {
        const ix = (await inboxRes.json()) as { items?: InboxMsg[] }
        setInbox(ix.items ?? [])
      }
    } catch {
      setSoulErr('Could not reach AgentLab backend.')
    } finally {
      setLoadingSoul(false)
    }
  }, [agent?.id])

  useEffect(() => {
    if (!open || !agent?.id) return
    if (tab === 'soul') void loadSoulAndInbox()
    if (tab === 'skills') {
      void fetch(gbUrl(`agents/${encodeURIComponent(agent.id)}/skills`), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setSkills({ agent: d.agent ?? [], global: d.global ?? [] })
        })
        .catch(() => {})
    }
    if (tab === 'schedule') {
      void Promise.all([
        fetch(gbUrl(`responsibilities?agent=${encodeURIComponent(agent.id)}`), { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch('/api/agent-lab/automations/automations', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]).then(([respData, autoData]) => {
        setResponsibilities(Array.isArray(respData?.items) ? respData.items : [])
        const rows = Array.isArray(autoData?.items)
          ? autoData.items
          : Array.isArray(autoData?.workflows)
            ? autoData.workflows
            : []
        setAutomations(rows)
      })
    }
  }, [open, tab, agent?.id, loadSoulAndInbox])

  async function saveSoulMemory() {
    if (!agent?.id || savingSoul) return
    setSavingSoul(true)
    setSoulErr(null)
    setSavedNotice(null)
    try {
      await gbPost(`agents/${encodeURIComponent(agent.id)}/soul`, {
        soul: soulText,
        memory: memoryText,
      })
      setSavedNotice('Saved SOUL.md & MEMORY.md')
      setTimeout(() => setSavedNotice(null), 2500)
    } catch (e) {
      setSoulErr(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSavingSoul(false)
    }
  }

  async function sendTeammateMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!agent?.id || !handoffTarget || !handoffMsg.trim() || sendingHandoff) return
    setSendingHandoff(true)
    setHandoffNotice(null)
    try {
      const res = await fetch('/api/agent-lab/agents/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_agent_id: agent.id,
          to_agent_id: handoffTarget,
          message: handoffMsg.trim(),
          hop: 1,
          priority: true,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Message failed')
      setHandoffMsg('')
      setHandoffNotice(`Delivered to ${data.delivery?.to_name ?? handoffTarget}`)
      void loadSoulAndInbox()
    } catch (e) {
      setHandoffNotice(e instanceof Error ? e.message : 'Could not deliver message')
    } finally {
      setSendingHandoff(false)
    }
  }

  async function handleDeleteAgent() {
    if (!agent || agent.is_default || deletingAgent) return
    setDeletingAgent(true)
    setDeleteAgentErr(null)
    try {
      await gbPost(`agents/${encodeURIComponent(agent.id)}/archive`, {})
      setConfirmDeleteAgent(false)
      teamChanged()
      onAgentDeleted?.(agent.id)
      onClose()
    } catch (e) {
      setDeleteAgentErr(e instanceof Error ? e.message : 'Could not delete agent.')
    } finally {
      setDeletingAgent(false)
    }
  }

  async function refreshSchedule(agentId: string) {
    try {
      const r = await fetch(gbUrl(`responsibilities?agent=${encodeURIComponent(agentId)}`), { cache: 'no-store' })
      const respData = r.ok ? await r.json().catch(() => null) : null
      setResponsibilities(Array.isArray(respData?.items) ? respData.items : [])
    } catch {
      /* keep current */
    }
  }

  async function handleCreateRoutine(e: React.FormEvent) {
    e.preventDefault()
    if (!agent || creatingRoutine) return
    const title = newRoutineTitle.trim()
    const cron = (newRoutineCadence === 'custom' ? newRoutineCustomCron : newRoutineCadence).trim()
    const prompt = newRoutinePrompt.trim()
    if (!title || !cron || !prompt) {
      setRoutineNotice('Please enter a title, cadence, and instruction.')
      return
    }
    setCreatingRoutine(true)
    setRoutineNotice(null)
    try {
      await gbPost('responsibilities', {
        name: title,
        cron,
        prompt,
        agent_id: agent.id,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
      })
      setNewRoutineTitle('')
      setNewRoutinePrompt('')
      setNewRoutineCustomCron('')
      setRoutineNotice('Routine scheduled.')
      await refreshSchedule(agent.id)
    } catch (err) {
      setRoutineNotice(err instanceof Error ? err.message : 'Could not create routine.')
    } finally {
      setCreatingRoutine(false)
    }
  }

  async function handleDeleteRoutine(rid: string) {
    if (!agent || deletingRoutineId) return
    setDeletingRoutineId(rid)
    setRoutineNotice(null)
    try {
      await gbPost(`responsibilities/${encodeURIComponent(rid)}/delete`, {})
      await refreshSchedule(agent.id)
    } catch (err) {
      setRoutineNotice(err instanceof Error ? err.message : 'Could not remove routine.')
    } finally {
      setDeletingRoutineId(null)
    }
  }

  if (!open || !agent) return null

  const teammates = agents.filter((a) => a.id !== agent.id)

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]" data-testid="agent-settings-drawer">
      <button type="button" className="flex-1 cursor-default" aria-label="Close Agent Settings" onClick={onClose} />
      <div className="flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-border bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <AgentAvatar avatar={agent.avatar} name={agent.name} color={agent.color} agentId={agent.id} isDefault={agent.is_default} colorway={colorPreview ?? undefined} size="md" running={agent.running} />
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-foreground">{agent.name} — Agent Settings</h2>
              <p className="truncate text-xs text-muted-foreground">
                {agent.role || 'Autonomous Agent'} · Isolated workspace <code className="rounded bg-muted px-1">{isolatedDir || `agents/${agent.id}`}</code>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-border bg-[#f8fafc] px-4 py-2 sm:px-6" role="tablist">
          {TABS.map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`settings-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  active
                    ? 'bg-white text-[#0b1f33] shadow-xs ring-1 ring-border'
                    : 'text-muted-foreground hover:bg-white/70 hover:text-foreground',
                )}
              >
                <Icon className="size-3.5" />
                <span>{t.label}</span>
              </button>
            )
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {tab === 'soul' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#1652f0]/20 bg-[#eaf1ff]/50 p-3.5 text-xs leading-relaxed text-[#0b1f33]">
                <p className="font-semibold text-[#0f3fc4]">How {agent.name}&apos;s mind works</p>
                <p className="mt-1 text-muted-foreground">
                  Core system <strong>AGENTS.md</strong> handles table-stakes reliability underneath. Your <strong>SOUL.md</strong> layers on top to define {agent.name}&apos;s unique role, tone, and standing rules, while <strong>MEMORY.md</strong> stores durable facts isolated strictly to {agent.name}.
                </p>
              </div>

              {soulErr ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {soulErr}
                </div>
              ) : null}

              <div className="rounded-xl border border-border bg-[#f8fafc] p-3.5" data-testid="bot-colorway-picker">
                <div className="flex items-center gap-3">
                  <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-white ring-1 ring-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={tovoCubeSrc(colorPreview ?? resolveAvatarColor(agent))}
                      alt=""
                      width={320}
                      height={320}
                      className="size-14 object-contain"
                      data-testid="bot-colorway-preview"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-foreground">Bot Colorway</p>
                    <p className="text-xs text-muted-foreground">
                      {getColorway(colorPreview ?? resolveAvatarColor(agent)).label} · pick a Tovo Cube look for {agent.name}
                    </p>
                    {colorNotice ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700" data-testid="bot-colorway-notice">
                        <Check className="size-3" /> {colorNotice}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6" role="radiogroup" aria-label="Bot colorway">
                  {TOVO_CUBE_COLORWAYS.map((c) => {
                    const active = c.id === (colorPreview ?? resolveAvatarColor(agent))
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={c.label}
                        title={c.label}
                        disabled={Boolean(colorSaving)}
                        data-testid={'bot-colorway-' + c.id}
                        onClick={() => void saveColorway(c.id)}
                        className={cn(
                          'flex flex-col items-center gap-1 rounded-xl bg-white px-1 py-1.5 ring-1 transition hover:ring-primary/50 disabled:cursor-wait',
                          active ? 'ring-2 ring-primary shadow-xs' : 'ring-border',
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={tovoCubeSrc(c.id)} alt="" width={320} height={320} className="size-10 object-contain sm:size-11" />
                        <span className="w-full truncate text-center text-[10px] font-medium text-muted-foreground">{c.label.replace(/^(Harbor|Warm|Forest|Amber|Deep|Ocean|Studio|Midnight|Berry|Botanical|Graphite) /, '')}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-foreground">SOUL.md</label>
                  <span className="text-[11px] text-muted-foreground">Role, personality &amp; standing rules</span>
                </div>
                <textarea
                  data-testid="soul-md-editor"
                  rows={8}
                  disabled={loadingSoul}
                  value={soulText}
                  onChange={(e) => setSoulText(e.target.value)}
                  className="w-full rounded-xl border border-border bg-[#fbfcfe] p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-primary"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-foreground">MEMORY.md</label>
                  <span className="text-[11px] text-muted-foreground">Isolated long-term memory (editable by you &amp; {agent.name})</span>
                </div>
                <textarea
                  data-testid="memory-md-editor"
                  rows={7}
                  disabled={loadingSoul}
                  value={memoryText}
                  onChange={(e) => setMemoryText(e.target.value)}
                  className="w-full rounded-xl border border-border bg-[#fbfcfe] p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-emerald-700">
                  {savedNotice ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="size-3.5" /> {savedNotice}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  data-testid="save-soul-memory-btn"
                  disabled={savingSoul || loadingSoul}
                  onClick={() => void saveSoulMemory()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                >
                  <Sparkles className="size-3.5" />
                  <span>{savingSoul ? 'Saving…' : 'Save Soul & Memory'}</span>
                </button>
              </div>

              <div className="border-t border-border pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Teammate Messaging (Loop-Safe · Max 3 Hops)
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {agent.name} can hand off tasks to your other agents without mixing memories.
                </p>

                {teammates.length > 0 ? (
                  <form onSubmit={(e) => void sendTeammateMessage(e)} className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-[#f8fafc] p-3" data-testid="teammate-messaging-form">
                    <div className="flex w-full min-w-0 flex-col gap-2">
                      <select
                        value={handoffTarget}
                        onChange={(e) => setHandoffTarget(e.target.value)}
                        aria-label="Select teammate"
                        className="h-9 w-full min-w-0 rounded-lg border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-primary"
                      >
                        <option value="">Select teammate…</option>
                        {teammates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}{t.role ? ` (${t.role})` : ''}
                          </option>
                        ))}
                      </select>
                      <div className="flex w-full min-w-0 items-center gap-2">
                      <input
                        type="text"
                        value={handoffMsg}
                        onChange={(e) => setHandoffMsg(e.target.value)}
                        placeholder={`Message from ${agent.name} to teammate…`}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-xs outline-none focus:border-primary"
                      />
                      <button
                        type="submit"
                        disabled={sendingHandoff || !handoffTarget || !handoffMsg.trim()}
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                      >
                        <Send className="size-3" /> Send
                      </button>
                      </div>
                    </div>
                    {handoffNotice ? <p className="text-xs font-medium text-primary">{handoffNotice}</p> : null}
                  </form>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Create a second agent via <strong>+ New Agent</strong> to enable teammate handoffs.
                  </p>
                )}

                {inbox.length > 0 ? (
                  <div className="mt-3 space-y-1.5">
                    {inbox.slice(0, 6).map((m) => (
                      <div key={m.id} className="rounded-xl border border-border/80 bg-white px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            {m.direction === 'sent' ? `→ ${m.to_name}` : `← ${m.from_name}`}
                          </span>
                          <span>hop {m.hop}/{m.max_hops}</span>
                        </div>
                        <p className="mt-1 text-foreground/90">{m.message}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border pt-4" data-testid="delete-agent-section">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Remove Agent
                </h3>
                {agent.is_default ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {agent.name} is your primary workspace agent and cannot be deleted.
                  </p>
                ) : confirmDeleteAgent ? (
                  <div className="mt-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                    <p className="text-xs font-medium text-foreground">
                      Delete <strong>{agent.name}</strong>? This removes it from your Agents switcher.
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="confirm-delete-agent-btn"
                        disabled={deletingAgent}
                        onClick={() => void handleDeleteAgent()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-destructive px-3 text-xs font-semibold text-white transition hover:bg-destructive/90 disabled:opacity-50"
                      >
                        <Trash2 className="size-3.5" />
                        <span>{deletingAgent ? 'Deleting…' : 'Confirm Delete'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingAgent}
                        onClick={() => {
                          setConfirmDeleteAgent(false)
                          setDeleteAgentErr(null)
                        }}
                        className="inline-flex h-8 items-center rounded-lg border border-border bg-white px-3 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        Cancel
                      </button>
                    </div>
                    {deleteAgentErr ? <p className="mt-2 text-xs text-destructive">{deleteAgentErr}</p> : null}
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-border bg-[#f8fafc] p-3">
                    <p className="text-xs text-muted-foreground">
                      Remove this custom agent from your workspace switcher.
                    </p>
                    <button
                      type="button"
                      data-testid="delete-agent-btn"
                      onClick={() => setConfirmDeleteAgent(true)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-destructive/30 bg-white px-3 text-xs font-semibold text-destructive transition hover:bg-destructive/5"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete Agent</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'skills' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{agent.name}&apos;s Skills</h3>
                  <p className="text-xs text-muted-foreground">Private skills isolated to this agent, plus shared workspace skills.</p>
                </div>
                <Link
                  href="/app/agent-lab/skills"
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Open Skill Library
                </Link>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Agent-Specific Skills ({skills.agent.length})
                </p>
                {skills.agent.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    No private skills assigned exclusively to {agent.name} yet.
                  </p>
                ) : (
                  skills.agent.map((s) => (
                    <div key={s.name} className="rounded-xl border border-border bg-white p-3">
                      <p className="text-xs font-semibold text-foreground">{s.name}</p>
                      {s.description ? <p className="mt-0.5 text-xs text-muted-foreground">{s.description}</p> : null}
                    </div>
                  ))
                )}
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Shared Global Skills ({skills.global.length})
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {skills.global.slice(0, 12).map((s) => (
                    <div key={s.name} className="rounded-xl border border-border/80 bg-[#f8fafc] p-2.5">
                      <p className="truncate text-xs font-semibold text-foreground">{s.name}</p>
                      {s.description ? <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{s.description}</p> : null}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'computer' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-[#f8fafc] p-4">
                <h3 className="text-sm font-semibold text-foreground">Sandbox Computer &amp; Live Screen</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {agent.name} runs commands, code, and browser sessions inside an isolated Linux sandbox. Watch or take over the screen live anytime.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {onToggleLiveScreen ? (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleLiveScreen()
                        onClose()
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    >
                      <Monitor className="size-3.5" /> Toggle Live Screen
                    </button>
                  ) : null}
                  <Link
                    href="/app/agent-lab/computer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Open Full Computer View
                  </Link>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'connections' ? (
            <div className="min-h-[420px]">
              <AgentLabConnections />
            </div>
          ) : null}

          {tab === 'vault' ? (
            <div className="min-h-[360px]">
              <VaultPanel onClose={onClose} />
            </div>
          ) : null}

          {tab === 'schedule' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#1652f0]/20 bg-[#eaf1ff]/50 p-3.5 text-xs text-[#0b1f33]">
                <p className="font-semibold text-[#0f3fc4]">Heartbeat + Zero-Cost Automation Engine</p>
                <p className="mt-1 text-muted-foreground">
                  Deterministic recurring jobs run in the Automation Engine at <strong>$0 LLM cost</strong>, and only wake {agent.name}&apos;s heartbeat when real judgment or action is needed.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {agent.name}&apos;s Heartbeat &amp; Routines ({responsibilities.length})
                  </p>
                  <Link href="/app/agent-lab/agent-calendar" className="text-xs font-medium text-primary hover:underline">
                    Full calendar →
                  </Link>
                </div>
                <form onSubmit={(e) => void handleCreateRoutine(e)} className="space-y-2.5 rounded-xl border border-border bg-[#f8fafc] p-3" data-testid="new-schedule-form">
                  <p className="text-xs font-semibold text-foreground">New Schedule / Routine</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newRoutineTitle}
                      onChange={(e) => setNewRoutineTitle(e.target.value)}
                      placeholder="Routine title (e.g. Morning briefing)"
                      aria-label="Routine title"
                      data-testid="schedule-title-input"
                      className="h-9 rounded-lg border border-border bg-white px-3 text-xs text-foreground outline-none focus:border-primary"
                    />
                    <select
                      value={newRoutineCadence}
                      onChange={(e) => setNewRoutineCadence(e.target.value)}
                      aria-label="Schedule cadence"
                      data-testid="schedule-cadence-select"
                      className="h-9 rounded-lg border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-primary"
                    >
                      <option value="0 9 * * *">Daily · 9:00 AM</option>
                      <option value="0 * * * *">Hourly</option>
                      <option value="0 9 * * 1-5">Weekdays · 9:00 AM</option>
                      <option value="0 9 * * 1">Weekly · Mon 9:00 AM</option>
                      <option value="custom">Custom cron…</option>
                    </select>
                  </div>
                  {newRoutineCadence === 'custom' ? (
                    <input
                      type="text"
                      value={newRoutineCustomCron}
                      onChange={(e) => setNewRoutineCustomCron(e.target.value)}
                      placeholder="Cron expression (e.g. 30 8 * * 1-5)"
                      aria-label="Custom cron expression"
                      className="h-9 w-full rounded-lg border border-border bg-white px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                    />
                  ) : null}
                  <textarea
                    rows={2}
                    value={newRoutinePrompt}
                    onChange={(e) => setNewRoutinePrompt(e.target.value)}
                    placeholder={`What should ${agent.name} do on this schedule?`}
                    aria-label="Routine instruction"
                    data-testid="schedule-prompt-input"
                    className="w-full rounded-lg border border-border bg-white p-2.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-primary">{routineNotice || ''}</span>
                    <button
                      type="submit"
                      data-testid="schedule-create-btn"
                      disabled={creatingRoutine || !newRoutineTitle.trim() || !newRoutinePrompt.trim()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                    >
                      <Plus className="size-3.5" />
                      <span>{creatingRoutine ? 'Scheduling…' : 'Add Routine'}</span>
                    </button>
                  </div>
                </form>

                {responsibilities.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    No recurring heartbeat routines scheduled for {agent.name} yet. Create one above or ask {agent.name} in chat.
                  </p>
                ) : (
                  responsibilities.map((r) => (
                    <div key={r.id} data-testid="schedule-routine-row" className="flex items-start justify-between gap-3 rounded-xl border border-border bg-white p-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">{r.title || r.name || 'Scheduled routine'}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {r.schedule || 'Recurring'} {r.next_run ? `· Next: ${r.next_run}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${r.title || r.name || 'routine'}`}
                        data-testid={`delete-routine-${r.id}`}
                        disabled={deletingRoutineId === r.id}
                        onClick={() => void handleDeleteRoutine(r.id)}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-white px-2 text-[11px] font-medium text-muted-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 className="size-3" />
                        <span>{deletingRoutineId === r.id ? 'Removing…' : 'Delete'}</span>
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Deterministic Automations ({automations.length})
                  </p>
                  <Link href="/app/agent-lab/automations" className="text-xs font-medium text-primary hover:underline">
                    Manage automations →
                  </Link>
                </div>
                {automations.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    No active zero-cost automation workflows yet.
                  </p>
                ) : (
                  automations.slice(0, 10).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-white p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">{a.name || a.id}</p>
                        <p className="text-[11px] text-muted-foreground">{a.schedule || a.trigger_type || 'Trigger'}</p>
                      </div>
                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold', a.enabled === false ? 'bg-muted text-muted-foreground' : 'bg-emerald-50 text-emerald-700')}>
                        {a.enabled === false ? 'Paused' : 'Active'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
