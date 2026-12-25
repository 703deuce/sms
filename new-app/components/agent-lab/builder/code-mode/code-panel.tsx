'use client'
import { HarborPulseDot } from '../harbor-ui'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/**
 * Builder Code mode (Tony t2392u/t2393u, advanced, off by default): file tree, viewer/editor, the agent's live edits, and per-turn
 * change history with Cursor-style restore. Self-contained and driven by props so it can be reused later; today only the Builder
 * mounts it. Live view = the harness's own edit tool calls as they stream; history/diffs = the harness's turn snapshots.
 */
import { Check, ChevronDown, ChevronRight, Copy, Download, ExternalLink, FileCode, FileJson, FilePlus2, FileText, Folder, FolderOpen, History, Image as ImageIcon, MessageSquarePlus, Pencil, RotateCcw, Save, Sparkles, Trash2, Undo2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { copyText } from '@/lib/copy'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { buildTree, type ChangesState, type LiveEdit, type TreeNode } from '@/lib/agent-lab/builder-code'
import { codeAction } from './api'
import { DiffView } from './diff-view'
import { RedoNote, useRedo } from './redo'

export type CodeFile = { id: string; url: string; name: string; path: string }

export function CodePanel({
  chat, files, running, live, changes, refreshChanges, onChanged, onAskAgent, explorer = false, bottomDock, mainOverride, sidePane, explorerFooter, editorDock, externalOpenFile, onOpenFileChange,
}: {
  chat: string
  explorer?: boolean
  /** Code screen only: rendered under the editor column, so the explorer keeps its full height. */
  bottomDock?: ReactNode
  /** Code screen only: replaces the editor column (Changes / Preview / GitHub) while the explorer stays on the left. */
  mainOverride?: ReactNode
  /** Code screen only: companion pane (Preview / Browser / Overview) rendered beside the code editor so the code stays visible. */
  sidePane?: ReactNode
  /** Code screen only: shown under the file tree in the explorer column. */
  explorerFooter?: ReactNode
  /** Code screen only: shown under the editor/preview and above the terminal dock. */
  editorDock?: ReactNode
  files: CodeFile[] | null
  running: boolean
  live: LiveEdit[]
  changes: ChangesState | null
  refreshChanges: () => Promise<void>
  onChanged: () => void
  onAskAgent?: (prompt: string) => void
  externalOpenFile?: string | null
  onOpenFileChange?: (path: string | null) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [openTabs, setOpenTabs] = useState<string[]>([])
  const [searchMode, setSearchMode] = useState<'name' | 'content'>('name')
  const [inlineBusy, setInlineBusy] = useState(false)
  const [pdfComment, setPdfComment] = useState('')
  const loadedTextCache = useRef<Map<string, string>>(new Map())

  const selectFile = (p: string) => {
    setOpen(p)
    setOpenTabs((prev) => (prev.includes(p) ? prev : [...prev.slice(-7), p]))
    setTab('file')
    setEditing(false)
    setRenaming(false)
    setConfirmDelete(false)
    onOpenFileChange?.(p)
  }

  const closeTab = (p: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((x) => x !== p)
      if (open === p) {
        const fallback = next.at(-1) ?? null
        setOpen(fallback)
        onOpenFileChange?.(fallback)
      }
      return next
    })
  }

  useEffect(() => {
    if (externalOpenFile && byPath.has(externalOpenFile)) {
      selectFile(externalOpenFile)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenFile])
  const [text, setText] = useState('')
  const [orig, setOrig] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<'file' | 'history'>('file')
  const [reload, setReload] = useState(0)
  const [copied, setCopied] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newPath, setNewPath] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameTo, setRenameTo] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [fileQuery, setFileQuery] = useState('')
  // Item 3 (project lock, typing never lost): unsaved hand edits are kept per file for the whole page session. A file the agent (or
  // anyone) changed on disk while the customer typed is never overwritten silently: `disk` holds the newer text and Save asks.
  const drafts = useRef(new Map<string, { text: string; base: string }>())
  const [disk, setDisk] = useState<string | null>(null)
  const byPath = useMemo(() => new Map((files ?? []).map((f) => [f.path, f])), [files])
  const tree = useMemo(() => {
    const paths = (files ?? []).map((f) => f.path)
    const q = explorer ? fileQuery.trim().toLowerCase() : ''
    if (!q) return buildTree(paths)
    if (searchMode === 'content') {
      return buildTree(paths.filter((x) => {
        const cached = loadedTextCache.current.get(x)
        return x.toLowerCase().includes(q) || (cached ? cached.toLowerCase().includes(q) : false)
      }))
    }
    return buildTree(paths.filter((x) => x.toLowerCase().includes(q)))
  }, [files, explorer, fileQuery, searchMode])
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

  const copyOpenFile = async () => {
    if (!open) return
    if (await copyText(text, { success: 'File copied' })) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
  }

  const downloadOpenFile = () => {
    if (!open) return
    const name = open.split('/').pop() || 'file.txt'
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  const defaultPrefix = useMemo(() => {
    const sample = open || files?.[0]?.path || 'out/app/src/'
    const parts = sample.split('/')
    return parts.length > 2 ? parts.slice(0, -1).join('/') + '/' : 'out/app/'
  }, [open, files])

  const createFile = async () => {
    const raw = newPath.trim().replace(/^\/+/, '')
    if (!raw || raw.includes('..')) return setErr('Enter a valid relative file path.')
    const fullPath = raw.startsWith('out/') ? raw : defaultPrefix + raw
    setBusy(true)
    setErr(null)
    try {
      await codeAction(chat, 'edit', { path: fullPath, edits: [{ old: '', new: '' }], label: 'create file' })
      setCreating(false)
      setNewPath('')
      onChanged()
      setOpen(fullPath)
      setEditing(true)
    } catch {
      if (onAskAgent) {
        onAskAgent(`Create a new file at ${fullPath} in the project.`)
        setCreating(false)
        setNewPath('')
      } else {
        setErr('Could not create file directly. Ask the builder in chat to create it.')
      }
    } finally {
      setBusy(false)
    }
  }

  const renameOpenFile = async () => {
    if (!open) return
    const raw = renameTo.trim().replace(/^\/+/, '')
    if (!raw || raw.includes('..') || raw === open) {
      setRenaming(false)
      return
    }
    const targetPath = raw.startsWith('out/') ? raw : open.split('/').slice(0, -1).concat(raw).join('/')
    if (onAskAgent) {
      onAskAgent(`Rename file ${open} to ${targetPath} and update any imports referencing it.`)
      setRenaming(false)
      setRenameTo('')
    } else {
      setErr('Ask the builder in chat to rename this file safely.')
    }
  }

  const deleteOpenFile = async () => {
    if (!open) return
    if (onAskAgent) {
      onAskAgent(`Delete file ${open} from the project and clean up any imports referencing it.`)
      setConfirmDelete(false)
      setOpen(null)
    } else {
      setErr('Ask the builder in chat to delete this file safely.')
    }
  }

  if (files === null && !bottomDock && mainOverride === undefined) return <div className="p-4 text-sm text-muted-foreground"><HarborPulseDot />Loading files…</div>
  return (
    <div className="flex h-full min-h-0" data-builder="code-mode" data-explorer={explorer ? "1" : undefined}>
      <div className={explorer ? "flex w-[7.25rem] shrink-0 flex-col sm:w-52 lg:w-60 border-r border-[#e6edf6] bg-[#fbfcfe] text-[12px] dark:border-border dark:bg-none dark:bg-background" : "flex w-60 shrink-0 flex-col border-r border-border bg-background text-xs max-md:w-40"}>
        <div className={explorer ? "flex h-8 items-center justify-between border-b border-[#e6edf6] bg-white px-2 py-1 sm:px-3 dark:border-border dark:bg-none" : "flex items-center justify-between border-b border-border px-2 py-1.5"}>
          {explorer ? <span className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">Explorer</span> : <span className="font-medium text-muted-foreground">Files</span>}
          <Button variant="ghost"
            type="button"
            disabled={running}
            onClick={() => { setCreating((v) => !v); setNewPath('') }}
            className="inline-flex h-6 min-h-0 min-w-0 shrink-0 items-center gap-1 rounded-lg border border-blue-200/70 bg-white/90 px-1.5 py-0 text-[11px] font-medium text-blue-700 shadow-[0_1px_2px_rgba(37,99,235,0.08)] hover:border-blue-300 hover:bg-blue-50 disabled:opacity-40 sm:rounded-full sm:px-2"
            title="New file"
            data-code-new-file
          >
            <FilePlus2 className="size-3 text-blue-600" /><span className="hidden sm:inline">New</span>
          </Button>
        </div>
        {creating ? (
          <form
            className="flex flex-col gap-1 border-b border-border bg-muted/30 p-2"
            onSubmit={(e) => { e.preventDefault(); void createFile() }}
          >
            <Input
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="e.g. src/notes.ts"
              className="h-7 w-full rounded border border-border bg-background px-1.5 text-[11px]"
              autoFocus
              data-code-new-path
            />
            <div className="flex gap-1">
              <Button type="submit" size="sm" className="h-6 flex-1 text-[11px]" disabled={busy || !newPath.trim()}>Create</Button>
              <Button type="button" size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </form>
        ) : null}
        {explorer ? (
          <div className="border-b border-[#e6edf6] px-2 py-1.5 sm:px-2.5 dark:border-border">
            <Input
              value={fileQuery}
              onChange={(e) => setFileQuery(e.target.value)}
              placeholder="Search files…"
              aria-label="Search files"
              data-testid="code-file-search"
              className="h-7 rounded-md border-[#e1e8f2] bg-white px-2 text-[11px] shadow-none focus-visible:border-blue-300 sm:px-2.5 sm:text-xs"
            />
            <div className="mt-1.5 hidden items-center gap-0.5 rounded-md border border-[#e6edf6] bg-[#f3f6fb] p-0.5 sm:flex">
              <Button type="button" size="xs" variant={searchMode === 'name' ? 'secondary' : 'ghost'} className={searchMode === 'name' ? 'h-5 flex-1 rounded-[5px] bg-white px-2 text-[10.5px] font-medium text-blue-700 shadow-[0_1px_2px_rgba(37,99,235,0.10)] hover:bg-white' : 'h-5 flex-1 rounded-[5px] px-2 text-[10.5px] text-slate-500 hover:text-slate-800'} onClick={() => setSearchMode('name')}>By name</Button>
              <Button type="button" size="xs" variant={searchMode === 'content' ? 'secondary' : 'ghost'} className={searchMode === 'content' ? 'h-5 flex-1 rounded-[5px] bg-white px-2 text-[10.5px] font-medium text-blue-700 shadow-[0_1px_2px_rgba(37,99,235,0.10)] hover:bg-white' : 'h-5 flex-1 rounded-[5px] px-2 text-[10.5px] text-slate-500 hover:text-slate-800'} onClick={() => setSearchMode('content')} title="Searches opened files; full-repo grep awaits Rust backend">In files</Button>
            </div>
          </div>
        ) : null}
        <ScrollArea className="min-h-0 flex-1">
        <div className="py-1.5">
          {files === null ? <p className="flex items-center gap-1.5 p-3 text-muted-foreground"><HarborPulseDot />Loading files…</p> : tree.length ? tree.map((n) => <TreeItem key={n.path} node={n} open={open} hot={editingPath} explorer={explorer} onOpen={selectFile} />) : explorer ? (
            <div className="px-3 py-3 text-left" data-testid="code-explorer-empty">
              <p className="text-xs font-medium text-slate-600">No files yet</p>
              <p className="mt-0.5 hidden text-[11px] leading-relaxed text-slate-400 sm:block">Files appear here as the agent builds, or click New.</p>
            </div>
          ) : <div className="mx-2 my-2 overflow-hidden rounded-xl border border-blue-200/70 bg-white/95 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-14px_rgba(37,99,235,0.22)]" data-testid="code-explorer-empty">
            <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#06B6D4]" />
            <div className="px-2 py-2.5">
              <span className="mx-auto mb-1.5 flex size-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#06B6D4] text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.5)]"><FolderOpen className="size-3.5" /></span>
              <p className="text-[12px] font-semibold tracking-tight text-[#0b1f33]">No files yet</p>
              <p className="mt-1 hidden text-[10.5px] leading-relaxed text-slate-500 sm:block">Files appear here as the agent builds, or click New.</p>
            </div>
          </div>}
        </div>
        </ScrollArea>
        {explorer && explorerFooter ? explorerFooter : null}
      </div>
      <div className={explorer ? "flex min-h-0 min-w-0 flex-1 flex-col" : "flex min-w-0 flex-1 flex-col"}>
       {mainOverride !== undefined ? (
        <div className="min-h-0 flex-1 overflow-hidden" data-code-main-override>{mainOverride}</div>
       ) : (
       <div className="flex min-h-0 flex-1 overflow-hidden max-lg:flex-col">
       <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:min-h-[4.75rem] lg:min-w-[26rem]">
        <div className={explorer ? "flex h-8 items-center gap-1 border-b border-[#e6edf6] bg-white px-2 text-xs dark:border-border dark:bg-none dark:bg-background" : "flex items-center gap-1 border-b border-border bg-background px-2 py-1 text-xs"}>
          {openTabs.length > 0 ? (
            <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto" data-testid="code-editor-tabs">
              {openTabs.map((p) => {
                const active = tab === 'file' && open === p
                const short = p.split('/').pop() || p
                return (
                  <div key={p} className={cn('inline-flex shrink-0 items-center rounded-md border text-xs', active ? 'border-[#d6e2fb] bg-[#eef4ff] font-medium text-[#0b1f33]' : 'border-transparent text-muted-foreground hover:bg-muted/70')}>
                    <Button variant="ghost" type="button" className="h-6 rounded-md px-2 py-0 text-xs hover:bg-transparent" onClick={() => selectFile(p)} title={p.replace(/^out\//, '')}>
                      {short}
                    </Button>
                    <Button variant="ghost" type="button" size="icon-xs" className="mr-0.5 size-4 rounded hover:bg-slate-200/70" aria-label={`Close ${short}`} onClick={() => closeTab(p)}>
                      <X className="size-2.5" />
                    </Button>
                  </div>
                )
              })}
            </div>
          ) : (
            <Button variant="ghost" type="button" className={cn('h-6 rounded-full px-2.5 py-0 text-[11.5px]', tab === 'file' ? 'min-h-0 min-w-0 border border-blue-200/80 bg-white font-semibold text-[#0b1f33] shadow-[0_1px_3px_rgba(37,99,235,0.12)] hover:bg-white' : 'min-h-0 min-w-0 text-slate-500 hover:bg-blue-50/60 hover:text-slate-900')} onClick={() => setTab('file')}>{open ? open.replace(/^out\//, '') : 'File'}</Button>
          )}
          <Button variant="ghost" type="button" className={cn('h-6 inline-flex items-center gap-1 rounded-full px-2.5 py-0 text-[11.5px]', tab === 'history' ? 'border border-blue-200/80 bg-white font-semibold text-[#0b1f33] shadow-[0_1px_3px_rgba(37,99,235,0.12)] hover:bg-white' : 'text-slate-500 hover:bg-blue-50/60 hover:text-slate-900')} onClick={() => setTab('history')} data-code-tab="history">
            <History className="size-3 text-blue-600/80" /> Changes by turn
          </Button>
          {editingPath ? (
            <span className="ml-auto inline-flex items-center gap-1 text-primary" data-builder="agent-editing">
              <HarborPulseDot /> Agent is editing {editingPath.replace(/^out\//, '')}
            </span>
          ) : null}
          {tab === 'file' && open && !editingPath ? (
            <span className="ml-auto flex gap-1">
              {editing ? (
                <>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => { if (open) drafts.current.delete(open); setText(disk ?? orig); setOrig(disk ?? orig); setDisk(null); setErr(null); setEditing(false) }}><X className="size-3.5" /> {disk !== null ? 'Discard mine' : 'Cancel'}</Button>
                  <Button size="sm" className="h-7" onClick={() => void save(disk !== null)} disabled={busy || running || (text === orig && disk === null)} title={running ? 'Saving waits until the agent finishes; your text is kept' : disk !== null ? 'Save your text over the newer version' : undefined} data-code-save>
                    {busy ? <HarborPulseDot /> : <Save className="size-3.5" />} {disk !== null ? 'Save mine anyway' : 'Save'}
                  </Button>
                </>
              ) : (
                <>
                  {onAskAgent ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-blue-700 hover:bg-blue-50"
                      title="Send selected lines (or current file) to agent chat"
                      data-testid="code-send-selection"
                      onClick={() => {
                        const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : ''
                        const cleanPath = open.replace(/^out\//, '')
                        if (sel) {
                          onAskAgent(`Regarding @${cleanPath}:\n\`\`\`\n${sel.slice(0, 1200)}\n\`\`\`\n`)
                        } else {
                          onAskAgent(`Look at @${cleanPath}: `)
                        }
                      }}
                    >
                      <MessageSquarePlus className="size-3.5" /> <span className="max-lg:hidden">Ask agent</span>
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2"
                    title="Open in VS Code"
                    onClick={() => {
                      if (typeof window !== 'undefined') window.open(`vscode://file/${encodeURI(open)}`, '_blank')
                    }}
                  >
                    <ExternalLink className="size-3.5" /> <span className="max-xl:hidden">VS Code</span>
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => void copyOpenFile()} title="Copy file contents" data-code-copy>
                    {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />} <span className="max-sm:hidden">{copied ? 'Copied' : 'Copy'}</span>
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={downloadOpenFile} title="Download file" data-code-download>
                    <Download className="size-3.5" /> <span className="max-sm:hidden">Download</span>
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setRenaming((v) => !v); setRenameTo(open.split('/').pop() || ''); setConfirmDelete(false) }} disabled={running} title="Rename file" data-code-rename>
                    Rename
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-destructive hover:text-destructive" onClick={() => { setConfirmDelete((v) => !v); setRenaming(false) }} disabled={running} title="Delete file" data-code-delete>
                    <Trash2 className="size-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setEditing(true)} disabled={running} data-code-edit><Pencil className="size-3.5" /> Edit</Button>
                </>
              )}
            </span>
          ) : null}
        </div>
        {err ? <p className="px-3 py-1 text-xs text-destructive">{err}</p> : null}
        {renaming && open ? (
          <form className="flex items-center gap-1.5 border-b border-border bg-muted/30 px-2.5 py-1.5 text-xs" onSubmit={(e) => { e.preventDefault(); void renameOpenFile() }}>
            <span className="text-muted-foreground">Rename to:</span>
            <Input value={renameTo} onChange={(e) => setRenameTo(e.target.value)} className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs" autoFocus />
            <Button type="submit" size="sm" className="h-7 text-xs" disabled={!renameTo.trim()}>Apply</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setRenaming(false)}>Cancel</Button>
          </form>
        ) : null}
        {confirmDelete && open ? (
          <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-2.5 py-1.5 text-xs">
            <span className="flex-1 text-destructive">Delete <span className="font-mono">{open.replace(/^out\//, '')}</span>?</span>
            <Button type="button" size="sm" variant="destructive" className="h-7 text-xs" onClick={() => void deleteOpenFile()}>Delete</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </div>
        ) : null}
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
            {(() => {
              const latest = changes?.turns?.at(-1)
              const matchIdx = latest && open ? latest.files.findIndex((f) => norm(f.path) === norm(open)) : -1
              if (!latest || matchIdx < 0) return null
              const act = async (op: 'keep' | 'undo') => {
                setInlineBusy(true)
                try {
                  await codeAction(chat, op, { seq: latest.seq, index: matchIdx })
                  await refreshChanges()
                  onChanged()
                } finally {
                  setInlineBusy(false)
                }
              }
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/80 bg-blue-50/70 px-3 py-1.5 text-xs dark:border-blue-500/20 dark:bg-blue-500/10" data-testid="code-inline-accept-reject">
                  <span className="font-medium text-blue-900 dark:text-blue-200">Pending agent edit on this file</span>
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="default" className="h-6 gap-1 px-2 text-[11px]" disabled={inlineBusy || running} onClick={() => void act('keep')}>
                      <Check className="size-3" /> Accept
                    </Button>
                    <Button size="xs" variant="outline" className="h-6 gap-1 px-2 text-[11px]" disabled={inlineBusy || running} onClick={() => void act('undo')}>
                      <Undo2 className="size-3" /> Reject
                    </Button>
                  </div>
                </div>
              )
            })()}
            {editing ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-center justify-between border-b border-[#e5edf5] bg-[#fbfcfe] px-3 py-1 text-[11px] text-slate-500">
                  <span>Editing {open?.replace(/^out\//, '')}</span>
                  <Badge variant="outline" className="h-4 gap-1 text-[10px] font-normal text-slate-500"><Sparkles className="size-2.5 text-blue-600" /> AI Tab completion · Rust pending</Badge>
                </div>
                <HighlightedEditor value={text} filename={open ?? ''} onChange={(v) => { setText(v); if (open) drafts.current.set(open, { text: v, base: orig }) }} />
              </div>
            ) : open && /\.pdf$/i.test(open) ? (
              <div className="flex min-h-0 flex-1 flex-col bg-[#fbfcfe]" data-testid="code-pdf-viewer">
                <iframe src={byPath.get(open)?.url} title={open} className="min-h-0 flex-1 w-full border-0 bg-white" />
                {onAskAgent ? (
                  <form
                    className="flex items-center gap-2 border-t border-[#e5edf5] bg-white px-3 py-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!pdfComment.trim()) return
                      onAskAgent(`Comment on PDF @${open.replace(/^out\//, '')}: ${pdfComment.trim()}`)
                      setPdfComment('')
                    }}
                  >
                    <Input value={pdfComment} onChange={(e) => setPdfComment(e.target.value)} placeholder="Comment on this PDF for the agent…" className="h-7 flex-1 text-xs" />
                    <Button type="submit" size="xs" variant="secondary" className="h-7">Send</Button>
                  </form>
                ) : null}
              </div>
            ) : open && /\.ipynb$/i.test(open) ? (
              <div className="min-h-0 flex-1 overflow-auto bg-[#fbfcfe] p-4" data-testid="code-notebook-viewer">
                <NotebookViewer raw={text} filename={open} onComment={onAskAgent} />
              </div>
            ) : (
              <div className={explorer ? (open ? "min-h-0 flex-1 overflow-auto bg-white px-4 py-3 font-mono text-xs leading-relaxed" : "min-h-0 flex-1 overflow-hidden bg-white font-mono text-xs leading-relaxed") : "min-h-0 flex-1 overflow-auto bg-background p-3 font-mono text-xs leading-relaxed"} data-code-viewer>
                {open ? <HighlightedCode code={text} filename={open} /> : explorer ? (
                    <div className="flex h-full min-h-0 items-center justify-center px-3" data-testid="code-editor-empty">
                      <div className="flex w-full max-w-[18rem] flex-col items-center px-2 py-2 text-center">
                        <p className="font-sans text-[13px] font-medium tracking-tight text-slate-700 max-sm:text-[12.5px] dark:text-foreground">Pick a file to read it</p>
                        <p className="mt-1 font-sans text-xs leading-relaxed text-slate-500 max-sm:text-[11px]">Choose a file in the Explorer, or press ⌘K to search.</p>
                        <span className="mt-2 inline-flex items-center gap-1.5 font-sans text-[11px] text-slate-400 max-sm:mt-1.5" aria-hidden="true">
                          <span className="inline-flex h-[18px] items-center rounded border border-[#e1e8f2] bg-[#f8fafd] px-1 font-mono text-[10.5px] font-medium text-slate-600">⌘K</span>
                          <span>Search files</span>
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full min-h-0 items-center justify-center bg-[radial-gradient(rgba(37,99,235,0.12)_1px,transparent_1px)] px-3 [background-size:20px_20px]" data-testid="code-editor-empty">
                      <div className="flex w-full max-w-[18rem] flex-col items-center overflow-hidden rounded-xl border border-blue-200/75 bg-white/95 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_20px_44px_-20px_rgba(37,99,235,0.28)] backdrop-blur-sm dark:border-border dark:bg-card">
                        <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#06B6D4] max-sm:hidden" />
                        <div className="flex flex-col items-center px-4 py-3 sm:px-5 sm:py-4">
                          <span className="mb-2 hidden size-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#06B6D4] text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.5)] sm:flex">
                            <FileCode className="size-4" />
                          </span>
                          <span className="mb-1.5 hidden rounded-full border border-blue-100 bg-blue-50/80 px-2.5 py-0.5 font-sans text-[10px] font-semibold tracking-wide text-blue-700 uppercase sm:inline-block">Workspace Editor</span>
                          <p className="font-sans text-[13px] font-semibold tracking-tight text-[#0b1f33] max-sm:text-[12.5px] dark:text-foreground">Pick a file to read it</p>
                          <p className="mt-1 font-sans text-[12px] leading-relaxed text-slate-500 max-sm:text-[11px]">Choose a file in the Explorer, or press ⌘K to search.</p>
                          <span className="mt-2 inline-flex items-center gap-1.5 font-sans text-[10.5px] text-slate-400 max-sm:mt-1.5" aria-hidden="true">
                            <span className="inline-flex h-5 items-center rounded-md border border-blue-200/80 bg-blue-50/60 px-1.5 font-mono text-[10.5px] font-semibold text-blue-700 shadow-[0_1px_0_rgba(37,99,235,0.12)]">⌘K</span>
                            <span>Search files</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>
        ) : (
          <TurnHistory chat={chat} changes={changes} running={running} refresh={refreshChanges} onRestored={() => { setReload((r) => r + 1); onChanged() }} onCommentDiff={onAskAgent} />
        )}
       {editorDock}
       {bottomDock}
       </div>
       {sidePane ? (
        <div
          className="flex min-h-0 w-[34%] min-w-[220px] max-w-[272px] shrink flex-col overflow-hidden border-l border-[#e5edf5] bg-white max-lg:h-[38%] max-lg:min-h-0 max-lg:w-full max-lg:min-w-0 max-lg:max-w-none max-lg:shrink-0 max-lg:border-t max-lg:border-l-0 dark:border-border dark:bg-card"
          data-testid="code-companion-pane"
        >
          {sidePane}
        </div>
       ) : null}
       </div>
       )}
      </div>
    </div>
  )
}

const norm = (p: string) => p.replace(/^\/workspace\/jobs\/[^/]+\//, '').replace(/^\/opt\/agent\/workspace\/jobs\/[^/]+\//, '').replace(/^\.\//, '')
const clip = (s: string) => (s.length > 4000 ? `${s.slice(0, 4000)}\n…` : s)

function fileTypeIcon(name: string) {
  const lower = name.toLowerCase()
  if (lower.endsWith('.json')) return <FileJson className="size-3.5 shrink-0 text-amber-600" />
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return <FileCode className="size-3.5 shrink-0 text-sky-600" />
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return <FileCode className="size-3.5 shrink-0 text-orange-600" />
  if (/\.(tsx|ts|jsx|js|mjs|cjs)$/.test(lower)) return <FileCode className="size-3.5 shrink-0 text-blue-600" />
  if (/\.(png|jpe?g|gif|webp|svg)$/.test(lower)) return <ImageIcon className="size-3.5 shrink-0 text-violet-600" />
  if (lower.endsWith('.md')) return <FileText className="size-3.5 shrink-0 text-slate-500" />
  return <FileText className="size-3.5 shrink-0 text-slate-400" />
}

function TreeItem({ node, open, hot, onOpen, depth = 0, explorer = false }: { node: TreeNode; open: string | null; hot: string | null; onOpen: (p: string) => void; depth?: number; explorer?: boolean }) {
  const [expanded, setExpanded] = useState(depth < 2)
  const pad = { paddingLeft: (explorer ? 12 : 8) + depth * 12 }
  if (node.children) {
    return (
      <div>
        {explorer ? (
        <Button variant="ghost" type="button" style={pad} className="relative flex h-[22px] w-full justify-start gap-1 rounded-none pr-2 text-left text-[12px] font-normal leading-none text-slate-700 hover:bg-slate-200/70 dark:text-foreground dark:hover:bg-muted" onClick={() => setExpanded((e) => !e)}>
          {depth > 0 ? <span aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-slate-200" style={{ left: 10 + (depth - 1) * 12 }} /> : null}
          {expanded ? <ChevronDown className="size-3 shrink-0 text-slate-500" /> : <ChevronRight className="size-3 shrink-0 text-slate-500" />}
          {expanded ? <FolderOpen className="size-3.5 shrink-0 text-amber-600/90" /> : <Folder className="size-3.5 shrink-0 text-amber-600/90" />}
          <span className="truncate">{node.name}</span>
        </Button>
        ) : (
        <Button variant="ghost" type="button" style={pad} className={explorer ? "relative flex h-[22px] w-full items-center gap-1 rounded-none pr-2 text-left text-[12px] leading-none text-slate-700 hover:bg-slate-200/70 dark:text-foreground dark:hover:bg-muted" : "flex h-auto w-full justify-start gap-1 rounded-none px-0 py-1 pr-2 text-left text-xs font-normal hover:bg-muted"} onClick={() => setExpanded((e) => !e)}>
          {explorer && depth > 0 ? <span aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-slate-200" style={{ left: 10 + (depth - 1) * 12 }} /> : null}
          {expanded ? <ChevronDown className="size-3 shrink-0 text-slate-500" /> : <ChevronRight className="size-3 shrink-0 text-slate-500" />}
          {expanded ? <FolderOpen className="size-3.5 shrink-0 text-amber-600/90" /> : <Folder className="size-3.5 shrink-0 text-amber-600/90" />}
          <span className="truncate">{node.name}</span>
        </Button>
        )}
        {expanded ? node.children.map((c) => <TreeItem key={c.path} node={c} open={open} hot={hot} onOpen={onOpen} depth={depth + 1} explorer={explorer} />) : null}
      </div>
    )
  }
  const selected = open === node.path
  return (
    explorer ? (
    <Button variant="ghost" type="button" style={pad} onClick={() => onOpen(node.path)} title={node.path} aria-current={selected ? 'true' : undefined} className={cn('relative flex h-[22px] w-full justify-start gap-1 rounded-none pr-2 text-left text-[12px] font-normal leading-none hover:bg-slate-200/70 dark:hover:bg-muted', selected && 'bg-[#e8f0fe] text-[#0b1f33] hover:bg-[#e8f0fe] dark:bg-blue-500/25')} data-file={node.path}>
      {depth > 0 ? <span aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-slate-200" style={{ left: 10 + (depth - 1) * 12 }} /> : null}
      <span className="inline-block w-3 shrink-0" />
      {fileTypeIcon(node.name)}
      <span className="truncate">{node.name}</span>
      {hot === node.path ? <span className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-primary" aria-label="Agent is editing" /> : null}
    </Button>
    ) : (
    <Button variant="ghost" type="button" style={pad} onClick={() => onOpen(node.path)} title={node.path} className={explorer ? cn('relative flex h-[22px] w-full items-center gap-1 rounded-none pr-2 text-left text-[12px] leading-none hover:bg-slate-200/70 dark:hover:bg-muted', selected && 'bg-[#cfe3fb] text-slate-900 dark:bg-blue-500/25') : cn('flex h-auto w-full justify-start gap-1.5 rounded-none px-0 py-1 pr-2 text-left text-xs font-normal hover:bg-muted', selected && 'bg-muted font-medium')} data-file={node.path}>
      {explorer && depth > 0 ? <span aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-slate-200" style={{ left: 10 + (depth - 1) * 12 }} /> : null}
      {explorer ? <span className="inline-block w-3 shrink-0" /> : null}
      {explorer ? fileTypeIcon(node.name) : <FileCode className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="truncate">{node.name}</span>
      {hot === node.path ? <span className="ml-auto size-1.5 shrink-0 animate-pulse rounded-full bg-primary" aria-label="Agent is editing" /> : null}
    </Button>
    )
  )
}

/** Per-turn checkpoints: each agent turn's files with their diffs, and "Restore to before this turn" (code only). */
function TurnHistory({ chat, changes, running, refresh, onRestored, onCommentDiff }: { chat: string; changes: ChangesState | null; running: boolean; refresh: () => Promise<void>; onRestored: () => void; onCommentDiff?: (prompt: string) => void }) {
  const [commentTarget, setCommentTarget] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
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
  if (!changes) return <p className="p-4 text-xs text-muted-foreground"><HarborPulseDot />Loading…</p>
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
                <Button size="sm" className="h-7" disabled={busy} onClick={() => void restore(t.seq)} data-restore-confirm>{busy ? <HarborPulseDot /> : null} Restore</Button>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            </div>
          ) : null}
          <ul className="border-t border-border">
            {t.files.map((f, i) => {
              const k = `${t.seq}:${i}`
              return (
                <li key={k}>
                  <Button variant="ghost" type="button" className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-muted h-auto whitespace-normal" onClick={() => setOpenKey((o) => (o === k ? null : k))}>
                    {openKey === k ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                    <span className="truncate">{(f.display || f.path).replace(/^out\//, '')}</span>
                    <span className="text-emerald-600">+{f.added ?? 0}</span>
                    <span className="text-red-600">−{f.deleted ?? 0}</span>
                  </Button>
                  {openKey === k ? (
                    <div className="px-2 pb-2">
                      <DiffView chat={chat} seq={t.seq} index={i} state={changes} />
                      {onCommentDiff ? (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          {commentTarget === k ? (
                            <form
                              className="flex flex-1 items-center gap-1.5"
                              onSubmit={(e) => {
                                e.preventDefault()
                                if (!commentText.trim()) return
                                onCommentDiff(`Diff line comment on @${(f.display || f.path).replace(/^out\//, '')}: ${commentText.trim()}`)
                                setCommentText('')
                                setCommentTarget(null)
                              }}
                            >
                              <Input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Add a line comment on this diff…" className="h-7 flex-1 text-xs" autoFocus />
                              <Button type="submit" size="xs" className="h-7">Add</Button>
                              <Button type="button" size="xs" variant="ghost" className="h-7" onClick={() => setCommentTarget(null)}>Cancel</Button>
                            </form>
                          ) : (
                            <Button type="button" size="xs" variant="outline" className="h-6 gap-1 text-[11px]" onClick={() => setCommentTarget(k)}>
                              <MessageSquarePlus className="size-3" /> Add diff comment
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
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
                    <Button size="sm" className="h-7" disabled={busy} onClick={() => void restoreSaved(v.app, v.commit)}>{busy ? <HarborPulseDot /> : null} Restore</Button>
                    <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>Cancel</Button>
                  </div>
                </div>
              ) : null}
              <ul className="border-t border-border">
                {v.files.map((f) => {
                  const k = `${v.commit}:${f.path}`
                  return (
                    <li key={k}>
                      <Button variant="ghost" type="button" className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-muted h-auto whitespace-normal" onClick={() => setOpenKey((o) => (o === k ? null : k))}>
                        {openKey === k ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                        <span className="truncate">{f.path.replace(/^out\//, '')}</span>
                        <span className="text-emerald-600">+{f.added ?? 0}</span>
                        <span className="text-red-600">−{f.deleted ?? 0}</span>
                      </Button>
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


const CODE_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
  'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'async', 'await', 'type',
  'interface', 'enum', 'extends', 'implements', 'class', 'public', 'private', 'readonly', 'true', 'false', 'null',
  'undefined', 'void', 'as', 'in', 'of', 'typeof', 'keyof',
])

function tokenizeCodeLine(line: string): Array<{ text: string; cls?: string }> {
  const tokens: Array<{ text: string; cls?: string }> = []
  let i = 0
  const len = line.length
  while (i < len) {
    // Line comment
    if (line[i] === '/' && line[i + 1] === '/') {
      tokens.push({ text: line.slice(i), cls: 'text-muted-foreground italic' })
      break
    }
    // String literal
    if (line[i] === '"' || line[i] === "'" || line[i] === '`') {
      const q = line[i]
      let j = i + 1
      while (j < len && line[j] !== q) {
        if (line[j] === '\\') j += 2
        else j += 1
      }
      if (j < len) j += 1
      tokens.push({ text: line.slice(i, j), cls: 'text-emerald-700 dark:text-emerald-400' })
      i = j
      continue
    }
    // HTML/JSX tag
    if (line[i] === '<' && i + 1 < len && (line[i + 1] === '/' || /[A-Za-z]/.test(line[i + 1]))) {
      let j = i + 1
      if (line[j] === '/') j += 1
      while (j < len && /[A-Za-z0-9_.-]/.test(line[j])) j += 1
      tokens.push({ text: line.slice(i, j), cls: 'text-sky-700 dark:text-sky-400' })
      i = j
      continue
    }
    // Number
    if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z0-9_$]/.test(line[i - 1]))) {
      let j = i
      while (j < len && /[0-9._xXa-fA-F]/.test(line[j])) j += 1
      tokens.push({ text: line.slice(i, j), cls: 'text-amber-700 dark:text-amber-400' })
      i = j
      continue
    }
    // Identifier / keyword
    if (/[A-Za-z_$]/.test(line[i])) {
      let j = i
      while (j < len && /[A-Za-z0-9_$-]/.test(line[j])) j += 1
      const word = line.slice(i, j)
      if (CODE_KEYWORDS.has(word)) {
        tokens.push({ text: word, cls: 'font-medium text-indigo-700 dark:text-indigo-400' })
      } else if (word[0] >= 'A' && word[0] <= 'Z') {
        tokens.push({ text: word, cls: 'text-teal-700 dark:text-teal-400' })
      } else {
        tokens.push({ text: word })
      }
      i = j
      continue
    }
    tokens.push({ text: line[i] })
    i += 1
  }
  return tokens
}

/** Edit mode with the same front-end tokenizer as the read view, drawn behind a transparent textarea. */
function HighlightedEditor({ value, filename, onChange }: { value: string; filename: string; onChange: (v: string) => void }) {
  const preRef = useRef<HTMLPreElement>(null)
  const highlight = /\.(tsx?|jsx?|css|scss|html?|json|mjs|cjs)$/i.test(filename)
  const lines = useMemo(() => value.split('\n'), [value])
  const sync = (el: HTMLTextAreaElement) => {
    if (!preRef.current) return
    preRef.current.scrollTop = el.scrollTop
    preRef.current.scrollLeft = el.scrollLeft
  }
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-background" data-testid="code-editor-highlighted">
      <pre ref={preRef} aria-hidden className="pointer-events-none absolute inset-0 m-0 overflow-hidden p-3 font-mono text-xs leading-relaxed whitespace-pre text-foreground" data-syntax-highlighted={highlight ? '1' : '0'}>
        {lines.map((line, idx) => (
          <div key={idx} className="whitespace-pre">
            {highlight
              ? tokenizeCodeLine(line).map((t, ti) => (t.cls ? <span key={ti} className={t.cls}>{t.text}</span> : <span key={ti}>{t.text}</span>))
              : line}
            {line.length === 0 ? ' ' : ''}
          </div>
        ))}
      </pre>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => sync(e.currentTarget)}
        spellCheck={false}
        wrap="off"
        data-code-editor
        style={{ backgroundColor: "transparent" }}
        className="absolute inset-0 field-sizing-fixed h-full min-h-0 w-full resize-none overflow-auto rounded-none border-0 bg-transparent p-3 font-mono text-xs leading-relaxed whitespace-pre text-transparent caret-[#0b1f33] shadow-none outline-none selection:bg-blue-200/60 focus-visible:border-0 focus-visible:ring-0 md:text-xs dark:bg-transparent"
      />
    </div>
  )
}

function HighlightedCode({ code, filename }: { code: string; filename: string }) {
  const lines = useMemo(() => code.split('\n'), [code])
  const highlight = /\.(tsx?|jsx?|css|scss|html?|json|mjs|cjs)$/i.test(filename)
  return (
    <pre className="m-0 font-mono text-xs leading-relaxed" data-syntax-highlighted={highlight ? '1' : '0'}>
      <code>
        {lines.map((line, idx) => (
          <div key={idx} className="flex gap-3 hover:bg-muted/40">
            <span className="w-8 shrink-0 select-none text-right text-[11px] text-muted-foreground/60">{idx + 1}</span>
            <span className="min-w-0 flex-1 whitespace-pre">
              {highlight
                ? tokenizeCodeLine(line).map((t, ti) => (t.cls ? <span key={ti} className={t.cls}>{t.text}</span> : <span key={ti}>{t.text}</span>))
                : line}
            </span>
          </div>
        ))}
      </code>
    </pre>
  )
}


function NotebookViewer({ raw, filename, onComment }: { raw: string; filename: string; onComment?: (prompt: string) => void }) {
  let cells: Array<{ cell_type?: string; source?: string[] | string }> = []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed?.cells)) cells = parsed.cells
  } catch {
    return <HighlightedCode code={raw} filename={filename} />
  }
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="font-medium text-[#0b1f33]">Jupyter Notebook · {cells.length} cells</span>
      </div>
      {cells.map((c, idx) => {
        const src = Array.isArray(c.source) ? c.source.join('') : String(c.source ?? '')
        const isCode = c.cell_type === 'code'
        return (
          <div key={idx} className="overflow-hidden rounded-xl border border-[#e5edf5] bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#e5edf5] bg-[#fbfcfe] px-3 py-1 text-[11px] text-slate-500">
              <span>{isCode ? `Code [${idx + 1}]` : `Markdown [${idx + 1}]`}</span>
              {onComment ? (
                <Button size="xs" variant="ghost" className="h-5 px-1.5 text-[10.5px]" onClick={() => onComment(`Regarding cell ${idx + 1} in @${filename.replace(/^out\//, '')}: `)}>
                  Comment
                </Button>
              ) : null}
            </div>
            <div className="p-3">
              {isCode ? <HighlightedCode code={src} filename="cell.py" /> : <p className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">{src}</p>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
