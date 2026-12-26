'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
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
  BarChart3,
  Bell,
  Palette,
  ShieldCheck,
  Upload,
  Wrench,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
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
import { useTheme } from 'next-themes'
import { DEFAULT_PREFERENCES, applyTheme, loadPreferences, readLocalPreferences, savePreferences, type AgentPreferences, type ThemePreference } from '@/lib/agent-lab/preferences'
import { loadAgentSchedule } from '@/lib/agent-lab/schedule'
import { NEW_AGENT_OPEN_EVENT } from '@/components/agent-lab/agent-switcher'
import { NativeSelect } from '@/components/ui/native-select'

export type AgentSettingsTab =
  | 'soul'
  | 'import-memory'
  | 'connections'
  | 'skills'
  | 'vault'
  | 'permissions'
  | 'schedule'
  | 'computer'
  | 'usage'
  | 'notifications'
  | 'appearance'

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
  { id: 'import-memory', label: 'Import Memory', icon: Upload },
  { id: 'connections', label: 'Connections', icon: Plug },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'vault', label: 'Vault', icon: KeyRound },
  { id: 'permissions', label: 'Permissions', icon: ShieldCheck },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'computer', label: 'Computer', icon: Monitor },
  { id: 'usage', label: 'Usage', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Palette },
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
  const importFileRef = useRef<HTMLInputElement | null>(null)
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
  const [importSource, setImportSource] = useState('chatgpt')
  const [importText, setImportText] = useState('')
  const [importingMemory, setImportingMemory] = useState(false)
  const [importStatus, setImportStatus] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null)
  const [usageState, setUsageState] = useState<{ loading: boolean; error: string | null; data: Record<string, unknown> | null }>({
    loading: false,
    error: null,
    data: null,
  })
  const { setTheme } = useTheme()
  const [prefs, setPrefs] = useState<AgentPreferences>(() => ({ ...DEFAULT_PREFERENCES, ...readLocalPreferences() }))
  const [prefsError, setPrefsError] = useState<string | null>(null)
  const { askBeforeSend, askBeforeSpend, notifyDesktop, notifyApprovals, notifySchedules, compactMode } = prefs
  const themePref = prefs.theme
  const updatePrefs = (patch: Partial<AgentPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }))
    setPrefsError(null)
    void savePreferences(patch).catch(() => setPrefsError('Saved on this device, but could not sync your settings. Please try again.'))
  }
  const setAskBeforeSend = (v: boolean) => updatePrefs({ askBeforeSend: v })
  const setAskBeforeSpend = (v: boolean) => updatePrefs({ askBeforeSpend: v })
  const setNotifyDesktop = (v: boolean) => updatePrefs({ notifyDesktop: v })
  const setNotifyApprovals = (v: boolean) => updatePrefs({ notifyApprovals: v })
  const setNotifySchedules = (v: boolean) => updatePrefs({ notifySchedules: v })
  const setCompactMode = (v: boolean) => updatePrefs({ compactMode: v })
  const setThemePref = (v: ThemePreference) => {
    applyTheme(v)
    setTheme(v)
    updatePrefs({ theme: v })
  }

  useEffect(() => {
    if (!open) return
    const ac = new AbortController()
    let changed = false
    const onChanged = () => { changed = true }
    window.addEventListener('transovo:preferences-changed', onChanged)
    void loadPreferences(ac.signal).then((loaded) => {
      if (!ac.signal.aborted && !changed) setPrefs(loaded)
    }).catch(() => {})
    return () => {
      ac.abort()
      window.removeEventListener('transovo:preferences-changed', onChanged)
    }
  }, [open])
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
      void loadAgentSchedule(agent.id).then((d) => {
        setResponsibilities(d.responsibilities)
        setAutomations(d.automations)
      })
    }
  }, [open, tab, agent?.id, loadSoulAndInbox])

  useEffect(() => {
    if (!open || tab !== 'usage') return
    let cancelled = false
    setUsageState({ loading: true, error: null, data: null })
    fetch('/api/agent-lab/billing/settings', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Usage service unavailable (${res.status}). No usage figures are shown while offline.`)
        const data = (await res.json()) as Record<string, unknown>
        if (!cancelled) setUsageState({ loading: false, error: null, data })
      })
      .catch((err) => {
        if (!cancelled) {
          setUsageState({
            loading: false,
            error: err instanceof Error ? err.message : 'Usage data is currently unavailable.',
            data: null,
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, tab])

  async function handleImportMemory() {
    const trimmed = importText.trim()
    if (!trimmed || importingMemory) return
    if (!agent?.id) {
      setImportStatus({
        kind: 'err',
        message: 'Agent backend is offline (503). Memory was not imported — reconnect the agent server to save into MEMORY.md.',
      })
      return
    }
    setImportingMemory(true)
    setImportStatus(null)
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      const header = `\n\n## Imported from ${importSource.toUpperCase()} (${stamp})\n`
      const merged = (memoryText ? memoryText.trimEnd() : '') + header + trimmed
      await gbPost(`agents/${encodeURIComponent(agent.id)}/soul`, {
        soul: soulText,
        memory: merged,
      })
      setMemoryText(merged)
      setImportText('')
      setImportStatus({ kind: 'ok', message: 'Imported into MEMORY.md.' })
    } catch (err) {
      setImportStatus({
        kind: 'err',
        message: err instanceof Error ? `Import failed: ${err.message}` : 'Import failed: backend did not accept memory update.',
      })
    } finally {
      setImportingMemory(false)
    }
  }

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

  if (!open) return null

  const effectiveAgent: TeamAgent = agent ?? {
    id: 'default',
    name: 'Your Agent',
    role: 'Autonomous Assistant',
    is_default: true,
    running: false,
  }
  const backendOffline = !agent
  const teammates = agents.filter((a) => a.id !== effectiveAgent.id)

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]" data-testid="agent-settings-drawer">
      <Button variant="custom" type="button" className="flex-1 cursor-default" aria-label="Close Agent Settings" onClick={onClose} />
      <div className="flex h-full w-full max-w-3xl flex-col overflow-hidden border-l border-border bg-white shadow-2xl dark:bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <AgentAvatar avatar={effectiveAgent.avatar} name={effectiveAgent.name} color={effectiveAgent.color} agentId={effectiveAgent.id} isDefault={effectiveAgent.is_default} colorway={colorPreview ?? undefined} size="md" running={effectiveAgent.running} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-foreground">{effectiveAgent.name} — Settings</h2>
                {backendOffline ? (
                  <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] text-amber-700">
                    Local preview
                  </Badge>
                ) : null}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {effectiveAgent.role || 'Autonomous Agent'} · Workspace <code className="rounded bg-muted px-1 font-mono text-[11px]">{isolatedDir || `agents/${effectiveAgent.id}`}</code>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="settings-new-agent"
              className="h-8 gap-1 px-2.5 text-xs max-md:h-11"
              onClick={() => {
                onClose()
                window.dispatchEvent(new CustomEvent(NEW_AGENT_OPEN_EVENT))
              }}
            >
              <Plus className="size-3.5" /> New Agent
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close settings" className="max-md:size-11">
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {prefsError ? <p role="alert" className="border-b border-border bg-destructive/10 px-4 py-2 text-xs text-destructive">{prefsError}</p> : null}

        {/* Mobile horizontal tab strip */}
        <div className="flex gap-1 overflow-x-auto border-b border-border bg-[#f8fafc] px-3 py-2 md:hidden dark:bg-muted/30" role="tablist">
          {TABS.map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <Button
                key={t.id}
                type="button"
                role="tab"
                size="xs"
                variant={active ? 'secondary' : 'ghost'}
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  'h-7 shrink-0 gap-1.5 rounded-lg px-2.5 text-xs',
                  active && 'border border-blue-200/80 bg-white text-[#0b1f33] shadow-2xs',
                )}
              >
                <Icon className="size-3.5" />
                <span>{t.label}</span>
              </Button>
            )
          })}
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Desktop left vertical settings nav (Grok Bot style, Transovo colors) */}
          <nav className="hidden w-48 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border bg-[#f8fafc] p-2.5 md:flex dark:bg-muted/20" role="tablist" aria-orientation="vertical">
            {TABS.map((t) => {
              const Icon = t.icon
              const active = tab === t.id
              return (
                <Button
                  key={t.id}
                  type="button"
                  role="tab"
                  size="sm"
                  variant={active ? 'secondary' : 'ghost'}
                  aria-selected={active}
                  data-testid={`settings-tab-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'h-8 w-full justify-start gap-2 rounded-lg px-2.5 text-xs font-medium',
                    active
                      ? 'border border-blue-200/80 bg-white text-[#0b1f33] shadow-2xs hover:bg-white dark:border-border dark:bg-card dark:text-foreground'
                      : 'text-slate-600 hover:bg-white/70 hover:text-foreground dark:text-muted-foreground',
                  )}
                >
                  <Icon className={cn('size-3.5 shrink-0', active ? 'text-blue-600' : 'text-muted-foreground')} />
                  <span className="truncate">{t.label}</span>
                </Button>
              )
            })}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            {backendOffline ? (
              <div className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                Agent API is offline locally (503). You can browse all settings sections; backend-saved changes will activate once connected.
              </div>
            ) : null}
          {tab === 'soul' ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#1652f0]/20 bg-[#eaf1ff]/50 p-3.5 text-xs leading-relaxed text-[#0b1f33]">
                <p className="font-semibold text-[#0f3fc4]">How {effectiveAgent.name}&apos;s mind works</p>
                <p className="mt-1 text-muted-foreground">
                  Core system <strong>AGENTS.md</strong> handles table-stakes reliability underneath. Your <strong>SOUL.md</strong> layers on top to define {effectiveAgent.name}&apos;s unique role, tone, and standing rules, while <strong>MEMORY.md</strong> stores durable facts isolated strictly to {effectiveAgent.name}.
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
                      {getColorway(colorPreview ?? resolveAvatarColor(agent)).label} · pick a Tovo Cube look for {effectiveAgent.name}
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
                      <Button
                        key={c.id}
                        type="button"
                        variant="ghost"
                        role="radio"
                        aria-checked={active}
                        aria-label={c.label}
                        title={c.label}
                        disabled={Boolean(colorSaving)}
                        data-testid={'bot-colorway-' + c.id}
                        onClick={() => void saveColorway(c.id)}
                        className={cn(
                          'flex h-auto flex-col items-center gap-1 rounded-xl bg-white px-1 py-1.5 ring-1 transition hover:bg-white hover:ring-primary/50 disabled:cursor-wait',
                          active ? 'ring-2 ring-primary shadow-xs' : 'ring-border',
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={tovoCubeSrc(c.id)} alt="" width={320} height={320} className="size-10 object-contain sm:size-11" />
                        <span className="w-full truncate text-center text-[10px] font-medium text-muted-foreground">{c.label.replace(/^(Harbor|Warm|Forest|Amber|Deep|Ocean|Studio|Midnight|Berry|Botanical|Graphite) /, '')}</span>
                      </Button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-foreground">SOUL.md</label>
                  <span className="text-[11px] text-muted-foreground">Role, personality &amp; standing rules</span>
                </div>
                <Textarea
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
                  <span className="text-[11px] text-muted-foreground">Isolated long-term memory (editable by you &amp; {effectiveAgent.name})</span>
                </div>
                <Textarea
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
                <Button
                  type="button"
                  size="sm"
                  data-testid="save-soul-memory-btn"
                  disabled={savingSoul || loadingSoul}
                  onClick={() => void saveSoulMemory()}
                  className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
                >
                  <Sparkles className="size-3.5" />
                  <span>{savingSoul ? 'Saving…' : 'Save Soul & Memory'}</span>
                </Button>
              </div>

              <div className="border-t border-border pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Teammate Messaging (Loop-Safe · Max 3 Hops)
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {effectiveAgent.name} can hand off tasks to your other agents without mixing memories.
                </p>

                {teammates.length > 0 ? (
                  <form onSubmit={(e) => void sendTeammateMessage(e)} className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-[#f8fafc] p-3" data-testid="teammate-messaging-form">
                    <div className="flex w-full min-w-0 flex-col gap-2">
                      <NativeSelect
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
                      </NativeSelect>
                      <div className="flex w-full min-w-0 items-center gap-2">
                      <Input
                        type="text"
                        value={handoffMsg}
                        onChange={(e) => setHandoffMsg(e.target.value)}
                        placeholder={`Message from ${effectiveAgent.name} to teammate…`}
                        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-white px-3 text-xs outline-none focus:border-primary"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={sendingHandoff || !handoffTarget || !handoffMsg.trim()}
                        className="h-9 shrink-0 gap-1 rounded-lg px-3 text-xs font-semibold"
                      >
                        <Send className="size-3" /> Send
                      </Button>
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
                {effectiveAgent.is_default ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {effectiveAgent.name} is your primary workspace agent and cannot be deleted.
                  </p>
                ) : confirmDeleteAgent ? (
                  <div className="mt-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                    <p className="text-xs font-medium text-foreground">
                      Delete <strong>{effectiveAgent.name}</strong>? This removes it from your Agents switcher.
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        data-testid="confirm-delete-agent-btn"
                        disabled={deletingAgent}
                        onClick={() => void handleDeleteAgent()}
                        className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                      >
                        <Trash2 className="size-3.5" />
                        <span>{deletingAgent ? 'Deleting…' : 'Confirm Delete'}</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={deletingAgent}
                        onClick={() => {
                          setConfirmDeleteAgent(false)
                          setDeleteAgentErr(null)
                        }}
                        className="h-8 rounded-lg px-3 text-xs font-medium"
                      >
                        Cancel
                      </Button>
                    </div>
                    {deleteAgentErr ? <p className="mt-2 text-xs text-destructive">{deleteAgentErr}</p> : null}
                  </div>
                ) : (
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-border bg-[#f8fafc] p-3">
                    <p className="text-xs text-muted-foreground">
                      Remove this custom agent from your workspace switcher.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="delete-agent-btn"
                      onClick={() => setConfirmDeleteAgent(true)}
                      className="h-8 shrink-0 gap-1.5 rounded-lg border-destructive/30 bg-white px-3 text-xs font-semibold text-destructive hover:bg-destructive/5 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete Agent</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'skills' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{effectiveAgent.name}&apos;s Skills</h3>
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
                    No private skills assigned exclusively to {effectiveAgent.name} yet.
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
              <div className="rounded-xl border border-border bg-[#f8fafc] p-4 dark:bg-muted/20">
                <h3 className="text-sm font-semibold text-foreground">Sandbox Computer &amp; Live Screen</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {effectiveAgent.name} runs commands, code, and browser sessions inside an isolated Linux sandbox. Watch or take over the screen live anytime.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {onToggleLiveScreen ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onToggleLiveScreen()
                        onClose()
                      }}
                      className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
                    >
                      <Monitor className="size-3.5" /> Toggle Live Screen
                    </Button>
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
                  Deterministic recurring jobs run in the Automation Engine at <strong>$0 LLM cost</strong>, and only wake {effectiveAgent.name}&apos;s heartbeat when real judgment or action is needed.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {effectiveAgent.name}&apos;s Heartbeat &amp; Routines ({responsibilities.length})
                  </p>
                  <Link href="/app/agent-lab/agent-calendar" className="text-xs font-medium text-primary hover:underline">
                    Full calendar →
                  </Link>
                </div>
                <form onSubmit={(e) => void handleCreateRoutine(e)} className="space-y-2.5 rounded-xl border border-border bg-[#f8fafc] p-3" data-testid="new-schedule-form">
                  <p className="text-xs font-semibold text-foreground">New Schedule / Routine</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      type="text"
                      value={newRoutineTitle}
                      onChange={(e) => setNewRoutineTitle(e.target.value)}
                      placeholder="Routine title (e.g. Morning briefing)"
                      aria-label="Routine title"
                      data-testid="schedule-title-input"
                      className="h-9 rounded-lg border border-border bg-white px-3 text-xs text-foreground outline-none focus:border-primary"
                    />
                    <NativeSelect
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
                    </NativeSelect>
                  </div>
                  {newRoutineCadence === 'custom' ? (
                    <Input
                      type="text"
                      value={newRoutineCustomCron}
                      onChange={(e) => setNewRoutineCustomCron(e.target.value)}
                      placeholder="Cron expression (e.g. 30 8 * * 1-5)"
                      aria-label="Custom cron expression"
                      className="h-9 w-full rounded-lg border border-border bg-white px-3 font-mono text-xs text-foreground outline-none focus:border-primary"
                    />
                  ) : null}
                  <Textarea
                    rows={2}
                    value={newRoutinePrompt}
                    onChange={(e) => setNewRoutinePrompt(e.target.value)}
                    placeholder={`What should ${effectiveAgent.name} do on this schedule?`}
                    aria-label="Routine instruction"
                    data-testid="schedule-prompt-input"
                    className="w-full rounded-lg border border-border bg-white p-2.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-primary">{routineNotice || ''}</span>
                    <Button
                      type="submit"
                      size="sm"
                      data-testid="schedule-create-btn"
                      disabled={creatingRoutine || !newRoutineTitle.trim() || !newRoutinePrompt.trim()}
                      className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                    >
                      <Plus className="size-3.5" />
                      <span>{creatingRoutine ? 'Scheduling…' : 'Add Routine'}</span>
                    </Button>
                  </div>
                </form>

                {responsibilities.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                    No recurring heartbeat routines scheduled for {effectiveAgent.name} yet. Create one above or ask {effectiveAgent.name} in chat.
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
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        aria-label={`Delete ${r.title || r.name || 'routine'}`}
                        data-testid={`delete-routine-${r.id}`}
                        disabled={deletingRoutineId === r.id}
                        onClick={() => void handleDeleteRoutine(r.id)}
                        className="h-7 shrink-0 gap-1 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                      >
                        <Trash2 className="size-3" />
                        <span>{deletingRoutineId === r.id ? 'Removing…' : 'Delete'}</span>
                      </Button>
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

          {tab === 'import-memory' ? (
            <div className="space-y-4" data-testid="settings-panel-import-memory">
              <div className="rounded-xl border border-blue-200/70 bg-blue-50/50 p-3.5 text-xs text-[#0b1f33] dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-foreground">
                <p className="font-semibold text-blue-700 dark:text-blue-300">Import memory from another assistant</p>
                <p className="mt-1 text-muted-foreground">
                  Bring over your profile, standing preferences, or notes from ChatGPT, Claude, or another assistant directly into {effectiveAgent.name}&apos;s MEMORY.md.
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium">Source assistant</Label>
                <Select value={importSource} onValueChange={(v) => v && setImportSource(v)}>
                  <SelectTrigger className="h-8 w-full max-w-xs text-xs">
                    <SelectValue placeholder="Choose source" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="chatgpt" className="text-xs">ChatGPT / OpenAI Memory</SelectItem>
                    <SelectItem value="claude" className="text-xs">Claude / CLAUDE.md</SelectItem>
                    <SelectItem value="markdown" className="text-xs">Markdown / Plain text notes</SelectItem>
                    <SelectItem value="json" className="text-xs">JSON export</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="import-memory-textarea" className="text-xs font-medium">Paste memory or upload a file</Label>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                    data-testid="import-memory-upload"
                    onClick={() => importFileRef.current?.click()}
                  >
                    <Upload className="size-3 text-blue-600" />
                    Upload .md / .txt / .json
                  </Button>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".md,.txt,.json"
                    className="hidden"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      void file.text().then((txt) => setImportText(txt))
                      e.target.value = ''
                    }}
                  />
                </div>
                <Textarea
                  id="import-memory-textarea"
                  rows={7}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste facts, preferences, business context, or memory entries here…"
                  className="text-xs"
                />
              </div>

              {importStatus ? (
                <div
                  className={cn(
                    'rounded-xl border px-3 py-2 text-xs',
                    importStatus.kind === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800',
                  )}
                >
                  {importStatus.message}
                </div>
              ) : null}

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={!importText.trim() || importingMemory}
                  onClick={() => void handleImportMemory()}
                  className="gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Upload className="size-3.5" />
                  {importingMemory ? 'Importing…' : 'Import into MEMORY.md'}
                </Button>
              </div>
            </div>
          ) : null}

          {tab === 'permissions' ? (
            <div className="space-y-4" data-testid="settings-panel-permissions">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Permissions &amp; Approval Rules</h3>
                  <p className="text-xs text-muted-foreground">Control when {effectiveAgent.name} must pause and ask before acting.</p>
                </div>
                <Button size="xs" variant="outline" render={<Link href="/app/agent-lab/permissions" />}>
                  Full permissions →
                </Button>
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-[#f8fafc] p-3.5 dark:bg-muted/20">
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-foreground">Ask before sending external messages</p>
                    <p className="text-[11px] text-muted-foreground">Emails, Slack messages, SMS, and social posts require approval.</p>
                  </div>
                  <Switch checked={askBeforeSend} onCheckedChange={setAskBeforeSend} />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-foreground">Ask before spending or changing billing</p>
                    <p className="text-[11px] text-muted-foreground">Block purchases, paid signups, and plan changes without approval.</p>
                  </div>
                  <Switch checked={askBeforeSpend} onCheckedChange={setAskBeforeSpend} />
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'usage' ? (
            <div className="space-y-4" data-testid="settings-panel-usage">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Usage &amp; Linked Devices</h3>
                <p className="text-xs text-muted-foreground">Track agent runs, compute, and devices linked to {effectiveAgent.name}.</p>
              </div>
              {usageState.loading ? (
                <div className="rounded-xl border border-border p-5 text-center text-xs text-muted-foreground">
                  Loading usage data…
                </div>
              ) : usageState.error ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center">
                  <BarChart3 className="mx-auto mb-2 size-5 text-muted-foreground/70" />
                  <p className="text-xs font-medium text-foreground">Usage data unavailable locally</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{usageState.error}</p>
                </div>
              ) : (
                <div className="space-y-3" data-testid="usage-formatted-cards">
                  <div className="grid grid-cols-2 gap-2.5">
                    {(() => {
                      const d = (usageState.data ?? {}) as Record<string, unknown>
                      const plan = String(d.plan ?? d.tier ?? d.plan_name ?? 'Workspace')
                      const currency = String(d.currency ?? 'USD')
                      const balance = d.balance ?? d.credits_remaining ?? d.remaining
                      const spend = d.spend ?? d.month_spend ?? d.usage_usd ?? d.total_spend
                      const calls = d.runs ?? d.requests ?? d.total_runs
                      const cards = [
                        { label: 'Plan', value: plan },
                        { label: 'Billing Currency', value: currency },
                        ...(spend !== undefined && spend !== null ? [{ label: 'Current Spend', value: typeof spend === 'number' ? `${spend.toFixed(2)}` : String(spend) }] : []),
                        ...(balance !== undefined && balance !== null ? [{ label: 'Remaining', value: typeof balance === 'number' ? `${balance.toFixed(2)}` : String(balance) }] : []),
                        ...(calls !== undefined && calls !== null ? [{ label: 'Agent Runs', value: String(calls) }] : []),
                      ]
                      return cards.map((c) => (
                        <div key={c.label} className="rounded-xl border border-border bg-[#f8fafc] p-3 dark:bg-muted/20">
                          <p className="text-[10.5px] font-medium text-muted-foreground">{c.label}</p>
                          <p className="mt-1 truncate text-sm font-semibold text-foreground">{c.value}</p>
                        </div>
                      ))
                    })()}
                  </div>
                  {(() => {
                    const d = (usageState.data ?? {}) as Record<string, unknown>
                    const rows = Object.entries(d)
                      .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
                      .slice(0, 8)
                    if (!rows.length) return null
                    return (
                      <div className="rounded-xl border border-border bg-white p-3 text-xs dark:bg-card">
                        <p className="mb-2 text-[11px] font-semibold text-foreground">Account details</p>
                        <div className="divide-y divide-border/60">
                          {rows.map(([k, v]) => (
                            <div key={k} className="flex items-center justify-between gap-3 py-1.5">
                              <span className="capitalize text-muted-foreground">{k.replace(/_/g, ' ')}</span>
                              <span className="truncate font-medium text-foreground">
                                {typeof v === 'boolean' ? (v ? 'Enabled' : 'Disabled') : String(v)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })()}
                </div>
              )}
              <div className="rounded-xl border border-border bg-white p-3.5 dark:bg-card">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Linked devices</p>
                    <p className="text-[11px] text-muted-foreground">Devices authorized to route tasks and usage to {effectiveAgent.name}.</p>
                  </div>
                  <Badge variant="secondary" className="text-[10px]">Web session</Badge>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'notifications' ? (
            <div className="space-y-4" data-testid="settings-panel-notifications">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
                <p className="text-xs text-muted-foreground">Choose when Transovo alerts you about {effectiveAgent.name}.</p>
              </div>
              <div className="space-y-2 rounded-xl border border-border bg-[#f8fafc] p-3.5 dark:bg-muted/20">
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-foreground">Desktop notifications</p>
                    <p className="text-[11px] text-muted-foreground">Alert when a background run finishes.</p>
                  </div>
                  <Switch checked={notifyDesktop} onCheckedChange={setNotifyDesktop} />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-foreground">Needs-you approval alerts</p>
                    <p className="text-[11px] text-muted-foreground">Notify immediately when the agent waits for your approval.</p>
                  </div>
                  <Switch checked={notifyApprovals} onCheckedChange={setNotifyApprovals} />
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <p className="text-xs font-medium text-foreground">Scheduled routine digests</p>
                    <p className="text-[11px] text-muted-foreground">Send a summary after scheduled routines run.</p>
                  </div>
                  <Switch checked={notifySchedules} onCheckedChange={setNotifySchedules} />
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'appearance' ? (
            <div className="space-y-4" data-testid="settings-panel-appearance">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Appearance</h3>
                <p className="text-xs text-muted-foreground">Tune the Transovo agent workspace look and density.</p>
              </div>
              <div className="space-y-3 rounded-xl border border-border bg-[#f8fafc] p-3.5 dark:bg-muted/20">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">Theme</p>
                    <p className="text-[11px] text-muted-foreground">Match your system or pick a fixed appearance.</p>
                  </div>
                  <Select value={themePref} onValueChange={(v) => { if (v === 'light' || v === 'dark' || v === 'system') setThemePref(v) }}>
                    <SelectTrigger aria-label="Theme" className="h-8 w-36 max-md:h-11 bg-white text-xs dark:bg-background">
                      <SelectValue>{themePref === 'dark' ? 'Dark' : themePref === 'light' ? 'Light' : 'Follow System'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system" className="text-xs">Follow System</SelectItem>
                      <SelectItem value="light" className="text-xs">Light</SelectItem>
                      <SelectItem value="dark" className="text-xs">Dark</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Separator />
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">Compact layout</p>
                    <p className="text-[11px] text-muted-foreground">Tighter padding across threads, header, and side panels.</p>
                  </div>
                  <Switch checked={compactMode} onCheckedChange={setCompactMode} />
                </div>
              </div>
            </div>
          ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}