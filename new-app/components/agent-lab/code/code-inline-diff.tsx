'use client'

/**
 * Inline diff bubbles for the Code screen chat (John, Dec 24 2026, 9:47 PM ET).
 * Built only from the conversation items the page already loads: write/edit tool calls, plus
 * simple search-and-replace edits the agent made through a shell command. Each bubble sits at the
 * point in the thread where that edit happened. Lines are revealed one by one when the bubble appears.
 * The page receives the finished edit text, not live edit progress, so this is a reveal animation.
 */
import { useEffect, useMemo, useState } from 'react'
import { FileDiff } from 'lucide-react'
import { cn } from '@/lib/utils'

export type InlineDiffLine = { kind: 'add' | 'del'; text: string }

export type InlineEdit = {
  id: string
  path: string
  verb: 'Wrote' | 'Edited'
  lines: InlineDiffLine[]
  added: number
  deleted: number
  truncated: boolean
}

type EditItem = { id: string; type: string; tool?: string; text?: string }

const MAX_LINES = 8

function readJsonString(src: string, key: string): { value: string; closed: boolean } | null {
  const at = src.indexOf('"' + key + '"')
  if (at < 0) return null
  let i = src.indexOf(':', at + key.length + 2)
  if (i < 0) return null
  i += 1
  while (i < src.length && /\s/.test(src[i])) i += 1
  if (src[i] !== '"') return null
  i += 1
  let out = ''
  while (i < src.length) {
    const c = src[i]
    if (c === '"') return { value: out, closed: true }
    if (c === '\\') {
      const n = src[i + 1]
      if (n === undefined) break
      if (n === 'n') out += '\n'
      else if (n === 't') out += '\t'
      else if (n === 'r') out += ''
      else if (n === 'u') {
        const hex = src.slice(i + 2, i + 6)
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16))
          i += 6
          continue
        }
        out += n
      } else out += n
      i += 2
      continue
    }
    out += c
    i += 1
  }
  return { value: out, closed: false }
}

function splitLines(text: string): string[] {
  const lines = text.replace(/\n$/, '').split('\n')
  return lines
}

function shortPath(path: string): string {
  return path.replace(/^\/?out\/[^/]+\//, '').replace(/^\.\//, '')
}

function cap(lines: InlineDiffLine[]): { lines: InlineDiffLine[]; truncated: boolean } {
  if (lines.length <= MAX_LINES) return { lines, truncated: false }
  const dels = lines.filter((l) => l.kind === 'del')
  const adds = lines.filter((l) => l.kind === 'add')
  if (dels.length && adds.length) {
    const half = Math.floor(MAX_LINES / 2)
    const takeDel = Math.min(dels.length, Math.max(half, MAX_LINES - adds.length))
    const takeAdd = Math.min(adds.length, MAX_LINES - takeDel)
    return { lines: [...dels.slice(0, takeDel), ...adds.slice(0, takeAdd)], truncated: true }
  }
  return { lines: lines.slice(0, MAX_LINES), truncated: true }
}

function fromTool(item: EditItem): InlineEdit | null {
  const tool = item.tool || ''
  if (!/^(write|edit|create|str_replace|apply_patch|multiedit|multi_edit)$/i.test(tool)) return null
  const raw = item.text || ''
  const path = readJsonString(raw, 'file_path') || readJsonString(raw, 'path') || readJsonString(raw, 'filePath')
  if (!path?.value) return null
  const oldS = readJsonString(raw, 'old_string') || readJsonString(raw, 'oldString') || readJsonString(raw, 'old_str')
  const newS = readJsonString(raw, 'new_string') || readJsonString(raw, 'newString') || readJsonString(raw, 'new_str')
  const content = readJsonString(raw, 'content') || readJsonString(raw, 'contents')
  const lines: InlineDiffLine[] = []
  let truncated = false
  if (oldS || newS) {
    const del = oldS ? splitLines(oldS.value).filter((l, i, a) => !(i === a.length - 1 && l === '' && !oldS.closed)) : []
    const add = newS ? splitLines(newS.value) : []
    for (const t of del) lines.push({ kind: 'del', text: t })
    for (const t of add) lines.push({ kind: 'add', text: t })
    truncated = Boolean((oldS && !oldS.closed) || (newS && !newS.closed))
  } else if (content) {
    for (const t of splitLines(content.value)) lines.push({ kind: 'add', text: t })
    truncated = !content.closed
  } else {
    return null
  }
  const added = lines.filter((l) => l.kind === 'add').length
  const deleted = lines.filter((l) => l.kind === 'del').length
  const shown = cap(lines)
  return {
    id: item.id,
    path: shortPath(path.value),
    verb: oldS || newS ? 'Edited' : 'Wrote',
    lines: shown.lines,
    added,
    deleted,
    truncated: truncated || shown.truncated,
  }
}

function unescapePy(s: string): string {
  return s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\'/g, "'").replace(/\\\\/g, '\\')
}

function fromShell(item: EditItem): InlineEdit | null {
  if (item.tool !== 'bash') return null
  const raw = item.text || ''
  if (!/\.replace\(|sed\s+-i/.test(raw)) return null
  const pathMatch = raw.match(/Path\(\s*["']([^"']+)["']\s*\)/) || raw.match(/(?:open|>)\s*\(?\s*["']([^"']+\.[A-Za-z0-9]+)["']/)
  if (!pathMatch) return null
  const lines: InlineDiffLine[] = []
  const re = /\.replace\(\s*(["'])((?:\\.|(?!\1).)*)\1\s*,\s*(["'])((?:\\.|(?!\3).)*)\3/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) {
    const before = unescapePy(m[2])
    const after = unescapePy(m[4])
    if (before === after) continue
    for (const t of splitLines(before)) lines.push({ kind: 'del', text: t })
    for (const t of splitLines(after)) lines.push({ kind: 'add', text: t })
  }
  if (!lines.length) return null
  const shown = cap(lines)
  return {
    id: item.id,
    path: shortPath(pathMatch[1]),
    verb: 'Edited',
    lines: shown.lines,
    added: lines.filter((l) => l.kind === 'add').length,
    deleted: lines.filter((l) => l.kind === 'del').length,
    truncated: shown.truncated || /…\s*$/.test(raw),
  }
}

export function inlineEditFromItem(item: EditItem): InlineEdit | null {
  if (item.type !== 'action') return null
  return fromTool(item) || fromShell(item)
}

export function InlineDiffBubble({ edit }: { edit: InlineEdit }) {
  const total = edit.lines.length
  const [shown, setShown] = useState(0)
  const reduce = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  useEffect(() => {
    if (reduce || total === 0) {
      setShown(total)
      return
    }
    setShown(0)
    let n = 0
    const id = window.setInterval(() => {
      n += 1
      setShown(n)
      if (n >= total) window.clearInterval(id)
    }, 140)
    return () => window.clearInterval(id)
  }, [edit.id, total, reduce])

  const visible = edit.lines.slice(0, shown)
  const revealing = shown < total

  return (
    <div className="group flex items-end justify-start gap-2" data-testid="code-inline-diff" data-path={edit.path}>
      <span className="mb-5 hidden size-7 shrink-0 sm:block" aria-hidden />
      <div className="flex w-fit min-w-0 max-w-[92%] flex-col items-start sm:max-w-[86%]">
        <div className="agent-bubble-agent w-full min-w-[14rem] max-w-full overflow-hidden rounded-2xl rounded-bl-md border border-slate-200/80 bg-[#F3F5F9] shadow-[0_1px_2px_rgba(11,31,51,0.04)] dark:border-slate-700/70 dark:bg-slate-800/85">
          <div className="flex items-center gap-2 border-b border-slate-200/80 bg-white/70 px-3 py-1.5 dark:border-slate-700/70 dark:bg-slate-900/30">
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
              <FileDiff className="size-3" />
            </span>
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-medium text-[#0b1f33] dark:text-foreground" title={edit.path}>
              {edit.path}
            </span>
            <span className="shrink-0 font-mono text-[10px]">
              {edit.added ? <span className="text-emerald-600">+{edit.added}</span> : null}
              {edit.added && edit.deleted ? <span className="text-slate-300"> </span> : null}
              {edit.deleted ? <span className="text-rose-600">−{edit.deleted}</span> : null}
            </span>
          </div>
          <div className="max-h-44 overflow-x-auto overflow-y-hidden py-1 font-mono text-[11px] leading-[1.45]" aria-live="polite" data-testid="code-inline-diff-lines">
            {visible.map((line, i) => (
              <div
                key={i}
                className={cn(
                  'flex w-max min-w-full gap-2 px-3 py-px motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-200',
                  line.kind === 'add' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200',
                )}
              >
                <span className="w-3 shrink-0 select-none text-center opacity-70">{line.kind === 'add' ? '+' : '−'}</span>
                <span className="whitespace-pre">{line.text || ' '}</span>
              </div>
            ))}
            {revealing ? <div className="px-3 py-0.5 text-[10px] text-slate-400">Updating…</div> : null}
            {!revealing && edit.truncated ? <div className="px-3 py-0.5 text-[10px] text-slate-400">More lines in Changes</div> : null}
          </div>
        </div>
        <span className="mt-1 px-1 text-[10px] text-slate-400">{edit.verb} {edit.path.split('/').pop()}</span>
      </div>
    </div>
  )
}
