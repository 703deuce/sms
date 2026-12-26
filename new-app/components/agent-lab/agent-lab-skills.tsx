'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Download, Lock, Plug, Search, ShieldCheck, Sparkles, Upload } from 'lucide-react'
import { Kpi, KpiGrid } from '@/components/agent-lab/ops/ops-kit'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

type Skill = {
  id: string
  slug?: string
  name: string
  description: string
  enabled: boolean
  kind: 'standard' | 'imported' | 'agent' | 'agent-shared'
  agents?: string[]
  origin?: string
  skills?: string[]
  mcp?: boolean
  blocked_extras?: string[]
  scan?: { file: string; why: string }[]
  source?: { type?: string; repo?: string; ref?: string; path?: string; filename?: string; url?: string }
}
type Listing = { standard: Skill[]; private: Skill[] }
type Agent = { id: string; name: string }
type Similar = { skill: string; name: string; suggested: string; close_to: { name: string; why: string }[] }
type ImportMode = 'github' | 'zip' | 'folder'

const BASE = '/api/agent-lab/gb14/skill-library'
const STANDARD_PREVIEW = 12

async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const res = await fetch(path, { ...init, headers: { Accept: 'application/json', ...(init?.headers || {}) }, cache: 'no-store' })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  return { ok: res.ok, status: res.status, data }
}

async function post<T>(action: string, body: unknown) {
  return api<T>(`${BASE}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function displayName(name: string) {
  return name.replace(/^lab-/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function Monogram({ name, tone }: { name: string; tone: 'standard' | 'private' }) {
  return (
    <div
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-lg text-sm font-semibold',
        tone === 'standard' ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary',
      )}
    >
      {displayName(name).charAt(0) || '?'}
    </div>
  )
}

function agentsLabel(ids: string[] | undefined, agents: Agent[]) {
  if (!ids?.length || ids.includes('*')) return 'All agents'
  const names = ids.map((id) => agents.find((a) => a.id === id)?.name || id)
  return names.join(', ')
}

function SkillCard({
  skill,
  agents,
  busy,
  onToggle,
  onAssign,
  onUpdate,
  onRemove,
}: {
  skill: Skill
  agents: Agent[]
  busy: boolean
  onToggle: (s: Skill, on: boolean) => void
  onAssign?: (s: Skill) => void
  onUpdate?: (s: Skill) => void
  onRemove?: (s: Skill) => void
}) {
  const isPrivate = skill.kind !== 'standard'
  const imported = skill.kind === 'imported'
  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <Monogram name={skill.name} tone={isPrivate ? 'private' : 'standard'} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-sm font-semibold" title={skill.name}>
              {displayName(skill.name)}
            </h3>
            {isPrivate ? (
              <Badge variant="outline">
                <Lock className="size-3" />
                {imported ? 'Imported · Private' : 'Created by your agent · Private'}
              </Badge>
            ) : null}
            {skill.mcp ? <Badge variant="secondary">Adds tools</Badge> : null}
          </div>
          {skill.description ? (
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={skill.description}>
              {skill.description}
            </p>
          ) : null}
          {isPrivate ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {agentsLabel(skill.agents, agents)}
              {skill.source?.repo ? ` · github.com/${skill.source.repo}` : skill.source?.filename ? ` · ${skill.source.filename}` : ''}
            </p>
          ) : null}
          {skill.blocked_extras?.length ? (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Its hooks and commands are not loaded ({skill.blocked_extras.join(', ')}).
            </p>
          ) : null}
          {skill.scan?.length ? (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              Review: {Array.from(new Set(skill.scan.map((h) => h.why))).slice(0, 3).join('; ')}.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {skill.enabled ? (
              <Badge variant="outline" className="gap-1.5">
                <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
                Available
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground">
                Off
              </Badge>
            )}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch
                size="sm"
                checked={skill.enabled}
                disabled={busy}
                onCheckedChange={(on: boolean) => onToggle(skill, on)}
                aria-label={`${skill.enabled ? 'Turn off' : 'Turn on'} ${displayName(skill.name)}`}
              />
              {skill.enabled ? 'On' : 'Off'}
            </label>
            {imported && onAssign ? (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onAssign(skill)}>
                Agents
              </Button>
            ) : null}
            {imported && skill.source?.type === 'github' && onUpdate ? (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onUpdate(skill)}>
                {busy ? 'Working…' : 'Update'}
              </Button>
            ) : null}
            {(imported || skill.kind === 'agent') && onRemove ? (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onRemove(skill)}>
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  )
}

function AgentPicker({ agents, value, onChange }: { agents: Agent[]; value: string[]; onChange: (v: string[]) => void }) {
  const all = value.includes('*')
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={all} onCheckedChange={(c: boolean) => onChange(c ? ['*'] : [])} />
        All agents
      </label>
      <div className={cn('grid grid-cols-1 gap-2 sm:grid-cols-2', all && 'opacity-50')}>
        {agents.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              disabled={all}
              checked={all || value.includes(a.id)}
              onCheckedChange={(c: boolean) =>
                onChange(c ? [...value.filter((x) => x !== '*'), a.id] : value.filter((x) => x !== a.id))
              }
            />
            {a.name}
          </label>
        ))}
      </div>
    </div>
  )
}

export function AgentLabSkills() {
  const [data, setData] = useState<Listing | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const [importOpen, setImportOpen] = useState(false)
  const [mode, setMode] = useState<ImportMode>('github')
  const [url, setUrl] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [importAgents, setImportAgents] = useState<string[]>(['*'])
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [similar, setSimilar] = useState<Similar[] | null>(null)
  const [renames, setRenames] = useState<Record<string, string>>({})
  const folderRef = useRef<HTMLInputElement | null>(null)

  const [assignFor, setAssignFor] = useState<Skill | null>(null)
  const [assignValue, setAssignValue] = useState<string[]>(['*'])
  const [removeFor, setRemoveFor] = useState<Skill | null>(null)

  const load = useCallback(async () => {
    const r = await api<Listing>(BASE)
    if (r.ok) {
      setData(r.data)
      setError(null)
    } else setError(r.data.error || 'Could not load skills')
  }, [])

  useEffect(() => {
    void load()
    void api<{ items: Agent[] }>('/api/agent-lab/gb14/agents').then((r) => {
      if (r.ok) setAgents((r.data.items || []).map((a) => ({ id: a.id, name: a.name })))
    })
  }, [load])

  useEffect(() => {
    // webkitdirectory is not in React's input props; set it on the element.
    folderRef.current?.setAttribute('webkitdirectory', '')
    folderRef.current?.setAttribute('directory', '')
  }, [importOpen, mode])

  const q = query.trim().toLowerCase()
  const match = useCallback(
    (s: Skill) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
    [q],
  )
  const standard = useMemo(() => (data?.standard || []).filter(match), [data, match])
  const priv = useMemo(() => (data?.private || []).filter(match), [data, match])
  const offCount = useMemo(
    () => [...(data?.standard || []), ...(data?.private || [])].filter((s) => !s.enabled).length,
    [data],
  )

  async function onToggle(s: Skill, on: boolean) {
    setBusy(s.id)
    const r = await post('enable', { id: s.id, enabled: on })
    setBusy(null)
    if (!r.ok) return setError(r.data.error || 'Could not change the skill')
    setNotice(`${displayName(s.name)} is ${on ? 'on' : 'off'} from the next conversation.`)
    void load()
  }

  async function onUpdate(s: Skill) {
    setBusy(s.id)
    const r = await post<{ changed?: boolean }>('update', { id: s.id })
    setBusy(null)
    if (!r.ok) return setError(r.data.error || 'Could not update the skill')
    setNotice(r.data.changed ? `${displayName(s.name)} updated from GitHub.` : `${displayName(s.name)} is already up to date.`)
    void load()
  }

  async function confirmRemove() {
    if (!removeFor) return
    const s = removeFor
    setBusy(s.id)
    const r = await post('remove', { id: s.id })
    setBusy(null)
    setRemoveFor(null)
    if (!r.ok) return setError(r.data.error || 'Could not remove the skill')
    setNotice(`${displayName(s.name)} removed. New conversations no longer load it or its tools.`)
    void load()
  }

  async function saveAssign() {
    if (!assignFor) return
    const r = await post('assign', { id: assignFor.id, agents: assignValue })
    if (!r.ok) return setError(r.data.error || 'Could not save')
    setNotice(`${displayName(assignFor.name)}: ${agentsLabel(assignValue, agents)}.`)
    setAssignFor(null)
    void load()
  }

  function resetImport() {
    setUrl('')
    setFiles([])
    setImportAgents(['*'])
    setImportError(null)
    setSimilar(null)
    setRenames({})
  }

  async function submitImport(opts: { acknowledge?: boolean; useRenames?: boolean } = {}) {
    setImporting(true)
    setImportError(null)
    const rn = opts.useRenames ? renames : {}
    let r: Awaited<ReturnType<typeof api<{ needs_confirmation?: boolean; similar?: Similar[]; skill?: Skill }>>>
    if (mode === 'github') {
      r = await post('import', { kind: 'github', url: url.trim(), agents: importAgents, renames: rn, acknowledge: Boolean(opts.acknowledge) })
    } else {
      const fd = new FormData()
      fd.set('mode', mode)
      for (const f of files) {
        fd.append('files', f)
        fd.append('paths', (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
      }
      fd.set('agents', JSON.stringify(importAgents))
      fd.set('renames', JSON.stringify(rn))
      fd.set('acknowledge', String(Boolean(opts.acknowledge)))
      r = await api('/api/agent-lab/skills/import', { method: 'POST', body: fd })
    }
    setImporting(false)
    if (r.status === 409 && r.data.needs_confirmation && r.data.similar) {
      setSimilar(r.data.similar)
      setRenames(Object.fromEntries(r.data.similar.map((s) => [s.skill, s.suggested])))
      return
    }
    if (!r.ok) return setImportError(r.data.error || 'Import failed')
    setImportOpen(false)
    resetImport()
    setNotice(`${displayName(r.data.skill?.name || 'Skill')} imported as a private skill. It loads in new conversations for ${agentsLabel(r.data.skill?.agents, agents)}.`)
    void load()
  }

  const canSubmit = mode === 'github' ? /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(url.trim()) : files.length > 0

  return (
    <div className="flex flex-col gap-6">
      <KpiGrid cols={4}>
        <Kpi label="Included" value={data ? data.standard.length : '—'} icon={Sparkles} loading={!data && !error} sub="Maintained by Transovo" />
        <Kpi label="Private" value={data ? data.private.length : '—'} icon={Lock} loading={!data && !error} sub="Only in your workspace" />
        <Kpi label="Add tools" value={data ? data.private.filter((s) => s.mcp).length : '—'} icon={Plug} sub="Private skills with their own tools" />
        <Kpi label="Turned off" value={data ? offCount : '—'} icon={ShieldCheck} tone={offCount ? 'warning' : 'neutral'} sub="Switch them back on any time" />
      </KpiGrid>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        The agent reads a skill only when a task needs it. Imported skills stay private to your workspace, load only for the agents you
        pick, and their hooks and commands are never loaded.
      </p>

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}{' '}
          <Button variant="custom" type="button" className="underline" onClick={() => void load()}>
            Try again
          </Button>
        </p>
      ) : null}
      {notice ? (
        <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-foreground">
          <span>{notice}</span>
          <Button variant="custom" type="button" className="shrink-0 text-xs underline" onClick={() => setNotice(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xl">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search skills"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-8"
            aria-label="Search skills"
          />
        </div>
        <Button
          type="button"
          onClick={() => {
            resetImport()
            setImportOpen(true)
          }}
        >
          <Download className="size-4" />
          Import skill
        </Button>
      </div>

      <section className="flex flex-col gap-3" aria-label="Included with Transovo">
        <h2 className="text-section-title font-semibold">Included with Transovo</h2>
        {!data && !error ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : standard.length === 0 ? (
          <p className="text-sm text-muted-foreground">No skills match.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {(showAll || q ? standard : standard.slice(0, STANDARD_PREVIEW)).map((s) => (
              <SkillCard key={s.id} skill={s} agents={agents} busy={busy === s.id} onToggle={onToggle} />
            ))}
          </ul>
        )}
        {!q && !showAll && standard.length > STANDARD_PREVIEW ? (
          <div className="flex justify-center">
            <Button type="button" variant="outline" onClick={() => setShowAll(true)}>
              Show all {standard.length} included skills
            </Button>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3" aria-label="My private skills">
        <h2 className="text-section-title font-semibold">My private skills</h2>
        {!data && !error ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : priv.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">
            {q ? 'No private skills match.' : 'No private skills yet. Import one from GitHub or a ZIP, or ask an agent to turn something it just did into a skill.'}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {priv.map((s) => (
              <SkillCard
                key={s.id}
                skill={s}
                agents={agents}
                busy={busy === s.id}
                onToggle={onToggle}
                onAssign={(x) => {
                  setAssignValue(x.agents?.length ? x.agents : ['*'])
                  setAssignFor(x)
                }}
                onUpdate={onUpdate}
                onRemove={setRemoveFor}
              />
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (!open && !importing) {
            setImportOpen(false)
            resetImport()
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import skill</DialogTitle>
            <DialogDescription>
              Any Claude / Agent Skills folder works as is: a SKILL.md with a name and description, plus its scripts, references and
              assets. It stays private to your workspace.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (similar) void submitImport({ useRenames: true })
              else void submitImport()
            }}
          >
            <div role="tablist" aria-label="Import from" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['github', 'GitHub link'],
                  ['zip', 'ZIP file'],
                  ['folder', 'Folder'],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  type="button"
                  role="tab"
                  size="sm"
                  aria-selected={mode === id}
                  variant={mode === id ? 'default' : 'outline'}
                  disabled={importing || Boolean(similar)}
                  onClick={() => {
                    setMode(id)
                    setFiles([])
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            {mode === 'github' ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="skill-github">Repository link</Label>
                <Input
                  id="skill-github"
                  placeholder="https://github.com/owner/repo"
                  value={url}
                  disabled={Boolean(similar)}
                  onChange={(e) => setUrl(e.target.value)}
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">A whole repo, or a folder in it (…/tree/main/skills/name). Public repos only.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="skill-file">{mode === 'zip' ? 'ZIP file' : 'Skill folder'}</Label>
                <input
                  id="skill-file"
                  ref={mode === 'folder' ? folderRef : undefined}
                  key={mode}
                  type="file"
                  accept={mode === 'zip' ? '.zip,application/zip' : undefined}
                  multiple={mode === 'folder'}
                  disabled={Boolean(similar)}
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  className="text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5 file:text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  {files.length ? `${files.length} file${files.length === 1 ? '' : 's'} selected · ` : ''}40 MB max.
                </p>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label>Which agents get it</Label>
              <AgentPicker agents={agents} value={importAgents} onChange={setImportAgents} />
            </div>
            {similar ? (
              <div className="flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                <p className="flex items-start gap-2 text-sm">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  These names are close to skills you already have, which can make the agent pick the wrong one. Use the suggested name,
                  type another, or keep the original.
                </p>
                {similar.map((s) => (
                  <div key={s.skill} className="flex flex-col gap-1.5">
                    <Label htmlFor={`rename-${s.skill}`}>
                      {s.name} <span className="font-normal text-muted-foreground">· close to {s.close_to.map((c) => `${c.name} (${c.why})`).join(', ')}</span>
                    </Label>
                    <Input
                      id={`rename-${s.skill}`}
                      value={renames[s.skill] || ''}
                      onChange={(e) => setRenames((prev) => ({ ...prev, [s.skill]: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') }))}
                    />
                  </div>
                ))}
              </div>
            ) : null}
            {importError ? <p className="text-sm text-destructive">{importError}</p> : null}
            <DialogFooter>
              {similar ? (
                <Button type="button" variant="outline" disabled={importing} onClick={() => void submitImport({ acknowledge: true })}>
                  Keep original names
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled={importing} onClick={() => setImportOpen(false)}>
                  Cancel
                </Button>
              )}
              <Button type="submit" disabled={importing || !canSubmit || (importAgents.length === 0)}>
                <Upload className="size-4" />
                {importing ? 'Importing…' : similar ? 'Use these names' : 'Import'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={assignFor !== null} onOpenChange={(open) => !open && setAssignFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Agents for {assignFor ? displayName(assignFor.name) : ''}</DialogTitle>
            <DialogDescription>Only these agents load the skill, from their next conversation.</DialogDescription>
          </DialogHeader>
          <AgentPicker agents={agents} value={assignValue} onChange={setAssignValue} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignFor(null)}>
              Cancel
            </Button>
            <Button type="button" disabled={assignValue.length === 0} onClick={() => void saveAssign()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={removeFor !== null} onOpenChange={(open) => !open && setRemoveFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove {removeFor ? displayName(removeFor.name) : ''}?</DialogTitle>
            <DialogDescription>
              New conversations stop loading it{removeFor?.mcp ? ' and its tools' : ''}. Chats already open keep what they loaded.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemoveFor(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={Boolean(busy)} onClick={() => void confirmRemove()}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
