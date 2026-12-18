import crypto from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { harness } from '@/lib/server/agent-lab-harness'
import { redactSecrets } from '@/lib/server/agent-lab'

export const FREE_CHAT_DAILY_LIMIT = 5
export const FREE_CHAT_MAX_CHARS = 2000
export const FREE_CHAT_COOKIE = 'tv_fc_v1'
export const FREE_CHAT_CUSTOMER = 'free-chat'

const HOST_JOBS = '/opt/agent/workspace/jobs/'
const HARD_TURN_TIMEOUT_MS = 55_000

export type FreeChatSession = {
  vid: string
  chatId: string
  day: string
  used: number
}

export type FreeChatSource = {
  title: string
  url: string
  domain: string
}

export type FreeChatActivity = {
  id: string
  kind: 'thinking' | 'search' | 'fetch' | 'writing'
  label: string
  detail?: string
  done: boolean
}

const g = globalThis as typeof globalThis & {
  __transovoFreeChatIpCounts?: Map<string, { day: string; count: number }>
  __transovoFreeChatVidCounts?: Map<string, { day: string; count: number }>
}
const ipCounts = (g.__transovoFreeChatIpCounts ??= new Map())
const vidCounts = (g.__transovoFreeChatVidCounts ??= new Map())

function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

function hmacSecret(): string {
  return (
    process.env.FREE_CHAT_COOKIE_SECRET?.trim() ||
    process.env.AGENT_LAB_TOKEN?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    'transovo-free-chat-v1-fallback'
  )
}

function signPayload(b64: string): string {
  return crypto.createHmac('sha256', hmacSecret()).update(b64).digest('base64url')
}

export function encodeSessionCookie(s: FreeChatSession): string {
  const b64 = Buffer.from(JSON.stringify(s), 'utf8').toString('base64url')
  return `${b64}.${signPayload(b64)}`
}

export function decodeSessionCookie(raw: string | undefined): FreeChatSession | null {
  if (!raw) return null
  const dot = raw.indexOf('.')
  if (dot <= 0) return null
  const b64 = raw.slice(0, dot)
  const sig = raw.slice(dot + 1)
  const expected = signPayload(b64)
  if (sig.length !== expected.length) return null
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'))
    if (
      typeof parsed?.vid !== 'string' ||
      typeof parsed?.chatId !== 'string' ||
      typeof parsed?.day !== 'string' ||
      typeof parsed?.used !== 'number'
    ) {
      return null
    }
    if (!/^[0-9a-f-]{36}$/.test(parsed.chatId)) return null
    return parsed as FreeChatSession
  } catch {
    return null
  }
}

export function clientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for')
  if (fwd) {
    const first = fwd.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const real = request.headers.get('x-real-ip')?.trim()
  if (real) return real.slice(0, 64)
  return 'unknown'
}

function pruneOldEntries(map: Map<string, { day: string; count: number }>, today: string) {
  if (map.size < 2000) return
  for (const [k, v] of map) {
    if (v.day !== today) map.delete(k)
  }
}

export function getOrCreateSession(request: NextRequest): { session: FreeChatSession; ip: string; effectiveUsed: number; remaining: number } {
  const today = utcDay()
  const ip = clientIp(request)
  pruneOldEntries(ipCounts, today)
  pruneOldEntries(vidCounts, today)

  const decoded = decodeSessionCookie(request.cookies.get(FREE_CHAT_COOKIE)?.value)
  let session: FreeChatSession
  if (decoded) {
    session = decoded.day === today ? decoded : { ...decoded, day: today, used: 0 }
  } else {
    session = {
      vid: crypto.randomUUID(),
      chatId: crypto.randomUUID(),
      day: today,
      used: 0,
    }
  }

  const ipEntry = ipCounts.get(ip)
  const ipUsed = ipEntry && ipEntry.day === today ? ipEntry.count : 0
  const vidEntry = vidCounts.get(session.vid)
  const vidUsed = vidEntry && vidEntry.day === today ? vidEntry.count : 0

  const effectiveUsed = Math.max(session.used, vidUsed, ip === 'unknown' ? 0 : ipUsed)
  const remaining = Math.max(0, FREE_CHAT_DAILY_LIMIT - effectiveUsed)
  return { session: { ...session, used: effectiveUsed }, ip, effectiveUsed, remaining }
}

export function recordTurnUsage(session: FreeChatSession, ip: string): { session: FreeChatSession; remaining: number } {
  const today = utcDay()
  const nextUsed = session.used + 1
  vidCounts.set(session.vid, { day: today, count: nextUsed })
  if (ip !== 'unknown') {
    const cur = ipCounts.get(ip)
    const curCount = cur && cur.day === today ? cur.count : 0
    ipCounts.set(ip, { day: today, count: Math.max(curCount + 1, nextUsed) })
  }
  const updated: FreeChatSession = { ...session, day: today, used: nextUsed }
  return { session: updated, remaining: Math.max(0, FREE_CHAT_DAILY_LIMIT - nextUsed) }
}

export function setSessionCookie(res: NextResponse | Response, session: FreeChatSession): void {
  const val = encodeSessionCookie(session)
  const isProd = process.env.NODE_ENV === 'production'
  const cookie = [
    `${FREE_CHAT_COOKIE}=${val}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`,
    ...(isProd ? ['Secure'] : []),
  ].join('; ')
  res.headers.append('Set-Cookie', cookie)
}

export function domainOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function extractSourcesFromText(text: string): FreeChatSource[] {
  const found: FreeChatSource[] = []
  const seen = new Set<string>()
  const add = (url: string, title?: string) => {
    const cleanUrl = url.replace(/[),.;\]]+$/, '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return
    if (seen.has(cleanUrl)) return
    const domain = domainOf(cleanUrl)
    if (!domain || domain === '127.0.0.1' || domain === 'localhost') return
    seen.add(cleanUrl)
    const cleanTitle = (title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || domain
    found.push({ title: cleanTitle, url: cleanUrl, domain })
  }

  // 1. Try JSON structure (SearXNG / search CLI JSON output)
  try {
    const parsed = JSON.parse(text)
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.results) ? parsed.results : []
    for (const r of arr) {
      if (typeof r?.url === 'string') add(r.url, typeof r.title === 'string' ? r.title : undefined)
    }
  } catch {
    // not pure JSON
  }

  // 2. Markdown links [Title](https://...)
  for (const m of text.matchAll(/\[([^\]]{2,140})\]\((https?:\/\/[^\s)]+)\)/g)) {
    const label = m[1].trim()
    add(m[2], /^\d+$/.test(label) ? domainOf(m[2]) : label)
  }

  // 3. Bare URLs
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'\])]+/g)) {
    add(m[0])
  }

  return found.slice(0, 12)
}

function contentBlocksText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((b: any) => b && (b.type === 'text' || typeof b.text === 'string'))
    .map((b: any) => String(b.text ?? ''))
    .join('\n')
}

export async function streamFreeChatTurn(opts: {
  chatId: string
  message: string
  signal: AbortSignal
  onActivity: (a: FreeChatActivity) => void
  onSource: (s: FreeChatSource) => void
  onDelta: (fullText: string) => void
}): Promise<{ text: string; sources: FreeChatSource[]; elapsedMs: number }> {
  const startedAt = Date.now()
  const c = await harness(opts.chatId, { customer: FREE_CHAT_CUSTOMER, main: false })
  if (c.fresh) {
    const created = await c.remote.session.create({ cwd: HOST_JOBS + opts.chatId, sessionId: c.sessionId })
    if (!created?.ok) {
      throw new Error(created?.error?.message || 'Could not start free chat session')
    }
  }

  const turnAbort = new AbortController()
  const onParentAbort = () => turnAbort.abort()
  opts.signal.addEventListener('abort', onParentAbort, { once: true })

  const hardTimer = setTimeout(() => {
    void c.remote.session.cancel({ sessionId: c.sessionId }).catch(() => {})
    turnAbort.abort()
  }, HARD_TURN_TIMEOUT_MS)

  const sourcesByUrl = new Map<string, FreeChatSource>()
  const addSources = (list: FreeChatSource[]) => {
    for (const s of list) {
      if (!sourcesByUrl.has(s.url)) {
        sourcesByUrl.set(s.url, s)
        opts.onSource(s)
      }
    }
  }

  const activeTools = new Map<string, FreeChatActivity>()
  let liveDraft = ''
  let finalText = ''
  let writingSignaled = false
  let sawTurnStart = false

  opts.onActivity({ id: 'think', kind: 'thinking', label: 'Thinking…', done: false })

  // Open push stream BEFORE sending prompt so zero events or deltas can be missed.
  const follow = c.remote.session.follow(
    { address: { kind: 'session', sessionId: c.sessionId }, assistantStream: true, activate: true, maxMessages: 1 },
    turnAbort.signal,
  )

  const requestId = `fc-${crypto.randomUUID()}`
  const promptPromise = c.remote.session.prompt({
    sessionId: c.sessionId,
    content: [{ type: 'text', text: opts.message }],
    requestId,
    mode: 'queue',
  })

  try {
    const promptRes = await promptPromise
    if (!promptRes?.ok) {
      throw new Error(promptRes?.error?.message || 'Could not send message')
    }

    for await (const frame of follow) {
      if (turnAbort.signal.aborted) break

      if (frame.type === 'assistant-stream') {
        const fr = frame.frame
        if (fr.type === 'start') {
          liveDraft = ''
        } else if (fr.type === 'chunk' && fr.chunk?.type === 'text-delta') {
          const piece = String(fr.chunk.text ?? '')
          if (piece) {
            if (!writingSignaled) {
              writingSignaled = true
              opts.onActivity({ id: 'think', kind: 'thinking', label: 'Thinking…', done: true })
              opts.onActivity({ id: 'synth', kind: 'writing', label: 'Writing answer…', done: false })
            }
            liveDraft += piece
            opts.onDelta(redactSecrets(liveDraft))
          }
        }
        continue
      }

      if (frame.type !== 'event') continue
      const e = frame.event
      if (!e || typeof e !== 'object') continue

      if (e.type === 'turn/start') {
        sawTurnStart = true
        continue
      }

      if (e.type === 'assistant/message') {
        const blocks = Array.isArray(e.data?.message?.content) ? e.data.message.content : []
        const text = contentBlocksText(blocks).trim()
        const calls = blocks.filter((b: any) => b?.type === 'tool-call')
        if (calls.length > 0) {
          opts.onActivity({ id: 'think', kind: 'thinking', label: 'Thinking…', done: true })
          for (const b of calls) {
            const callId = String(b.id ?? crypto.randomUUID())
            let args: Record<string, any> = {}
            try {
              args = typeof b.arguments === 'string' ? JSON.parse(b.arguments || '{}') : (b.arguments ?? {})
            } catch {
              args = {}
            }
            const toolName = String(b.name ?? '')
            let act: FreeChatActivity
            if (toolName.includes('search')) {
              const q = String(args.query ?? args.q ?? '').trim()
              act = {
                id: callId,
                kind: 'search',
                label: q ? `Searching: ${q.slice(0, 72)}` : 'Searching the web…',
                detail: q || undefined,
                done: false,
              }
            } else if (toolName.includes('fetch')) {
              const url = String(args.url ?? '').trim()
              const dom = domainOf(url)
              act = {
                id: callId,
                kind: 'fetch',
                label: dom ? `Reading ${dom}…` : 'Reading page…',
                detail: url || undefined,
                done: false,
              }
              if (url && dom) addSources([{ title: dom, url, domain: dom }])
            } else {
              act = {
                id: callId,
                kind: 'thinking',
                label: 'Checking sources…',
                done: false,
              }
            }
            activeTools.set(callId, act)
            opts.onActivity(act)
          }
        } else if (text) {
          finalText = redactSecrets(text)
          opts.onDelta(finalText)
        }
        continue
      }

      if (e.type === 'tool/result') {
        const callId = String(e.data?.message?.toolCallId ?? '')
        const prev = activeTools.get(callId)
        if (prev) {
          const doneAct: FreeChatActivity = { ...prev, done: true }
          activeTools.set(callId, doneAct)
          opts.onActivity(doneAct)
        }
        const raw = contentBlocksText(e.data?.message?.content)
        if (raw) {
          addSources(extractSourcesFromText(raw))
        }
        continue
      }

      if (e.type === 'turn/end') {
        if (sawTurnStart || finalText || liveDraft) {
          break
        }
      }
    }
  } finally {
    clearTimeout(hardTimer)
    opts.signal.removeEventListener('abort', onParentAbort)
    turnAbort.abort()
  }

  const answer = (finalText || redactSecrets(liveDraft)).trim()
  if (answer) {
    addSources(extractSourcesFromText(answer))
  }
  opts.onActivity({ id: 'think', kind: 'thinking', label: 'Thinking…', done: true })
  if (writingSignaled) {
    opts.onActivity({ id: 'synth', kind: 'writing', label: 'Writing answer…', done: true })
  }

  return {
    text: answer || 'I ran into a brief hiccup finishing that answer. Please try asking again.',
    sources: [...sourcesByUrl.values()].slice(0, 8),
    elapsedMs: Date.now() - startedAt,
  }
}
