'use client'

/**
 * Your agent page: the customer's one regular agent — its profile (who it is), its curated memory
 * (what it remembers) and the changes it suggests. Everything here reads and writes the same files the
 * agent itself reads at the start of every conversation, through /api/agent-lab/your-agent (the launcher's
 * soul routes; the token never reaches the browser). The Business Brain is a different store — company
 * facts, shared with the phone line — and stays on its own page, linked from the strip at the top.
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Archive, Bot, BookOpen, Check, Eye, FileText, Inbox, Pencil, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatWhen } from '@/lib/agent-lab/ops'
import type { BrainDoc } from '@/lib/agent-lab/team'
import { gbUrl } from '@/components/agent-lab/ops/gb14'
import { Panel, Segmented } from '@/components/agent-lab/ops/ops-kit'
import { OpsEmpty, OpsError, OpsLoading, OpsPage, Pill } from '@/components/agent-lab/ops/ops-ui'
import { usePolled } from '@/components/agent-lab/ops/use-ops-data'
import { useAgents } from './use-team'

type FileMeta = { name: string; size: number; updatedAt: string }
type SoulFile = { customer: string; file: string; content: string; size: number; updatedAt: string }
type MemoryIndex = { customer: string; core: { content: string; size: number; updatedAt: string } | null; people: FileMeta[]; topics: FileMeta[]; log: FileMeta[] }
type Proposal = { id: string; at: string; section: string; proposed_text: string; reason: string; status: string; decidedAt?: string; appliedText?: string; edited?: boolean }
type Boot = { chatId: string; profile: SoulFile; memory: MemoryIndex; proposals: Proposal[] }

const PROFILE_SECTIONS: { heading: string; hint: string }[] = [
  { heading: 'Who I am', hint: 'The agent’s role in your business, in your words — one or two short paragraphs.' },
  { heading: 'How I talk', hint: 'How it should sound: to customers, and to you. (Your business’s public voice lives in the Business Brain — this is your agent’s own voice.)' },
  { heading: 'What I do for you', hint: 'The jobs this agent owns, what good looks like, and what to prioritise when things compete.' },
  { heading: 'How I make decisions', hint: 'Ask first or just do it, when to check in, how bold to be. Hard limits live in Permissions and Rules — this is preference.' },
  { heading: 'Always / never (preferences)', hint: 'Soft always/never preferences in plain words. Enforceable rules belong in Rules — this section is guidance.' },
  { heading: 'Anything else', hint: 'Anything else you want your agent to know about how it should be.' },
]
const MEMORY_HINTS: Record<string, string> = {
  'About the owner': 'Who you are, how you like to work, your hours, your pet peeves.',
  People: 'The key people in your world — one line each. Detail lives in the people files below.',
  Preferences: 'How you want things done: formats, tools, habits.',
  Decisions: 'Decisions already made, dated, with the why — so they are not re-argued.',
  'Commitments & open loops': 'Who owes what to whom, and the deadlines that matter.',
  Lessons: 'What went wrong before. Never repeat it.',
  'Saved notes': 'Notes saved before memory became a document.',
}

const when = (s: string | null | undefined) => formatWhen(s ? s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : s)
const bytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`)

/** Split a markdown document into its title line and its `## ` sections, in order. */
function parseSections(md: string): { title: string; sections: { heading: string; body: string }[] } {
  const lines = (md ?? '').split('\n')
  let title = ''
  const sections: { heading: string; body: string[] }[] = []
  let current: { heading: string; body: string[] } | null = null
  for (const line of lines) {
    if (line.startsWith('## ')) {
      current = { heading: line.slice(3).trim(), body: [] }
      sections.push(current)
    } else if (current) current.body.push(line)
    else if (line.startsWith('# ')) title = line.slice(2).trim()
  }
  return { title, sections: sections.map((s) => ({ heading: s.heading, body: s.body.join('\n').trim() })) }
}

function buildDoc(title: string, sections: { heading: string; body: string }[]): string {
  return `# ${title}\n\n${sections.map((s) => `## ${s.heading}\n${s.body.trim()}\n`).join('\n')}`
}

async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}
const put = <T = unknown>(body: unknown) => api<T>('/api/agent-lab/your-agent', { method: 'PUT', body: JSON.stringify(body) })
const post = <T = unknown>(body: unknown) => api<T>('/api/agent-lab/your-agent', { method: 'POST', body: JSON.stringify(body) })

export function YourAgentPage() {
  const [boot, setBoot] = useState<Boot | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [noChat, setNoChat] = useState(false)
  const [tab, setTab] = useState<'profile' | 'memory' | 'suggestions'>('profile')
  const [rev, setRev] = useState(0)

  const load = async () => {
    try {
      const data = await api<Boot>('/api/agent-lab/your-agent')
      setBoot(data)
      setNoChat(false)
      setLoadError(null)
      setRev((r) => r + 1)
    } catch (err) {
      if (err instanceof Error && err.message === 'No agent chat yet') setNoChat(true)
      else setLoadError(err instanceof Error ? err.message : 'Could not load your agent')
    }
  }
  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pending = useMemo(() => (boot?.proposals ?? []).filter((p) => p.status === 'pending'), [boot])

  return (
    <OpsPage
      icon={Bot}
      title="Your agent"
      description="Who your agent is, what it remembers, and the changes it suggests. This is your one agent — everything here is read by it at the start of every conversation."
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-border bg-card px-5 py-3 text-sm text-muted-foreground">
        <span>
          <strong className="font-semibold text-foreground">Profile</strong> = who your agent is ·{' '}
          <strong className="font-semibold text-foreground">Memory</strong> = what it remembers ·{' '}
          <strong className="font-semibold text-foreground">Business Brain</strong> = what your business is (shared with your phone line)
        </span>
        <span className="ml-auto flex gap-2">
          <Link href="/app/agent-lab/brain" className="font-medium text-primary hover:underline">
            Business brain
          </Link>
          <Link href="/app/agent-lab/rules" className="font-medium text-primary hover:underline">
            Rules
          </Link>
        </span>
      </div>

      {noChat ? (
        <OpsEmpty
          icon={Bot}
          title="You don’t have an agent chat yet"
          description="Your agent’s profile and memory live with its chats. Start a conversation first — your profile will be set up for you, and you can shape it here as soon as the first chat exists."
          action={
            <Link href="/app/agent-lab" className="inline-flex">
              <Button>
                <Sparkles className="size-4" /> Start a chat with your agent
              </Button>
            </Link>
          }
        />
      ) : loadError ? (
        <OpsError message={loadError} onRetry={() => void load()} />
      ) : !boot ? (
        <OpsLoading rows={4} />
      ) : (
        <>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: 'profile' as const, label: 'Agent profile' },
              { value: 'memory' as const, label: 'Memory' },
              { value: 'suggestions' as const, label: 'Suggested changes', count: pending.length },
            ]}
          />
          {tab === 'profile' ? <ProfilePanel key={`p-${rev}`} boot={boot} reload={load} /> : null}
          {tab === 'memory' ? <MemoryPanel key={`m-${rev}`} boot={boot} reload={load} /> : null}
          {tab === 'suggestions' ? <ProposalsPanel key={`s-${rev}`} boot={boot} reload={load} /> : null}
        </>
      )}
    </OpsPage>
  )
}

/* ---------------------------------- profile ---------------------------------- */

function ProfilePanel({ boot, reload }: { boot: Boot; reload: () => Promise<void> }) {
  const brain = usePolled<BrainDoc>(gbUrl('brain'))
  const agents = useAgents()
  const parsed = useMemo(() => parseSections(boot.profile.content), [boot.profile.content])
  const isSkeleton = boot.profile.content.includes('<Agent name>') || boot.profile.content.includes('<name>')
  const savedName = /^Name:\s*(.+)$/m.exec(boot.profile.content)?.[1]?.trim() ?? ''

  const brainValue = (key: string) => brain.data?.items?.find((i) => i.section === key)?.text?.trim() ?? ''
  const agentName = agents.data?.items?.find((a) => a.id !== 'admin' && a.is_default)?.name ?? agents.data?.items?.find((a) => a.id !== 'admin')?.name ?? ''

  const [name, setName] = useState(isSkeleton ? agentName || savedName.replace(/[<>]/g, '') : savedName)
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const s of PROFILE_SECTIONS) out[s.heading] = parsed.sections.find((x) => x.heading === s.heading)?.body ?? ''
    return out
  })
  const [prefilled, setPrefilled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [draftChat, setDraftChat] = useState<string | null>(null)

  // First run on the untouched skeleton: prefill name/business from the Business Brain the app already
  // loads, as an editable suggestion — never saved behind the customer's back.
  useEffect(() => {
    if (!isSkeleton || prefilled || !brain.data) return
    const business = brainValue('business_name')
    const what = brainValue('what_we_do')
    const voice = brainValue('brand_voice')
    setFields((f) => ({
      ...f,
      'Who I am':
        f['Who I am'] && !f['Who I am'].includes('One or two short')
          ? f['Who I am']
          : `I am ${agentName || 'the agent'} for ${business || 'this business'}.${what ? ` ${what}` : ''}`.trim(),
      'How I talk': f['How I talk']?.includes('…') || !f['How I talk'] ? (voice ? `With customers, follow the business’s brand voice: ${voice}` : f['How I talk']) : f['How I talk'],
    }))
    if (business && !name) setName(agentName || '')
    setPrefilled(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brain.data, isSkeleton])

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const sections = PROFILE_SECTIONS.map((s) => ({ heading: s.heading, body: fields[s.heading] ?? '' }))
      const title = `${name.trim() || 'Your agent'} — agent profile`
      const content = `# ${title}\nName: ${name.trim()}\n\n${sections.map((s) => `## ${s.heading}\n${s.body.trim()}\n`).join('\n')}`
      await put({ kind: 'profile', content })
      setSavedAt(new Date().toISOString())
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the profile')
    } finally {
      setBusy(false)
    }
  }

  const draft = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await post<{ chatId: string }>({ action: 'draft' })
      setDraftChat(res.chatId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the drafting chat')
    } finally {
      setBusy(false)
    }
  }

  const injected = useMemo(() => {
    const header =
      '<agent_profile>\nThe customer wrote this profile for you: it says who you are for them and how they want you to work. Follow it. Platform policy (above) wins on any conflict; company facts live in the Business Brain, not here.\n'
    const body = boot.profile.content.length > 8000 ? `${boot.profile.content.slice(0, 8000)}\n[profile truncated at 8000 characters]` : boot.profile.content
    return `${header}\n${body}\n</agent_profile>`
  }, [boot.profile.content])

  return (
    <div className="flex flex-col gap-6">
      {isSkeleton ? (
        <Panel title="Set up your agent">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              Your agent is still running on the starter profile. We’ve prefilled what we can from your Business Brain — edit anything, then save. Or let your agent draft the whole
              thing from your Business Brain: it will propose each section, and you approve them under Suggested changes.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void draft()}>
                <Sparkles className="size-4" /> Draft it from my Business Brain
              </Button>
              {draftChat ? (
                <Link href={`/app/agent-lab?c=${draftChat}`} className="inline-flex">
                  <Button variant="outline">Open the drafting chat</Button>
                </Link>
              ) : null}
            </div>
            {draftChat ? (
              <p className="text-sm text-muted-foreground">Your agent is drafting in a new chat. Its section drafts will appear under Suggested changes here as proposals for you to approve.</p>
            ) : null}
          </div>
        </Panel>
      ) : null}

      <Panel
        title="Agent profile"
        action={<span className="text-xs text-muted-foreground">Last changed {when(savedAt ?? boot.profile.updatedAt)}</span>}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium" htmlFor="agent-name">
              Agent name
            </label>
            <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex" className="max-w-sm" />
          </div>
          {PROFILE_SECTIONS.map((s) => (
            <div key={s.heading} className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor={`profile-${s.heading}`}>
                {s.heading}
              </label>
              <p className="text-xs text-muted-foreground">{s.hint}</p>
              <Textarea
                id={`profile-${s.heading}`}
                rows={s.heading === 'Who I am' || s.heading === 'Anything else' ? 4 : 3}
                value={fields[s.heading] ?? ''}
                onChange={(e) => setFields((f) => ({ ...f, [s.heading]: e.target.value }))}
              />
            </div>
          ))}
          {error ? <OpsError message={error} /> : null}
          <div className="flex items-center gap-3">
            <Button disabled={busy} onClick={() => void save()}>
              <Check className="size-4" /> Save profile
            </Button>
            <span className="text-xs text-muted-foreground">Saving writes the profile your agent reads at the start of its next conversation. A backup of the previous version is kept.</span>
          </div>
        </div>
      </Panel>

      <Panel title="As your agent sees it">
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Eye className="size-3.5" /> This is the exact block added to every conversation, word for word{boot.profile.content.length > 8000 ? ' — including the note where it is cut at 8,000 characters' : ''}.
          </p>
          <pre className="max-h-96 overflow-auto rounded-control border border-border bg-muted/40 p-4 text-xs whitespace-pre-wrap">{injected}</pre>
        </div>
      </Panel>
    </div>
  )
}

/* ---------------------------------- memory ---------------------------------- */

function MemoryPanel({ boot, reload }: { boot: Boot; reload: () => Promise<void> }) {
  const core = boot.memory.core
  const parsed = useMemo(() => parseSections(core?.content ?? ''), [core?.content])
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const s of parsed.sections) out[s.heading] = s.body
    return out
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openFile, setOpenFile] = useState<{ kind: 'people' | 'topics' | 'log'; name: string; content: string; updatedAt: string } | null>(null)
  const [fileText, setFileText] = useState('')
  const [confirmArchive, setConfirmArchive] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<'people' | 'topics'>('people')

  const saveCore = async () => {
    setBusy(true)
    setError(null)
    try {
      const sections = parsed.sections.map((s) => ({ heading: s.heading, body: fields[s.heading] ?? s.body }))
      await put({ kind: 'core', content: buildDoc(parsed.title || 'What I remember', sections) })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save memory')
    } finally {
      setBusy(false)
    }
  }

  const open = async (kind: 'people' | 'topics' | 'log', name: string) => {
    setError(null)
    try {
      const res = await api<{ file: SoulFile }>(`/api/agent-lab/your-agent?file=${kind}/${encodeURIComponent(name)}`)
      setOpenFile({ kind, name, content: res.file.content, updatedAt: res.file.updatedAt })
      setFileText(res.file.content)
      setConfirmArchive(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that file')
    }
  }

  const saveFile = async () => {
    if (!openFile || openFile.kind === 'log') return
    setBusy(true)
    setError(null)
    try {
      await put({ kind: openFile.kind, name: openFile.name, content: fileText })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that file')
    } finally {
      setBusy(false)
    }
  }

  const archiveFile = async () => {
    if (!openFile || openFile.kind === 'log') return
    setBusy(true)
    setError(null)
    try {
      await post({ action: 'archive', kind: openFile.kind, name: openFile.name })
      setOpenFile(null)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not archive that file')
    } finally {
      setBusy(false)
    }
  }

  const createFile = async () => {
    const slug = newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    if (!slug) return
    setBusy(true)
    setError(null)
    try {
      await put({ kind: newKind, name: slug, content: `# ${newName.trim()}\n\n` })
      setNewName('')
      await reload()
      await open(newKind, slug)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create that file')
    } finally {
      setBusy(false)
    }
  }

  const fileList = (kind: 'people' | 'topics' | 'log', files: FileMeta[]) => (
    <div className="flex flex-col gap-1.5">
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">None yet.</p>
      ) : (
        files.map((f) => (
          <Button variant="custom"
            key={f.name}
            type="button"
            onClick={() => void open(kind, f.name)}
            className={`flex items-center gap-2 rounded-control border px-3 py-2 text-left text-sm transition-colors ${openFile?.kind === kind && openFile?.name === f.name ? 'border-primary/40 bg-accent' : 'border-border hover:border-primary/20'}`}
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {bytes(f.size)} · {when(f.updatedAt)}
            </span>
          </Button>
        ))
      )}
    </div>
  )

  return (
    <div className="flex flex-col gap-6">
      <Panel title="What your agent remembers" action={core ? <span className="text-xs text-muted-foreground">Last changed {when(core.updatedAt)}</span> : undefined}>
        <div className="flex flex-col gap-5">
          <p className="text-sm text-muted-foreground">This document is read at the start of every conversation. Edit any section — your changes are live in the agent’s next conversation. Detail lives in the people and topic files below; the work log is the agent’s day-by-day record.</p>
          {parsed.sections.map((s) => (
            <div key={s.heading} className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor={`memory-${s.heading}`}>
                {s.heading}
              </label>
              {MEMORY_HINTS[s.heading] ? <p className="text-xs text-muted-foreground">{MEMORY_HINTS[s.heading]}</p> : null}
              <Textarea id={`memory-${s.heading}`} rows={3} value={fields[s.heading] ?? ''} onChange={(e) => setFields((f) => ({ ...f, [s.heading]: e.target.value }))} />
            </div>
          ))}
          {error ? <OpsError message={error} /> : null}
          <div>
            <Button disabled={busy} onClick={() => void saveCore()}>
              <Check className="size-4" /> Save memory
            </Button>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel title="People files">{fileList('people', boot.memory.people)}</Panel>
        <Panel title="Topic files">{fileList('topics', boot.memory.topics)}</Panel>
      </div>

      <Panel title="Add a file">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium" htmlFor="new-file-kind">
              Kind
            </label>
            <Segmented value={newKind} onChange={setNewKind} options={[{ value: 'people' as const, label: 'Person' }, { value: 'topics' as const, label: 'Topic' }]} />
          </div>
          <div className="flex min-w-56 flex-1 flex-col gap-1.5">
            <label className="text-sm font-medium" htmlFor="new-file-name">
              Name
            </label>
            <Input id="new-file-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={newKind === 'people' ? 'e.g. Maria Lopez' : 'e.g. Pricing 2027'} />
          </div>
          <Button disabled={busy || !newName.trim()} onClick={() => void createFile()}>
            Create file
          </Button>
        </div>
      </Panel>

      {openFile ? (
        <Panel
          title={`${openFile.kind === 'log' ? 'Work log' : openFile.kind === 'people' ? 'Person' : 'Topic'}: ${openFile.name}`}
          action={<span className="text-xs text-muted-foreground">Updated {when(openFile.updatedAt)}</span>}
        >
          <div className="flex flex-col gap-3">
            {openFile.kind === 'log' ? (
              <pre className="max-h-96 overflow-auto rounded-control border border-border bg-muted/40 p-4 text-xs whitespace-pre-wrap">{openFile.content}</pre>
            ) : (
              <>
                <Textarea rows={10} value={fileText} onChange={(e) => setFileText(e.target.value)} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={busy} onClick={() => void saveFile()}>
                    <Check className="size-4" /> Save file
                  </Button>
                  {confirmArchive === openFile.name ? (
                    <Button variant="destructive" disabled={busy} onClick={() => void archiveFile()}>
                      <Archive className="size-4" /> Confirm archive
                    </Button>
                  ) : (
                    <Button variant="outline" disabled={busy} onClick={() => setConfirmArchive(openFile.name)}>
                      <Archive className="size-4" /> Archive
                    </Button>
                  )}
                  <span className="text-xs text-muted-foreground">Archiving moves the file out of the agent’s memory. It is kept on record, never deleted.</span>
                </div>
              </>
            )}
          </div>
        </Panel>
      ) : null}

      <Panel title="Work log (read-only)">{fileList('log', boot.memory.log)}</Panel>
    </div>
  )
}

/* --------------------------------- proposals --------------------------------- */

function ProposalsPanel({ boot, reload }: { boot: Boot; reload: () => Promise<void> }) {
  const pending = boot.proposals.filter((p) => p.status === 'pending')
  const decided = boot.proposals.filter((p) => p.status !== 'pending')
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const decide = async (p: Proposal, action: 'approve' | 'dismiss', withEdit: boolean) => {
    setBusy(p.id)
    setError(null)
    try {
      await post({ action, proposalId: p.id, ...(action === 'approve' && withEdit ? { text: edits[p.id] ?? p.proposed_text } : {}) })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record that decision')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <OpsError message={error} /> : null}
      {pending.length === 0 ? (
        <OpsEmpty
          icon={Inbox}
          title="No suggested changes right now"
          description="When your agent learns a lasting preference — how you like updates, what to always check first — it suggests adding it to your profile here instead of changing it on its own. Nothing about who your agent is ever changes without your approval."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {pending.map((p) => (
            <Panel key={p.id} title={`Suggested change · ${p.section}`} action={<span className="text-xs text-muted-foreground">{when(p.at)}</span>}>
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Why:</span> {p.reason}
                </p>
                {editing === p.id ? (
                  <Textarea rows={5} value={edits[p.id] ?? p.proposed_text} onChange={(e) => setEdits((x) => ({ ...x, [p.id]: e.target.value }))} />
                ) : (
                  <pre className="rounded-control border border-border bg-muted/40 p-4 text-sm whitespace-pre-wrap">{p.proposed_text}</pre>
                )}
                <div className="flex flex-wrap gap-2">
                  {editing === p.id ? (
                    <>
                      <Button disabled={busy === p.id} onClick={() => void decide(p, 'approve', true)}>
                        <Check className="size-4" /> Approve edited text
                      </Button>
                      <Button variant="ghost" disabled={busy === p.id} onClick={() => setEditing(null)}>
                        Cancel edit
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button disabled={busy === p.id} onClick={() => void decide(p, 'approve', false)}>
                        <Check className="size-4" /> Approve
                      </Button>
                      <Button
                        variant="outline"
                        disabled={busy === p.id}
                        onClick={() => {
                          setEdits((x) => ({ ...x, [p.id]: p.proposed_text }))
                          setEditing(p.id)
                        }}
                      >
                        <Pencil className="size-4" /> Edit, then approve
                      </Button>
                      <Button variant="ghost" disabled={busy === p.id} onClick={() => void decide(p, 'dismiss', false)}>
                        <X className="size-4" /> Dismiss
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {decided.length ? (
        <Panel title="Decided">
          <div className="flex flex-col gap-3">
            {decided.map((p) => (
              <div key={p.id} className="flex items-start gap-3 text-sm">
                <Pill tone={p.status === 'approved' ? 'success' : 'neutral'}>{p.status === 'approved' ? 'Approved' : 'Dismissed'}</Pill>
                <div className="min-w-0">
                  <p className="font-medium">
                    {p.section} <span className="font-normal text-muted-foreground">· {when(p.decidedAt ?? p.at)}{p.edited ? ' · edited before approving' : ''}</span>
                  </p>
                  <p className="line-clamp-2 text-muted-foreground">{p.appliedText ?? p.proposed_text}</p>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <BookOpen className="size-3.5" /> Your agent can also suggest memory updates in chat, and it keeps its own memory current as it works — everything it remembers is on the Memory tab, where you can edit or remove any of it.
      </p>
    </div>
  )
}
