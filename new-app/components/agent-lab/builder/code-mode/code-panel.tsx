'use client'

/**
 * Builder Code mode (Tony t2392u/t2393u, advanced, off by default): file tree, viewer/editor, the agent's live edits, and per-turn
 * change history with Cursor-style restore. Self-contained and driven by props so it can be reused later; today only the Builder
 * mounts it. Live view = the harness's own edit tool calls as they stream; history/diffs = the harness's turn snapshots.
 */
import { ChevronDown, ChevronRight, FileCode, Folder, FolderOpen, History, Loader2, Pencil, RotateCcw, Save, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { buildTree, type ChangesState, type LiveEdit, type TreeNode } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'
import { DiffView } from './diff-view'
import { RedoNote, useRedo } from './redo'

export type CodeFile = { id: string; url: string; name: string; path: string }

export function CodePanel({
  chat, files, running, live, changes, refreshChanges, onChanged,
}: {
  chat: string
  files: CodeFile[] | null
  running: boolean
  live: LiveEdit[]
  changes: ChangesState | null
  refreshChanges: () => Promise<void>
  onChanged: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [orig, setOrig] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<'file' | 'history'>('file')
  const [reload, setReload] = useState(0)
  // Item 3 (project lock, typing never lost): unsaved hand edits are kept per file for the whole page session. A file the agent (or
  // anyone) changed on disk while the customer typed is never overwritten silently: `disk` holds the newer text and Save asks.
  const drafts = useRef(new Map<string, { text: string; base: string }>())
  const [disk, setDisk] = useState<string | null>(null)
  const byPath = useMemo(() => new Map((files ?? []).map((f) => [f.path, f])), [files])
  const tree = useMemo(() => buildTree((files ?? []).map((f) => f.path)), [files])
  const current = live.at(-1)
  const editingPath = running && current ? norm(current.path) : null

  // Follow the agent: while it works, the open file is the one it is editing (unless the customer is editing by hand).
  useEffect(() => {
    if (editingPath && !editing && byPath.has(editingPath)) setOpen(editingPath)
  }, [editingPath, editing, byPath])

  useEffect(() => {
    const f = open ? byPath.get(open) : null
    if (!f) return
    let alive = true
    fetch(f.url, { cache: 'no-store' })
      .then((r) => r.text())
      .then((t) => {
        if (!alive) return
        const dr = open ? drafts.current.get(open) : undefined
        if (dr) {
          setOrig(dr.base)
          setText(dr.text)
          setEditing(true)
          setDisk(t !== dr.base ? t : null)
          return
        }
        setText(t)
        setOrig(t)
        setDisk(null)
      })
      .catch(() => alive && setText('Could not open this file.'))
    return () => {
      alive = false
    }
  }, [open, byPath, live.length, reload])

  const save = async (overDisk = false) => {
    if (!open || (text === orig && !overDisk)) return setEditing(false)
    if (disk !== null && !overDisk) return setErr('This file changed while you were editing. Your text is kept: save it over the newer version, or discard yours.')
    setBusy(true)
    setErr(null)
    try {
      // compare-and-swap on the server: `old` must still be the whole file as it was (the version this text was based on)
      await codeAction(chat, 'edit', { path: open, edits: [{ old: overDisk && disk !== null ? disk : orig, new: text }], label: 'code editor' })
      drafts.current.delete(open)
      setOrig(text)
      setDisk(null)
      setEditing(false)
      onChanged()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (files === null) return <div className="p-4 text-sm text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading files…</div>
  return (
    <div className="flex h-full min-h-0" data-builder="code-mode">
      <div className="w-60 shrink-0 overflow-y-auto border-r border-border bg-background py-1 text-xs max-md:w-40">
        {tree.length ? tree.map((n) => <TreeItem key={n.path} node={n} open={open} hot={editingPath} onOpen={(p) => { setOpen(p); setTab('file'); setEditing(false) }} />) : <p className="p-3 text-muted-foreground">No files yet.</p>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 border-b border-border bg-background px-2 py-1 text-xs">
          <button type="button" className={cn('rounded px-2 py-1', tab === 'file' ? 'bg-muted font-medium' : 'text-muted-foreground')} onClick={() => setTab('file')}>{open ? open.replace(/^out\//, '') : 'File'}</button>
          <button type="button" className={cn('inline-flex items-center gap-1 rounded px-2 py-1', tab === 'history' ? 'bg-muted font-medium' : 'text-muted-foreground')} onClick={() => setTab('history')} data-code-tab="history">
            <History className="size-3" /> Changes by turn
          </button>
          {editingPath ? (
            <span className="ml-auto inline-flex items-center gap-1 text-primary" data-builder="agent-editing">
              <Loader2 className="size-3 animate-spin" /> Agent is editing {editingPath.replace(/^out\//, '')}
            </span>
          ) : null}
          {tab === 'file' && open && !editingPath ? (
            <span className="ml-auto flex gap-1">
              {editing ? (
                <>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => { if (open) drafts.current.delete(open); setText(disk ?? orig); setOrig(disk ?? orig); setDisk(null); setErr(null); setEditing(false) }}><X className="size-3.5" /> {disk !== null ? 'Discard mine' : 'Cancel'}</Button>
                  <Button size="sm" className="h-7" onClick={() => void save(disk !== null)} disabled={busy || running || (text === orig && disk === null)} title={running ? 'Saving waits until the agent finishes; your text is kept' : disk !== null ? 'Save your text over the newer version' : undefined} data-code-save>
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} {disk !== null ? 'Save mine anyway' : 'Save'}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditing(true)} disabled={running} data-code-edit><Pencil className="size-3.5" /> Edit</Button>
              )}
            </span>
          ) : null}
        </div>
        {err ? <p className="px-3 py-1 text-xs text-destructive">{err}</p> : null}
        {tab === 'file' && editing && (running || disk !== null) ? (
          <p className="border-b border-border bg-amber-50 px-3 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100" data-builder="edit-lock">
            {running ? 'The agent is working on this project. Your text is kept here; save it when it finishes.' : 'This file changed while you were editing. Your text is kept: save it over the newer version, or discard yours.'}
          </p>
        ) : null}
        {tab === 'file' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {editingPath && current?.new ? (
              <div className="max-h-48 overflow-auto border-b border-border bg-muted/40 p-2" data-builder="live-edit">
                <p className="pb-1 text-[11px] text-muted-foreground">Live edit (the exact change is listed under Changes by turn when the agent finishes)</p>
                {current.old ? <pre className="whitespace-pre-wrap bg-red-500/10 px-2 font-mono text-[11px] text-red-800 dark:text-red-300">{clip(current.old)}</pre> : null}
                <pre className="whitespace-pre-wrap bg-emerald-500/10 px-2 font-mono text-[11px] text-emerald-800 dark:text-emerald-300">{clip(current.new)}</pre>
              </div>
            ) : null}
            {editing ? (
              <textarea value={text} onChange={(e) => { setText(e.target.value); if (open) drafts.current.set(open, { text: e.target.value, base: orig }) }} spellCheck={false} className="min-h-0 flex-1 resize-none bg-background p-3 font-mono text-xs leading-relaxed outline-none" data-code-editor />
            ) : (
              <pre className="min-h-0 flex-1 overflow-auto bg-background p-3 font-mono text-xs leading-relaxed">{open ? text : 'Pick a file to read it.'}</pre>
            )}
          </div>
        ) : (
          <TurnHistory chat={chat} changes={changes} running={running} refresh={refreshChanges} onRestored={() => { setReload((r) => r + 1); onChanged() }} />
        )}
      </div>
    </div>
  )
}

const norm = (p: string) => p.replace(/^\/workspace\/jobs\/[^/]+\//, '').replace(/^\/opt\/agent\/workspace\/jobs\/[^/]+\//, '').replace(/^\.\//, '')
const clip = (s: string) => (s.length > 4000 ? `${s.slice(0, 4000)}\n…` : s)

function TreeItem({ node, open, hot, onOpen, depth = 0 }: { node: TreeNode; open: string | null; hot: string | null; onOpen: (p: string) => void; depth?: number }) {
  const [expanded, setExpanded] = useState(depth < 2)
  const pad = { paddingLeft: 8 + depth * 12 }
  if (node.children) {
    return (
      <div>
        <button type="button" style={pad} className="flex w-full items-center gap-1 py-1 pr-2 text-left hover:bg-muted" onClick={() => setExpanded((e) => !e)}>
          {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          {expanded ? <FolderOpen className="size-3.5 text-muted-foreground" /> : <Folder className="size-3.5 text-muted-foreground" />}
          <span className="truncate">{node.name}</span>
        </button>
        {expanded ? node.children.map((c) => <TreeItem key={c.path} node={c} open={open} hot={hot} onOpen={onOpen} depth={depth + 1} />) : null}
      </div>
    )
  }
  return (
    <button type="button" style={pad} onClick={() => onOpen(node.path)} title={node.path} className={cn('flex w-full items-center gap-1.5 py-1 pr-2 text-left hover:bg-muted', open === node.path && 'bg-muted font-medium')} data-file={node.path}>
      <FileCode className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">{node.name}</span>
      {hot === node.path ? <span className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-primary" aria-label="Agent is editing" /> : null}
    </button>
  )
}

/** Per-turn checkpoints: each agent turn's files with their diffs, and "Restore to before this turn" (code only). */
function TurnHistory({ chat, changes, running, refresh, onRestored }: { chat: string; changes: ChangesState | null; running: boolean; refresh: () => Promise<void>; onRestored: () => void }) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // Item 11: Redo after a restore; the files a saved-version restore would overwrite that hold the customer's own hand edits.
  const redo = useRedo(chat, () => {
    onRestored()
    void refresh()
  })
  const [check, setCheck] = useState<{ commit: string; files: string[]; handEdited: string[] } | null>(null)
  // LC9 (item 7): the turn restore warning names the files it changes (server dry run; checkpoint records only, seq >= TURN_SEQ)
  const [turnCheck, setTurnCheck] = useState<{ seq: number; files: string[]; handEdited: string[] } | null>(null)
  const askTurn = (seq: number) => {
    setConfirm(seq)
    setTurnCheck(null)
    if (seq < TURN_SEQ) return
    void codeAction<{ files?: string[]; handEdited?: string[] }>(chat, 'restore-turn', { seq, dryRun: true })
      .then((d) => setTurnCheck({ seq, files: d.files ?? [], handEdited: d.handEdited ?? [] }))
      .catch(() => setTurnCheck(null))
  }
  if (!changes) return <p className="p-4 text-xs text-muted-foreground"><Loader2 className="mr-1 inline size-3 animate-spin" />Loading…</p>
  const turns = [...changes.turns].reverse()
  const saved = [...(changes.saved ?? [])].reverse()
  if (!turns.length && !saved.length) return <p className="p-4 text-xs text-muted-foreground">Each agent turn&apos;s file changes show here once it edits the project.</p>
  const restoreSaved = async (app: string, commit: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await redo.track(`Restored ${app} to before that version.`, [], () => codeAction(chat, 'restore-commit', { app, commit }))
      setMsg('Restored. The preview refreshes in a moment.')
      onRestored()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setConfirm(null)
      setBusy(false)
      await refresh()
    }
  }
  const restore = async (seq: number) => {
    setBusy(true)
    setMsg(null)
    try {
      const later = changes.turns.filter((t) => t.seq >= seq).map((t) => ({ seq: t.seq, index: null, hunk: null }))
      const r = await redo.track('Restored the project to before that turn.', later, () => codeAction<{ ok?: boolean; failed?: string[] }>(chat, 'restore-turn', { seq }))
      setMsg(r.failed?.length ? `Restored, except: ${r.failed.join('; ')}` : 'Restored. The preview refreshes in a moment.')
      onRestored()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    } finally {
      setConfirm(null)
      setBusy(false)
      await refresh()
    }
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2 text-xs" data-builder="turn-history">
      {msg ? <p className="mb-2 rounded-md bg-muted px-2 py-1.5">{msg}</p> : null}
      <div className="mb-2 overflow-hidden rounded-md empty:hidden"><RedoNote r={redo} /></div>
      {turns.map((t) => (
        <div key={t.seq} className="mb-2 rounded-md border border-border bg-background" data-turn={t.turn}>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <span className="font-medium">{t.hand ? (t.label ?? 'Your edit') : `Turn ${t.turn ?? '?'}`}</span>
            <span className="text-muted-foreground">{t.files.length} file{t.files.length === 1 ? '' : 's'} · <span className="text-emerald-600">+{t.added ?? 0}</span> <span className="text-red-600">−{t.deleted ?? 0}</span></span>
            {t.hand ? null : (
              <Button size="sm" variant="ghost" className="ml-auto h-7" disabled={busy || running} onClick={() => askTurn(t.seq)} data-restore-turn={t.turn}>
                <RotateCcw className="size-3.5" /> Restore to before this
              </Button>
            )}
          </div>
          {confirm === t.seq ? (
            <div className="border-t border-border bg-amber-500/10 px-2 py-2">
              <p>Put the project&apos;s files back to how they were before this turn? This undoes this turn and every later one. Only code is restored: data saved in the app&apos;s database is not rolled back.</p>
              {turnCheck?.seq === t.seq ? <RestoreFiles files={turnCheck.files} handEdited={turnCheck.handEdited} /> : null}
              <div className="mt-2 flex gap-2">
                <Button size="sm" className="h-7" disabled={busy} onClick={() => void restore(t.seq)} data-restore-confirm>{busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Restore</Button>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            </div>
          ) : null}
          <ul className="border-t border-border">
            {t.files.map((f, i) => {
              const k = `${t.seq}:${i}`
              return (
                <li key={k}>
                  <button type="button" className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-muted" onClick={() => setOpenKey((o) => (o === k ? null : k))}>
                    {openKey === k ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                    <span className="truncate">{(f.display || f.path).replace(/^out\//, '')}</span>
                    <span className="text-emerald-600">+{f.added ?? 0}</span>
                    <span className="text-red-600">−{f.deleted ?? 0}</span>
                  </button>
                  {openKey === k ? <div className="px-2 pb-2"><DiffView chat={chat} seq={t.seq} index={i} state={changes} /></div> : null}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {saved.length ? (
        <>
          <p className="mb-1 mt-3 px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Earlier saved versions</p>
          {saved.map((v, vi) => (
            <div key={v.commit} className="mb-2 rounded-md border border-border bg-background" data-saved={v.commit.slice(0, 8)}>
              <div className="flex items-center gap-2 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate font-medium" title={v.message}>{v.message.replace(/^al:/, '')}</span>
                <span className="shrink-0 text-muted-foreground">{new Date(v.at * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                {!v.root ? (
                  <Button size="sm" variant="ghost" className="h-7" disabled={busy || running} onClick={() => {
                    setConfirm(-1 - vi)
                    setCheck(null)
                    void codeAction<{ files?: string[]; handEdited?: string[] }>(chat, 'restore-check', { app: v.app, commit: v.commit })
                      .then((d) => setCheck({ commit: v.commit, files: d.files ?? [], handEdited: d.handEdited ?? [] }))
                      .catch(() => setCheck(null))
                  }} data-restore-saved={v.commit.slice(0, 8)}>
                    <RotateCcw className="size-3.5" /> Restore to before this
                  </Button>
                ) : null}
              </div>
              {confirm === -1 - vi ? (
                <div className="border-t border-border bg-amber-500/10 px-2 py-2">
                  <p>Put {v.app} back to how it was before this version? Nothing is lost: the current files are saved as a version first. Only code is restored: data saved in the app&apos;s database is not rolled back.</p>
                  {check?.commit === v.commit ? <RestoreFiles files={check.files} handEdited={check.handEdited} /> : null}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" className="h-7" disabled={busy} onClick={() => void restoreSaved(v.app, v.commit)}>{busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Restore</Button>
                    <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>Cancel</Button>
                  </div>
                </div>
              ) : null}
              <ul className="border-t border-border">
                {v.files.map((f) => {
                  const k = `${v.commit}:${f.path}`
                  return (
                    <li key={k}>
                      <button type="button" className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-muted" onClick={() => setOpenKey((o) => (o === k ? null : k))}>
                        {openKey === k ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                        <span className="truncate">{f.path.replace(/^out\//, '')}</span>
                        <span className="text-emerald-600">+{f.added ?? 0}</span>
                        <span className="text-red-600">−{f.deleted ?? 0}</span>
                      </button>
                      {openKey === k ? <div className="px-2 pb-2"><DiffView chat={chat} commit={{ app: v.app, commit: v.commit, path: f.path }} /></div> : null}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </>
      ) : null}
    </div>
  )
}

const TURN_SEQ = 1_000_000_000   // launcher builder_lc LC9: per-turn records from the step checkpoints (they support a dry run)

/** LC9 (items 4 + 7): the files a restore changes, by name, and the customer's own hand edits among them. */
export function RestoreFiles({ files, handEdited }: { files: string[]; handEdited: string[] }) {
  const name = (f: string) => f.replace(/^out\//, '')
  const shown = files.slice(0, 8)
  return (
    <div className="mt-1" data-restore-files={files.length}>
      {files.length ? (
        <p className="text-muted-foreground">
          {files.length} file{files.length === 1 ? '' : 's'} will change: {shown.map(name).join(', ')}{files.length > shown.length ? `, and ${files.length - shown.length} more` : ''}
        </p>
      ) : <p className="text-muted-foreground">No files would change.</p>}
      {handEdited.length ? (
        <p className="mt-1 font-medium text-amber-700 dark:text-amber-400" data-restore-hand={handEdited.length}>
          This also takes back your own edits in: {handEdited.map(name).join(', ')}
        </p>
      ) : null}
    </div>
  )
}
