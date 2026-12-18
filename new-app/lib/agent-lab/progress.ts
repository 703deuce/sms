/**
 * Customer progress (ui-lessons, Dec 2 2026): turns the engine's tool events into ONE plain-language status line and a short plan,
 * like the thinking indicator in ChatGPT/Grok. Customers never see tool calls or a growing list of steps.
 *
 * Pure and client-safe (no server imports). Two halves:
 *  - stepFromAcp / stepFromLegacy: server side, called by toAgentLabItems for each engine tool event. They read the raw input
 *    (command, URL, file path, to-do list) once and keep only a short plain label, so raw input never has to reach the browser.
 *  - deriveProgress / summarizeTurn: client side, read the labelled items of the current turn and say what to show.
 */

export type PlanStatus = 'pending' | 'active' | 'done'
export type PlanStep = { text: string; status: PlanStatus }
/** One tool call, already in plain words. `quiet` steps (loading know-how, saving a to-do list) never change the status line. */
export type StepInfo = {
  callId: string
  kind: 'search' | 'fetch' | 'read' | 'write' | 'edit' | 'run' | 'look' | 'plan' | 'queue' | 'quiet' | 'other'
  state: 'running' | 'done' | 'failed'
  label: string
  quiet?: boolean
  plan?: PlanStep[]
  queue?: number
  /** Raw one-liner for the Admin detail view only (redacted by the caller). Customers never render this. */
  detail?: string
}

export type ProgressItem = {
  id: string
  ts: string
  type: string
  role?: string
  text?: string
  step?: StepInfo
  pending?: boolean
  systemNote?: boolean
}

type Plain = (text: string, fallback: string) => string

const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()

function short(s: string, n: number): string {
  const t = clean(s)
  if (t.length <= n) return t
  const cut = t.slice(0, n)
  const at = cut.lastIndexOf(' ')
  return `${(at > n * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.-]+$/, '')}…`
}

function base(path: unknown): string {
  const p = clean(path).replace(/\\/g, '/')
  const name = p.split('/').filter(Boolean).pop() ?? ''
  return name
}

function host(url: unknown): string {
  const u = clean(url)
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '')
  }
}

/** The agent writes its own to-do items; take out folder paths and engine jargon so a customer reads plain words. */
function tidy(text: string): string {
  return clean(
    text
      .replace(/(?:[\w.~-]*\/)+/g, '')
      .replace(/\b(?:fan-?out|subagents?|helpers?|runner|checkpoint)\b/gi, '')
      .replace(/\s+([,.;)])/g, '$1')
      .replace(/\b(?:in|to|into|from|under)\s*$/i, ''),
  )
}

function planOf(todos: unknown, plain: Plain): PlanStep[] | undefined {
  if (!Array.isArray(todos) || !todos.length) return undefined
  const rows = todos
    .map((t) => ({ text: clean((t as { content?: unknown; title?: unknown })?.content ?? (t as { title?: unknown })?.title), status: clean((t as { status?: unknown })?.status).toLowerCase() }))
    .filter((t) => t.text)
  if (!rows.length) return undefined
  let activeSeen = false
  return rows.map((r) => {
    const done = /^(completed|done|complete|finished)$/.test(r.status)
    const active = !done && /^(in_progress|active|doing|running)$/.test(r.status) && !activeSeen
    if (active) activeSeen = true
    return { text: plain(short(tidy(r.text), 80), 'Working on this step'), status: done ? 'done' : active ? 'active' : 'pending' } as PlanStep
  })
}

/**
 * LC9 (item 5, Tony's test of chat 2616d31d): a plan approved in plan mode (exit_plan_mode) is the turn's plan even when the agent
 * never calls todo_write, so the dock shows "x/y done · Step N of M" for it too. Steps = the plan's own top-level numbered items,
 * else its top-level bullets under a steps-like section, else its title as one step (structure only; a later todo_write wins).
 */
export function planFromMarkdown(md: unknown, plain: Plain): PlanStep[] | undefined {
  if (typeof md !== 'string' || !md.trim()) return undefined
  const lines = md.replace(/\r/g, '').split('\n')
  const numbered = lines.map((l) => /^(\d{1,2})[.)]\s+(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => m[2])
  const bullets = lines.map((l) => /^[-*]\s+(.+)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => m[1])
  const title = lines.map((l) => /^#\s+(.+)$/.exec(l)).find(Boolean)?.[1]
  const items = numbered.length ? numbered : bullets.length && bullets.length <= 12 ? bullets : title ? [title] : []
  if (!items.length) return undefined
  return items.slice(0, 20).map((x) => ({ text: plain(short(tidy(x.replace(/\*\*|__|`/g, '')), 80), 'Working on this step'), status: 'pending' }) as PlanStep)
}

/** An engine tool event (ACPToolCallEvent) into a plain step. */
export function stepFromAcp(e: Record<string, any>, plain: Plain): StepInfo | null {
  const callId = String(e.tool_call_id ?? e.id ?? '')
  const rawTitle = clean(e.title)
  const toolKind = String(e.tool_kind ?? 'other')
  const input = (e.raw_input && typeof e.raw_input === 'object' ? e.raw_input : {}) as Record<string, any>
  const state: StepInfo['state'] = e.status === 'failed' || e.is_error ? 'failed' : e.status === 'completed' ? 'done' : 'running'
  const tool = rawTitle.includes(':') && /^[a-z_]{2,24}:/i.test(rawTitle) ? rawTitle.split(':')[0].toLowerCase() : rawTitle.toLowerCase()
  const mk = (kind: StepInfo['kind'], label: string, extra: Partial<StepInfo> = {}): StepInfo => ({ callId, kind, state, label, detail: short(rawTitle, 160), ...extra })

  const queued = /^queued, position (\d+)/i.exec(rawTitle)
  if (queued) return mk('queue', 'Waiting in line', { queue: Number(queued[1]), quiet: false })
  if (/^started$/i.test(rawTitle)) return mk('quiet', 'Started', { quiet: true })

  if (tool === 'todo_write' || tool === 'task_tracker') return mk('plan', 'Updating the plan', { quiet: true, plan: planOf(input.todos ?? input.task_list, plain) })
  if (tool === 'exit_plan_mode') return mk('plan', 'Plan ready', { quiet: true, plan: state === 'failed' ? undefined : planFromMarkdown(input.plan, plain) })
  if (tool === 'skill' || tool === 'read_ref' || tool === 'think') return mk('quiet', 'Getting ready', { quiet: true })

  if (toolKind === 'search' && tool === 'search') {
    const q = Array.isArray(input.queries) && input.queries.length ? clean(input.queries[0]) : clean(rawTitle.replace(/^search:\s*/i, '').split(';')[0])
    return mk('search', q ? `Searching the web for ${plain(short(q, 70), 'what you asked about')}` : 'Searching the web')
  }
  if (toolKind === 'search' || tool === 'grep' || tool === 'glob') return mk('look', 'Looking through the files')
  if (toolKind === 'fetch' || tool === 'web_fetch') {
    const h = host(input.url ?? rawTitle.replace(/^web_fetch:\s*/i, ''))
    return mk('fetch', h ? `Reading ${h}` : 'Reading a web page')
  }
  if (toolKind === 'read' && /\.playwright-mcp\//.test(String(input.file_path ?? input.path ?? rawTitle))) return mk('read', 'Reading the web page')
  if (toolKind === 'read') {
    const f = base(input.file_path ?? input.path ?? rawTitle.replace(/^read:\s*/i, ''))
    return mk('read', f ? `Reading ${short(f, 50)}` : 'Reading a file')
  }
  if (toolKind === 'edit') {
    const f = base(input.file_path ?? input.path ?? rawTitle.replace(/^(write|edit|multi_edit):\s*/i, ''))
    const verb = tool === 'write' ? 'Writing' : 'Updating'
    return mk(tool === 'write' ? 'write' : 'edit', f ? `${verb} ${short(f, 50)}` : `${verb} a file`)
  }
  if (toolKind === 'execute') {
    const d = clean(input.description ?? rawTitle)
    return mk('run', d && !/^(bash|sh|execute|terminal)\b/i.test(d) ? plain(short(d, 80), 'Working on it') : 'Working on it')
  }
  // Browser tools, also when they arrive as an MCP tool (e.g. "mcp__playwright-mcp__browser_navigate: https://site"): name the
  // site instead of the generic connected-app line (fe-chat harness, Dec 3).
  const bare = tool.replace(/^mcp__.+?__/, '').split(':')[0].trim()
  if (/^browser|^agent_load_browser|screenshot|playwright/.test(bare)) {
    const h = host(input.url ?? /https?:\/\/[^\s"')]+/.exec(rawTitle)?.[0] ?? '')
    return mk('other', h ? `Browsing ${h}` : 'Browsing the web')
  }
  if (/mail|gmail|outlook/.test(tool)) return mk('other', 'Working on an email')
  if (/composio|connector|mcp/.test(tool)) return mk('other', 'Using a connected app')
  if (/memory|remember/.test(tool)) return mk('other', 'Checking what it knows about you')
  return mk('other', 'Working on it')
}

/**
 * A stock-harness tool call (the session log's assistant/message tool-call blocks) into a plain step, the start half:
 * state is always 'running' here; the log's tool/result for the same callId arrives as its own item carrying only the
 * end state, and coalesceSteps merges the two. Labels follow the same discipline as stepFromAcp: built from structured
 * pieces only (the agent's own `description` of a step, a page's host — a file step (read, read_image, write, edit)
 * never names its file), never the raw input.
 */
export function stepFromHarnessTool(name: string, args: Record<string, any>, callId: string, plain: Plain): StepInfo {
  const tool = String(name ?? '')
  const a = args && typeof args === 'object' ? args : {}
  const mk = (kind: StepInfo['kind'], label: string, extra: Partial<StepInfo> = {}): StepInfo => ({ callId, kind, state: 'running', label, detail: tool, ...extra })
  const desc = clean(a.description)

  if (tool === 'todo_write') return mk('plan', 'Updating the plan', { quiet: true, plan: planOf(a.todos, plain) })
  if (tool === 'skill' || tool === 'think' || tool === 'list_agents') return mk('quiet', 'Getting ready', { quiet: true })
  if (tool === 'bash') return mk('run', desc ? plain(short(desc, 80), 'Working on it') : 'Working on it', { detail: short(clean(a.command), 160) || tool })
  // File steps (read, read_image, write, edit) never name the file in the working line (Deuce, Dec 7:
  // consumer words only — a raw "Reading some-file.txt" reads as tech, not help). Use the agent's own
  // plain description of the step when it gave one, else a fixed plain phrase. The file itself is
  // still named where it belongs: the Files panel and the finished message.
  if (tool === 'read') return mk('read', desc ? plain(short(desc, 80), 'Reading your document') : 'Reading your document')
  if (tool === 'read_image') return mk('look', desc ? plain(short(desc, 80), 'Looking at your image') : 'Looking at your image')
  if (tool === 'write') return mk('write', desc ? plain(short(desc, 80), 'Saving your document') : 'Saving your document')
  if (tool === 'edit') return mk('edit', desc ? plain(short(desc, 80), 'Updating your file') : 'Updating your file')
  if (tool === 'grep' || tool === 'glob') return mk('look', 'Looking through the files')
  if (tool === 'web_search') {
    const q = clean(a.query ?? (Array.isArray(a.queries) ? a.queries[0] : ''))
    return mk('search', q ? `Searching the web for ${plain(short(q, 70), 'what you asked about')}` : 'Searching the web')
  }
  if (tool === 'web_fetch') {
    const h = host(a.url ?? '')
    return mk('fetch', h ? `Reading ${h}` : 'Reading a web page', { detail: short(clean(a.url), 160) || tool })
  }
  if (tool === 'memory') return mk('other', 'Checking what it knows about you')
  if (tool === 'recall') return mk('look', 'Looking back at earlier conversations')
  if (tool === 'present') return mk('other', 'Sharing the finished files')
  if (tool === 'subagent') return mk('other', 'Tackling a bigger piece of the work')
  if (tool === 'wait_agent') return mk('other', 'Waiting for the rest of the work to finish')
  if (tool === 'job_output') return mk('look', 'Checking on the work in progress')
  if (tool === 'job_kill') return mk('other', 'Stopping a background task')
  if (tool === 'session_send_message') return mk('other', 'Passing part of the work along')
  if (tool.startsWith('mcp__playwright-mcp__')) {
    if (tool.endsWith('browser_snapshot')) return mk('read', 'Reading the web page')
    const h = host(a.url ?? '')
    return mk('other', h ? `Browsing ${h}` : 'Browsing the web', { detail: short(clean(a.url), 160) || tool })
  }
  if (tool.startsWith('mcp__agentlab__')) {
    const inner = tool.slice('mcp__agentlab__'.length)
    if (/^(COMPOSIO_SEARCH_TOOLS|COMPOSIO_GET_TOOL_SCHEMAS|load_tools|vault_)/.test(inner)) return mk('quiet', 'Getting ready', { quiet: true })
    return mk('other', 'Using a connected app')
  }
  if (tool.startsWith('mcp__')) return mk('other', 'Using a connected app')
  return mk('other', desc ? plain(short(desc, 80), 'Working on it') : 'Working on it')
}

/** An OpenHands-era action (older chats): the title is already plain; the task tracker carries a plan. */
export function stepFromLegacy(e: Record<string, any>, title: string, plain: Plain): StepInfo {
  const a = (e.action ?? {}) as Record<string, any>
  const tool = String(e.tool_name ?? '')
  const callId = String(e.tool_call_id ?? e.id ?? '')
  if (tool === 'task_tracker') {
    const todos = Array.isArray(a.task_list) ? a.task_list.map((t: any) => ({ content: t.title, status: t.status === 'done' ? 'completed' : t.status === 'in_progress' ? 'in_progress' : 'pending' })) : []
    return { callId, kind: 'plan', state: 'done', label: 'Updating the plan', quiet: true, plan: planOf(todos, plain) }
  }
  if (/skill/.test(tool) || tool === 'think') return { callId, kind: 'quiet', state: 'done', label: 'Getting ready', quiet: true }
  return { callId, kind: 'other', state: 'done', label: title || 'Working on it', detail: short(title, 160) }
}

// ---------------------------------------------------------------- client side

export type Progress = {
  /** The one line to show, or '' when nothing is running. */
  line: string
  plan: PlanStep[]
  /** 1-based number of the current plan step, 0 when there is no plan. */
  planStep: number
  startedAt: number | null
  steps: number
  failed: number
  /** Admin only: count of calls by kind. */
  byKind: Record<string, number>
  waiting: boolean
}

function turnItems(items: ProgressItem[]): ProgressItem[] {
  let start = -1
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.type === 'message' && it.role === 'user' && !it.systemNote) {
      start = i
      break
    }
  }
  return start < 0 ? items : items.slice(start)
}

/** A first sentence of the agent's own narration, kept only when it is short and free of paths and code. */
export function narrationLine(text: string): string {
  const t = clean(text.replace(/[*_`#>]/g, ''))
  if (!t || /[\\/]\w|https?:|\bexec\b|\.(py|js|sh)\b/.test(t)) return ''
  // COS-156 follow-up: a formatted answer (table rows, code, list/heading markup) is never a status line.
  if (/\||```|^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s)/m.test(text)) return ''
  const first = t.split(/(?<=[a-z0-9)][.!?…])\s+(?=[A-Z])|\s[—–-]\s/)[0] ?? ''
  if (first.length < 8) return ''
  return short(first.replace(/[.\s]+$/, ''), 90)
}

export function coalesceSteps(turn: ProgressItem[]): StepInfo[] {
  const order: string[] = []
  const byId = new Map<string, StepInfo>()
  for (const it of turn) {
    const s = it.step
    if (!s) continue
    const key = s.callId || it.id
    if (!byId.has(key)) order.push(key)
    const prev = byId.get(key)
    byId.set(key, prev ? { ...prev, ...s, plan: s.plan ?? prev.plan } : s)
  }
  return order.map((k) => byId.get(k)!)
}

/**
 * Engine event times are naive ISO (Python isoformat, often 6-digit microseconds) in America/New_York
 * wall time, with no zone. The agent server host is UTC, but stored times match Eastern (e.g. a message
 * sent at 8:39 PM EST is "2026-12-02T20:39:20.878863"). Date.parse treats a zone-less date-time as the
 * *browser's* local time, so a just-started job showed "13h 1m" in a UTC+8 browser (and would show "5h"
 * in UTC). Unix seconds are also accepted (mixed with milliseconds).
 */
const EVENT_TZ = 'America/New_York'

function tzWallParts(ms: number, timeZone: string): { y: number; m: number; d: number; h: number; min: number; s: number } | null {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const y = get('year')
  const m = get('month')
  const d = get('day')
  const h = get('hour')
  const min = get('minute')
  const s = get('second')
  if (![y, m, d, h, min, s].every(Number.isFinite)) return null
  return { y, m, d, h, min, s }
}

/** Instant whose wall clock in `timeZone` equals the zone-less ISO date-time. */
function parseNaiveInTimeZone(naiveIso: string, timeZone: string): number | null {
  const m = naiveIso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const h = Number(m[4])
  const min = Number(m[5])
  const s = Number(m[6] ?? 0)
  const ms = m[7] ? Number((m[7] + '000').slice(0, 3)) : 0
  const target = Date.UTC(y, mo - 1, d, h, min, s, ms)
  // Start as if the wall time were UTC, then shift by the zone's offset at that instant (repeat for DST edges).
  let guess = target
  for (let i = 0; i < 3; i++) {
    const wall = tzWallParts(guess, timeZone)
    if (!wall) return null
    const asUtc = Date.UTC(wall.y, wall.m - 1, wall.d, wall.h, wall.min, wall.s, ms)
    const delta = target - asUtc
    if (delta === 0) return guess
    guess += delta
  }
  return guess
}

function isEpochSeconds(n: number): boolean {
  // Seconds for 2001–2286 are 1e9..1e10; ms for those years are ~1e12..1e13.
  return Number.isFinite(n) && n > 0 && n < 1e11
}

export function parseEventTime(ts: string | number | null | undefined): number | null {
  if (ts == null || ts === '') return null
  if (typeof ts === 'number') {
    if (!Number.isFinite(ts)) return null
    return isEpochSeconds(ts) ? Math.round(ts * 1000) : ts
  }
  const raw = String(ts).trim()
  if (!raw) return null
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const n = Number(raw)
    if (!Number.isFinite(n)) return null
    return isEpochSeconds(n) ? Math.round(n * 1000) : n
  }
  const s = raw.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')
  if (/[zZ]|[+\-]\d{2}:?\d{2}$/.test(s)) {
    const n = Date.parse(s)
    return Number.isNaN(n) ? null : n
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    return parseNaiveInTimeZone(s, EVENT_TZ)
  }
  const n = Date.parse(s)
  return Number.isNaN(n) ? null : n
}

/** Give the page a zoned UTC ISO time so Date and fmtTime are the same in every browser timezone. */
export function normalizeEventTimestamp(ts: unknown): string {
  const n = parseEventTime(ts as string | number | null)
  return n == null ? String(ts ?? '') : new Date(n).toISOString()
}

export function deriveProgress(items: ProgressItem[], live: boolean, opts: { needsYou?: boolean } = {}): Progress {
  const turn = turnItems(items)
  const steps = coalesceSteps(turn)
  const startTs = turn.find((i) => i.type === 'message' && i.role === 'user')?.ts ?? turn[0]?.ts
  const startedAt = parseEventTime(startTs)
  const loud = steps.filter((s) => !s.quiet)
  const failed = loud.filter((s) => s.state === 'failed').length
  const byKind: Record<string, number> = {}
  for (const s of loud) byKind[s.kind] = (byKind[s.kind] ?? 0) + 1

  let plan: PlanStep[] = []
  for (const s of steps) if (s.plan?.length) plan = s.plan
  if (live && plan.length && !plan.some((p) => p.status === 'active')) {
    const firstPending = plan.findIndex((p) => p.status === 'pending')
    if (firstPending >= 0) plan = plan.map((p, i) => (i === firstPending ? { ...p, status: 'active' as const } : p))
  }
  const activeAt = plan.findIndex((p) => p.status === 'active')
  const planStep = plan.length ? (activeAt >= 0 ? activeAt + 1 : plan.every((p) => p.status === 'done') ? plan.length : 0) : 0

  let line = ''
  let waiting = false
  if (live) {
    const last = loud[loud.length - 1]
    const running = [...loud].reverse().find((s) => s.state === 'running')
    if (opts.needsYou) {
      line = 'Waiting for your answer'
      waiting = true
    } else if (running?.kind === 'queue') {
      const n = running.queue ?? 0
      line = n <= 1 ? "You're next in line. It starts as soon as a slot opens" : `Waiting in line, you're number ${n}. It starts as soon as a slot opens`
      waiting = true
    } else if (running) {
      line = running.label
    } else if (last && last.state === 'failed') {
      let streak = 0
      for (let i = loud.length - 1; i >= 0 && loud[i].state === 'failed'; i--) streak++
      line = streak >= 3 ? 'Still working through a problem' : 'Hit a snag, trying another way'
    } else {
      const lastAgentMsg = [...turn].reverse().find((i) => i.type === 'message' && i.role === 'agent')
      const nar = lastAgentMsg ? narrationLine(lastAgentMsg.text ?? '') : ''
      let lastStepAt = -1
      for (let i = turn.length - 1; i >= 0; i--) if (turn[i].step && !turn[i].step!.quiet) { lastStepAt = i; break }
      const narAt = lastAgentMsg ? turn.indexOf(lastAgentMsg) : -1
      line = nar && narAt > lastStepAt ? nar : last ? last.label : steps.length ? 'Getting ready' : 'Getting started on your request'
    }
  }
  return { line, plan, planStep, startedAt, steps: loud.length, failed, byKind, waiting }
}

export type Turn = { items: ProgressItem[]; start: number }

/** Split a thread into turns (a person's message and everything until their next one). */
export function splitTurns<T extends ProgressItem>(items: T[]): T[][] {
  const turns: T[][] = []
  let cur: T[] = []
  for (const it of items) {
    if (it.type === 'message' && it.role === 'user' && !it.systemNote && cur.some((c) => !(c.type === 'message' && c.role === 'user'))) {
      turns.push(cur)
      cur = []
    }
    cur.push(it)
  }
  if (cur.length) turns.push(cur)
  return turns
}

/** Which agent messages of a turn the customer sees as chat bubbles. Everything else is narration, shown only in the status line. */
export function visibleAgentMessageIds(turn: ProgressItem[], live: boolean): Set<string> {
  const msgs = turn.filter((i) => i.type === 'message' && i.role === 'agent' && !i.systemNote)
  const keep = new Set<string>()
  const firstStepAt = turn.findIndex((i) => i.step && !i.step.quiet)
  if (firstStepAt < 0) {
    for (const m of msgs) keep.add(m.id)
    return keep
  }
  // An acknowledgement sent before any work ("On it, I'll update you here") stays; narration between steps does not.
  const ack = msgs.find((m) => turn.indexOf(m) < firstStepAt)
  if (ack) keep.add(ack.id)
  if (!live) {
    const after = msgs.filter((m) => turn.indexOf(m) > firstStepAt)
    const final = after[after.length - 1] ?? msgs[msgs.length - 1]
    if (final) keep.add(final.id)
    // The runner appends the deliverables as a separate "Files:" message. When the worker's answer itself was not relayed again
    // as the final text (the bridge skips a final text it already streamed), that file list would be all the customer sees:
    // keep the last real answer before it too (it carries the live preview link).
    if (final && /^\s*Files:\s*\n/.test(final.text ?? '')) {
      const pool = after.length ? after : msgs
      const answer = [...pool].reverse().find((m) => m !== final && !/^\s*Files:\s*\n/.test(m.text ?? '') && (m.text ?? '').trim().length > 40)
      if (answer) keep.add(answer.id)
    }
  }
  return keep
}

/**
 * The turn did work (at least one real step) but no agent message ever landed after the first step:
 * whatever the customer sees as the "answer" is the pre-work acknowledgement, not a delivered answer.
 * A closed turn in this shape ended before its answer — it must be presented as unfinished, never as
 * a completed reply (Dec 16 2026 front-end test: a stopped turn showed "I'll verify that… before
 * answering" as if it were the final answer).
 */
export function turnEndedWithoutAnswer(turn: ProgressItem[]): boolean {
  const firstStepAt = turn.findIndex((i) => i.step && !i.step.quiet)
  if (firstStepAt < 0) return false
  return !turn.some((i, idx) => idx > firstStepAt && i.type === 'message' && i.role === 'agent' && !i.systemNote)
}

/** A few plain lines on what was done in a finished turn (never tool names or commands). */
export function summarizeTurn(turn: ProgressItem[]): string[] {
  const steps = coalesceSteps(turn).filter((s) => !s.quiet)
  if (!steps.length) return []
  const n = (k: StepInfo['kind']) => steps.filter((s) => s.kind === k).length
  const files = [...new Set(steps.filter((s) => s.kind === 'write').map((s) => s.label.replace(/^Writing /, '')))]
  const edits = [...new Set(steps.filter((s) => s.kind === 'edit').map((s) => s.label.replace(/^Updating /, '')))].filter((f) => !files.includes(f))
  const out: string[] = []
  const plan = (() => {
    let p: PlanStep[] = []
    for (const s of coalesceSteps(turn)) if (s.plan?.length) p = s.plan
    return p
  })()
  if (plan.length) out.push(...plan.slice(0, 6).map((p) => (p.status === 'done' ? '✓ ' : '• ') + p.text))
  const bits: string[] = []
  if (n('search')) bits.push(`${n('search')} web search${n('search') === 1 ? '' : 'es'}`)
  if (n('fetch')) bits.push(`${n('fetch')} web page${n('fetch') === 1 ? '' : 's'} read`)
  if (n('read')) bits.push(`${n('read')} file${n('read') === 1 ? '' : 's'} read`)
  if (files.length) bits.push(`wrote ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`)
  if (edits.length) bits.push(`updated ${edits.slice(0, 3).join(', ')}${edits.length > 3 ? ` and ${edits.length - 3} more` : ''}`)
  if (n('run')) bits.push(`${n('run')} check${n('run') === 1 ? '' : 's'}`)
  if (bits.length) out.push(`Along the way: ${bits.join(', ')}.`)
  const first = parseEventTime(turn[0]?.ts)
  const lastTs = parseEventTime(turn[turn.length - 1]?.ts)
  if (first != null && lastTs != null && lastTs - first > 5000) out.push(`Took ${fmtElapsed(lastTs - first)}.`)
  return out
}

export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

/** Clock format for the live working lines: m:ss, or h:mm:ss past an hour ("0:42", "3:12", "1:02:12"). One helper, every surface. */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const sec = String(s % 60).padStart(2, '0')
  if (s < 3600) return `${Math.floor(s / 60)}:${sec}`
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${sec}`
}
