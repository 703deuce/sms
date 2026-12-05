/**
 * Builder Code mode + visual edits (Tony t2392u-t2404u, Dec 5 2026): pure helpers (no React, no server code).
 * Design (edit-experience study): the agent's edits apply at once; a persistent changed-files bar lets the customer Keep or Undo
 * per hunk / file / all. Diffs come from the harness's real turn snapshots (workspace-changes), never from tool arguments; the
 * live "editing X" view only names the file and previews the in-flight edit. Review state is metadata on the server.
 */
import type { BuilderItem } from '@/lib/agent-lab/builder'

export type ChangeFile = { path: string; display?: string; added?: number; deleted?: number; kind?: string }
/** `hand`/`label`: LC13, the customer's own edits (Design panel, click-to-edit text, quick edit) as review records; `at` = seconds. */
export type ChangeTurn = { seq: number; turn?: number | null; files: ChangeFile[]; added?: number; deleted?: number; at?: number; hand?: string; label?: string }

/** The newest record that changed files (pure, tested): by time when the server sends it (LC13: agent turns and hand edits
 * interleave), else by seq (turn records only). */
export function latestTurn(turns: readonly ChangeTurn[]): ChangeTurn | null {
  const key = (t: ChangeTurn) => [t.at ?? 0, t.seq] as const
  return turns.reduce<ChangeTurn | null>((best, t) => {
    if (!t.files.length) return best
    if (!best) return t
    const [a1, s1] = key(t), [a2, s2] = key(best)
    return a1 > a2 || (a1 === a2 && s1 > s2) ? t : best
  }, null)
}
export type ReviewKey = { seq: number; index: number | null; hunk?: number | null }
/** A git commit made before the project's host last started (the harness's turn records start fresh with each host). */
export type SavedVersion = { app: string; commit: string; at: number; message: string; root: boolean; files: ChangeFile[] }
export type ChangesState = { turns: ChangeTurn[]; kept: ReviewKey[]; undone: ReviewKey[]; notes: number; saved?: SavedVersion[] }
export type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
export type FileDiff = { kind: string; path: string; before?: boolean; after?: boolean; hunks?: Hunk[]; turn?: number }
/** One file waiting for review. `refs` = the change(s) Undo/Keep on the file covers (the newest turn's change only). */
export type PendingFile = { path: string; display: string; seq: number; index: number; turn?: number | null; label?: string; added: number; deleted: number; refs: { seq: number; index: number }[] }

const covers = (keys: readonly ReviewKey[], seq: number, index: number, hunk?: number) =>
  keys.some((k) => k.seq === seq && (k.index === null || k.index === undefined || (k.index === index && (k.hunk === null || k.hunk === undefined || k.hunk === hunk))))

/** Hunk-level settled check (kept or undone) for one file change. */
export function hunkSettled(state: Pick<ChangesState, 'kept' | 'undone'>, seq: number, index: number, hunk: number): 'kept' | 'undone' | null {
  if (covers(state.undone, seq, index, hunk)) return 'undone'
  if (covers(state.kept, seq, index, hunk)) return 'kept'
  return null
}

/**
 * Files still waiting for Keep/Undo: the unsettled files of the NEWEST turn that changed files. Each diff is against the version
 * before that turn (the harness's own turn snapshot), so Undo reverts exactly that turn's change to the file. Changes of earlier
 * turns count as kept once a newer turn changed files (Cursor's rule: moving on accepts); they stay undoable per turn under
 * "Changes by turn". M6c (Dec 5 2026, website test): the bar used to merge every unreviewed turn, so a one-line header edit showed
 * style.css as +250 −0 (its creation two turns earlier) and Undo on the file reverted all three turns, wiping the styling.
 */
export function pendingFiles(state: ChangesState | null): PendingFile[] {
  if (!state) return []
  const latest = latestTurn(state.turns)
  if (!latest) return []
  const out: PendingFile[] = []
  latest.files.forEach((f, index) => {
    const fileKey = (k: ReviewKey) => k.seq === latest.seq && (k.index === null || k.index === undefined || (k.index === index && (k.hunk === null || k.hunk === undefined)))
    if (state.kept.some(fileKey) || state.undone.some(fileKey)) return
    out.push({
      path: f.path, display: f.display || f.path, seq: latest.seq, index, turn: latest.turn, ...(latest.label ? { label: latest.label } : {}),
      added: f.added ?? 0, deleted: f.deleted ?? 0, refs: [{ seq: latest.seq, index }],
    })
  })
  return out
}

/** Item 11: the newest file-changing turn's review stats (Cursor's "kept / total"): total files, kept, undone, still to review. */
export function reviewStats(state: ChangesState | null): { total: number; kept: number; undone: number; pending: number } {
  const latest = state ? latestTurn(state.turns) : null
  if (!state || !latest) return { total: 0, kept: 0, undone: 0, pending: 0 }
  let kept = 0
  let undone = 0
  latest.files.forEach((_, index) => {
    const fileKey = (k: ReviewKey) => k.seq === latest.seq && (k.index === null || k.index === undefined || (k.index === index && (k.hunk === null || k.hunk === undefined)))
    if (state.undone.some(fileKey)) undone++
    else if (state.kept.some(fileKey)) kept++
  })
  return { total: latest.files.length, kept, undone, pending: latest.files.length - kept - undone }
}

const EDIT_TOOL = /(^|[_-])(edit|write|create|patch|str_replace|apply|multi_edit|multiedit)/i

export type LiveEdit = { id: string; path: string; tool: string; old?: string; new?: string }
/** The agent's file edits as they stream (from tool-call items): the file it is in, plus the edit it sent. Display only. */
export function liveEdits(items: readonly BuilderItem[]): LiveEdit[] {
  const out: LiveEdit[] = []
  for (const it of items) {
    if (it.type !== 'action' || typeof it.tool !== 'string' || !EDIT_TOOL.test(it.tool)) continue
    let a: Record<string, unknown> = {}
    try {
      a = JSON.parse(it.text || '{}') as Record<string, unknown>
    } catch {
      continue
    }
    const p = a.path ?? a.file_path ?? a.filePath ?? a.file
    if (typeof p !== 'string' || !p) continue
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
    out.push({ id: it.id, path: p, tool: it.tool, old: str(a.old_string ?? a.oldString ?? a.old_str), new: str(a.new_string ?? a.newString ?? a.new_str ?? a.content ?? a.contents) })
  }
  return out
}

export function escapeHtmlText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export type TreeNode = { name: string; path: string; children?: TreeNode[] }
/** Folder tree from flat paths (folders first, then files, by name). */
export function buildTree(paths: readonly string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', children: [] }
  for (const p of paths) {
    const parts = p.split('/').filter(Boolean)
    let node = root
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/')
      const leaf = i === parts.length - 1
      node.children ??= []
      let next = node.children.find((c) => c.name === part && !!c.children === !leaf)
      if (!next) {
        next = leaf ? { name: part, path } : { name: part, path, children: [] }
        node.children.push(next)
      }
      node = next
    })
  }
  const sort = (n: TreeNode) => {
    n.children?.sort((a, b) => Number(!a.children) - Number(!b.children) || a.name.localeCompare(b.name))
    n.children?.forEach(sort)
  }
  sort(root)
  return root.children ?? []
}

export const DESIGN_COLOR = /^#[0-9a-f]{3,8}$/i
export const isFontVar = (name: string) => /font/i.test(name)
export const FONT_CHOICES = [
  'system-ui, sans-serif',
  'Inter, system-ui, sans-serif',
  'Georgia, serif',
  '"Playfair Display", Georgia, serif',
  '"Helvetica Neue", Arial, sans-serif',
  'ui-monospace, monospace',
]
