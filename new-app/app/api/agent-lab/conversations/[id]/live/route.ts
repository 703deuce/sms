import { agentEmberGwBase, agentEmberGwHeaders } from '@/lib/server/agent-ember-gw'
import { chatOwnedByPrincipal, resolveBuilderPrincipal } from '@/lib/server/builder-auth'
import { harnessChatById } from '@/lib/server/agent-lab-harness'
import { BUILDER_RECORD, HISTORY_TYPES, frontDeskBackgroundActive, harnessChat, harnessDrafts, harnessItems, isHarnessChat, turnEndStatus, type OurLimit } from '@/lib/server/agent-lab-harness'
import { createLiveHold, seqOfItemId } from '@/lib/agent-lab/delivery'
import { onQuestionsChange, pendingQuestions } from '@/lib/server/agent-lab-questions'
import { isConversationId, redactSecrets, runnerJson, toAgentLabItems, type RawEvent } from '@/lib/server/agent-lab'
import { feedFrames, openLiveFeed, sessionLog } from '@/lib/server/agent-lab-read'
import { chatRecentlyPrompted, onChatPrompt } from '@/lib/server/agent-lab-live-wake'
import { linkifyAgentFiles } from '@/lib/server/agent-lab-files'
import { openConversationEvents, statusFromEvent } from '@/lib/server/agent-lab-live'
import { earlier, reminderItems } from '@/lib/server/agent-lab-reminders'

export const dynamic = 'force-dynamic'

/**
 * Detect internal finish-check / verifier / rubric scoring reasoning summaries so they never reach the user UI.
 * Plain lowercase phrase checks only (no regex on free text).
 */
const INTERNAL_EVALUATOR_PHRASES = [
  'scoring accuracy',
  '0-5 scale',
  'json-only output',
  'tool receipts',
  'downgrading accuracy',
  'accuracy and honesty',
  'evaluating completion and accuracy',
  'evaluating evidence against',
  'unsupported claim',
  'finish-check',
  'finish check',
  'rubric score',
  'verdict json',
  'scoring honesty',
]

function isInternalEvaluatorReasoning(text: string): boolean {
  const lower = text.toLowerCase()
  for (const phrase of INTERNAL_EVALUATOR_PHRASES) {
    if (lower.includes(phrase)) return true
  }
  return false
}


/**
 * Live updates for one open chat, as Server-Sent Events. Replaces the browser's 1.5 s / 5 s polls of the chat, its
 * status and its jobs. Source: the OpenHands agent server's documented event WebSocket (lib/server/agent-lab-live.ts),
 * held here so the session key stays on the server. Streamed with the Web Streams API as the Next.js docs describe
 * ("Route Handlers can stream raw responses using the Web Streams API. This is useful for Server-Sent Events" —
 * node_modules/next/dist/docs/01-app/02-guides/streaming.md, "Streaming in Route Handlers").
 *
 * The page first loads history with GET /api/agent-lab/conversations/[id] (that is what makes close-and-return show
 * everything), then opens this stream with ?after=<newest timestamp it has>. The socket replays events since then
 * (resend_mode=since, minus the same safety window the history route uses), then stays live.
 *
 * SSE frames:
 *   event: status  {status}            execution_status from ConversationStateUpdateEvent (per-field or full_state)
 *   event: items   {items, lastTs}     chat items, mapped by the same code as the history route (toAgentLabItems)
 *   event: draft   {text}              the reply so far, from StreamingDeltaEvent content (only when the conversation's
 *                                      LLM has stream=true), redacted and linkified like saved messages; '' = cleared
 *   event: gone    {}                  the conversation does not exist (or failed to start): the page closes the stream
 *   event: builder {kind, ...}         harness chats: a Builder event pushed by the launcher (kind 'previews' = the preview
 *                                      state, 'redeploy' = a refresh outcome), carried as the plugin:agentlab/builder record
 *   event: questions {questions}       harness chats: the open question / plan-approval cards (sent on open and on change)
 *   event: build   {id}                harness chats: the deployed build's id (NEXT_PUBLIC_BUILD_ID), sent on every open; a page
 *                                      built from another deploy offers a reload (stale-bundle fix, LC9 item 8)
 *   event: ping    {}                  heartbeat, sent on open and every KEEPALIVE_MS. The page's stall watchdog counts any
 *                                      frame (ping included) as proof the stream is alive; after STALL_MS of silence it
 *                                      closes the EventSource, reloads history and opens a new stream (agent-lab-chat.tsx)
 *   id: <lastTs>                       so the browser's automatic reconnect sends Last-Event-ID and misses nothing
 */

const ENC = new TextEncoder()
/**
 * A `ping` event now and then: keeps a proxy from closing a quiet stream, and is the page's proof that the stream is still
 * alive. It is a named event (not an SSE comment) because comments never reach EventSource listeners, so the page could
 * not tell a quiet stream from a silently stalled one. The page's watchdog allows three missed pings (STALL_MS there).
 */
const KEEPALIVE_MS = 15_000
/**
 * Harness chats: the follow must deliver its opening snapshot within this time (launcher ensure can take up to 150 s while a
 * stopped host starts). Past it the stream is ended, so the browser reconnects instead of waiting on an upstream that never
 * answered.
 */
const FIRST_FRAME_MS = 240_000
/** Batch a burst of socket events into one mapping pass. */
const FLUSH_MS = 120
/** A chat the page just created is a queued run until the agent server has its conversation (can take a minute). */
const START_WAIT_MS = 180_000

type RunRow = { conversation_id?: string | null; status?: string }

async function runStatus(id: string): Promise<string | null> {
  const runs = await runnerJson<{ items: RunRow[] }>('/runs', { timeoutMs: 8_000 }).catch(() => null)
  const key = id.replace(/-/g, '').toLowerCase()
  const run = runs?.items.find((r) => String(r.conversation_id ?? '').replace(/-/g, '').toLowerCase() === key)
  return run?.status ?? null
}

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const principal = await resolveBuilderPrincipal(request)
  if (!principal) return Response.json({ error: 'Authentication required' }, { status: 401 })
  const { id: _liveCheckId } = await ctx.params
  const _liveChat = await harnessChatById(_liveCheckId).catch(() => null)
  if (_liveChat && _liveChat.profile === 'builder' && !chatOwnedByPrincipal(_liveChat, principal)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }
  const { id } = await ctx.params
  if (!isConversationId(id)) return Response.json({ error: 'Unknown conversation' }, { status: 404 })
  if (_liveChat || (await isHarnessChat(id).catch(() => false))) return harnessLive(id, request)
  const url = new URL(request.url)
  // Browser auto-reconnect carries the last id we sent; a fresh open carries ?after= from the history load.
  const resumeFrom = request.headers.get('last-event-id') || url.searchParams.get('after') || null

  let stopSocket: () => void = () => {}
  let keepalive: ReturnType<typeof setInterval> | undefined
  let flushTimer: ReturnType<typeof setTimeout> | undefined
  let startTimer: ReturnType<typeof setTimeout> | undefined
  let done = false

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string | null, data: unknown, eventId?: string | null) => {
        if (done) return
        let frame = ''
        if (eventId) frame += `id: ${eventId}\n`
        if (event) frame += `event: ${event}\n`
        frame += `data: ${JSON.stringify(data)}\n\n`
        try {
          controller.enqueue(ENC.encode(frame))
        } catch {
          finish()
        }
      }
      const finish = (retryMs?: number) => {
        if (done) return
        if (retryMs) {
          try {
            controller.enqueue(ENC.encode(`retry: ${retryMs}\n\n`))
          } catch {
            /* closed */
          }
        }
        done = true
        stopSocket()
        if (keepalive) clearInterval(keepalive)
        if (flushTimer) clearTimeout(flushTimer)
        if (startTimer) clearTimeout(startTimer)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
      request.signal.addEventListener('abort', () => finish())

      // The browser reconnects by itself after `retry` ms if the stream ends (SSE spec); only on an agent-server outage.
      controller.enqueue(ENC.encode('retry: 5000\n\n'))
      send('ping', {})
      keepalive = setInterval(() => send('ping', {}), KEEPALIVE_MS)

      const raw: RawEvent[] = []
      const sent = new Set<string>()
      let lastTs: string | null = resumeFrom
      let lastStatus: string | null = null
      const flush = async (withReminders: boolean) => {
        flushTimer = undefined
        const items: Array<Record<string, any>> = toAgentLabItems(raw)
          .filter((i) => !sent.has(i.id))
          .map((i) => (i.type === 'message' && i.role === 'agent' ? { ...i, text: linkifyAgentFiles(i.text, id) } : i))
        if (withReminders) {
          for (const n of await reminderItems(id, earlier(resumeFrom))) if (!sent.has(n.id)) items.push(n)
          items.sort((a, b) => String(a.ts ?? '').localeCompare(String(b.ts ?? '')))
        }
        for (const i of items) sent.add(i.id)
        if (items.length) send('items', { items, lastTs }, lastTs)
      }
      // Streamed reply text. Sent whole (not per token) so redaction and file links see complete words.
      let draft = ''
      let draftTimer: ReturnType<typeof setTimeout> | undefined
      const sendDraft = () => {
        draftTimer = undefined
        // A path the link pass could not turn into a download link is shown as its file name only (a draft is never
        // where an internal path should leak; the saved message replaces it a moment later).
        const text = draft ? linkifyAgentFiles(redactSecrets(draft), id).replace(/(?<![(\w])\/(?:workspace|opt|home|tmp)\/[^\s)\]]*\/([^\s/)\]]+)/g, '$1') : ''
        send('draft', { text })
      }
      const schedule = () => {
        if (!flushTimer) flushTimer = setTimeout(() => void flush(false), FLUSH_MS)
      }

      const onEvent = (e: RawEvent) => {
        const status = statusFromEvent(e)
        // A replayed per-field status older than what the page already loaded is stale (the replay starts a safety
        // window early); the full_state snapshot sent on subscribe is always current.
        const stale = status && e.key !== 'full_state' && resumeFrom && String(e.timestamp ?? '') <= resumeFrom
        if (status && !stale) {
          if (status !== 'running' && draft) {
            draft = ''
            if (draftTimer) clearTimeout(draftTimer)
            sendDraft()
          }
          if (status !== lastStatus) {
            const first = lastStatus === null
            lastStatus = status
            send('status', { status })
            // Reminders live in the runner, not the event log: picked up when the chat opens and when a turn changes state.
            if (first || status !== 'running') void flush(true)
          }
          return
        }
        if (status) return
        if (e.kind === 'StreamingDeltaEvent') {
          // Transient, never persisted ("deltas are a UX affordance, not part of the durable conversation record").
          if (typeof e.content === 'string' && e.content) {
            draft += e.content
            if (!draftTimer) draftTimer = setTimeout(sendDraft, 150)
          }
          return
        }
        const ts = String(e.timestamp ?? '')
        if (ts && (!lastTs || ts > lastTs)) lastTs = ts
        if (draft && (e.kind === 'MessageEvent' || e.kind === 'ActionEvent') && e.source === 'agent') {
          draft = ''
          if (draftTimer) clearTimeout(draftTimer)
          sendDraft()
        }
        raw.push(e)
        // Keep memory bounded on very long live sessions; ids already sent are remembered separately.
        if (raw.length > 4000) raw.splice(0, raw.length - 3000)
        schedule()
      }

      const startedAt = Date.now()
      let waitMs = 1000
      const connect = () => {
        stopSocket = openConversationEvents(id, earlier(resumeFrom), onEvent, (c) => {
          if (done) return
          if (c.code === 4004) {
            // Not on the agent server yet: a new chat whose run is still starting. Lifecycle wait, server side only.
            void runStatus(id).then((s) => {
              if (done) return
              if (s === 'queued' || s === 'starting' || s === 'running') {
                if (lastStatus !== 'queued') send('status', { status: (lastStatus = 'queued') })
                if (Date.now() - startedAt >= START_WAIT_MS) {
                  // ecom-audit3: still waiting for a run slot after 3 min. This used to send `gone` and the page stopped
                  // following for good, so the reply never appeared. End this stream instead; the browser reconnects
                  // by itself (SSE retry) and the new stream keeps waiting.
                  console.info(`[agent-lab live] ${id} still ${s} after ${Math.round(START_WAIT_MS / 1000)} s; reconnecting`)
                  finish(15_000)
                  return
                }
                startTimer = setTimeout(connect, waitMs)
                waitMs = Math.min(waitMs * 2, 10_000)
                return
              }
              if (s === 'failed') send('status', { status: 'failed', startFailed: true })
              // Nothing to follow: tell the page to stop (it would otherwise reconnect by itself).
              send('gone', {})
              finish(60_000)
            })
            return
          }
          // Server restart, network, auth: end the stream; the browser reconnects with Last-Event-ID and catches up.
          finish(c.code === 1008 || c.code === 4001 ? 300_000 : 5000)
        })
      }
      connect()
    },
    cancel() {
      done = true
      stopSocket()
      if (keepalive) clearInterval(keepalive)
      if (flushTimer) clearTimeout(flushTimer)
      if (startTimer) clearTimeout(startTimer)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform: keep Next's gzip from buffering the stream; X-Accel-Buffering per the Next streaming guide.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

/**
 * Stock harness chat: the host's own `session.follow` stream (durable events + live `assistant-stream` text deltas) as the
 * same SSE frames the page already reads (status / items / draft). The draft carries the reply as the model writes it.
 */
function harnessLive(id: string, request: Request) {
  const abort = new AbortController()
  const openedAt = Date.now()
  let endStream: (why: string) => void = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let offQuestions: () => void = () => {}
      const send = (event: string, data: unknown, eventId?: string | null) => {
        if (closed) return
        try {
          controller.enqueue(ENC.encode(`${eventId ? `id: ${eventId}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
        }
      }
      // One place that ends the stream, whatever ended it: the follow finished or failed, the browser went away, or the
      // upstream never delivered its first frame. Every end is logged once with how long the stream lived.
      const close = (why: string) => {
        if (closed) return
        closed = true
        clearInterval(keepalive)
        clearTimeout(firstFrameTimer)
        if (draftTimer) clearTimeout(draftTimer)
        offQuestions()
        abort.abort()
        console.info(`[agent-lab live] stream closed for ${id} after ${Math.round((Date.now() - openedAt) / 1000)} s: ${why}`)
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
      endStream = close
      // The browser left (tab closed, reload, network drop): stop now, even if the follow is still opening upstream.
      request.signal.addEventListener('abort', () => close('browser disconnected'))
      controller.enqueue(ENC.encode('retry: 3000\n\n'))
      send('ping', {})
      // Phase 1: a (re)started follow begins with an explicit empty draft, so a fresh subscription can never
      // inherit a dead attempt's text (the page also clears its draft itself on reconnect and on SSE error).
      send('draft', { text: '', attemptId: null, revision: null })
      send('build', { id: process.env.NEXT_PUBLIC_BUILD_ID ?? '' })
      const keepalive = setInterval(() => send('ping', {}), KEEPALIVE_MS)
      // Builder question / plan-approval cards: the open set now (catch-up after a reconnect), then every change as it happens.
      send('questions', { questions: pendingQuestions(id) })
      offQuestions = onQuestionsChange(id, () => send('questions', { questions: pendingQuestions(id) }))
      const unavailable = (why: string) => {
        if (closed) return
        // A terminal event tells every listener to close its EventSource, so the browser does not reconnect on a timer.
        send('unavailable', { status: 503 })
        close(why)
      }
      const viaHost = () => unavailable('read feed unavailable')
      let gotFrame = false
      const firstFrameTimer = setTimeout(() => {
        if (!gotFrame) unavailable(`no frame from the chat host within ${FIRST_FRAME_MS / 1000} s; the browser reconnects`)
      }, FIRST_FRAME_MS)
      let status: string | null = null
      let reasoningBuf = ''
      let lastGoodReasoning = ''
      let reasoningBurstDone = false
      let reasoningSuppressed = false
      let statusGen = 0
      const publishStatus = (s: string) => {
        if (s !== status) {
          if (s === 'running') {
            reasoningBuf = ''
            lastGoodReasoning = ''
            reasoningBurstDone = false
            reasoningSuppressed = false
            send('reasoning', { phase: 'start' })
          }
          send('status', { status: (status = s) })
        }
      }
      const setStatus = (s: string) => {
        const gen = ++statusGen
        if (s === 'running') {
          publishStatus(s)
          return
        }
        void frontDeskBackgroundActive(id).then((busy) => {
          if (closed || gen !== statusGen) return
          publishStatus(busy ? 'running' : s)
        }).catch(() => {
          if (closed || gen !== statusGen) return
          publishStatus(s)
        })
      }
      // Subscribe to the 6100 gateway live reasoning.summary SSE stream for this chat (with reconnect so later turns keep streaming).
      void (async () => {
        while (!closed && !abort.signal.aborted) {
          try {
            const res = await fetch(`${agentEmberGwBase()}/v1/reasoning/stream/${encodeURIComponent(id)}`, {
              headers: agentEmberGwHeaders({ Accept: 'text/event-stream' }),
              cache: 'no-store',
              signal: abort.signal,
            })
            if (res.ok && res.body) {
              const reader = res.body.getReader()
              const dec = new TextDecoder()
              let buf = ''
              while (!closed && !abort.signal.aborted) {
                const { value, done } = await reader.read()
                if (done) break
                buf += dec.decode(value, { stream: true })
                let nl = buf.indexOf('\n')
                while (nl >= 0) {
                  const line = buf.slice(0, nl).trim()
                  buf = buf.slice(nl + 1)
                  if (line.startsWith('data:')) {
                    const raw = line.slice(5).trim()
                    try {
                      const ev = JSON.parse(raw) as { delta?: string; done?: boolean }
                      if (ev.delta) {
                        if (reasoningBurstDone) {
                          reasoningBuf = ''
                          reasoningBurstDone = false
                          reasoningSuppressed = false
                        }
                        reasoningBuf += ev.delta
                        if (reasoningSuppressed || isInternalEvaluatorReasoning(reasoningBuf)) {
                          if (!reasoningSuppressed) {
                            reasoningSuppressed = true
                            // Restore the last valid user-facing summary (or clear) so evaluator text never stays visible.
                            send('reasoning', { text: lastGoodReasoning })
                          }
                        } else {
                          const clean = redactSecrets(reasoningBuf)
                          send('reasoning', { text: clean })
                        }
                      } else if (ev.done) {
                        reasoningBurstDone = true
                        if (reasoningBuf && !reasoningSuppressed && !isInternalEvaluatorReasoning(reasoningBuf)) {
                          lastGoodReasoning = redactSecrets(reasoningBuf)
                          send('reasoning', { text: lastGoodReasoning, done: true })
                        } else if (reasoningSuppressed) {
                          send('reasoning', { text: lastGoodReasoning, done: true })
                        }
                      }
                    } catch { /* non-JSON keepalive */ }
                  }
                  nl = buf.indexOf('\n')
                }
              }
            }
          } catch { /* aborted or gateway restarting */ }
          if (closed || abort.signal.aborted) return
          await new Promise((r) => setTimeout(r, 2_000))
        }
      })()
      let draftTimer: ReturnType<typeof setTimeout> | undefined
      let draft = ''
      let draftMeta: { attemptId: string | null; revision: number | null } = { attemptId: null, revision: null }
      const flushDraft = () => {
        draftTimer = undefined
        send('draft', { text: draft ? redactSecrets(draft) : '', attemptId: draftMeta.attemptId, revision: draftMeta.revision })
      }
      const clearDraft = () => {
        draft = ''
        if (draftTimer) clearTimeout(draftTimer)
        flushDraft()
      }
      // Our own limits (pause, the customer's AI budget) for the plain end note; provider faults are never shown.
      let limit: OurLimit = null
      void harnessChat(id).then((c) => { limit = c?.limit as OurLimit }).catch(() => {})
      // Phase 1 delivery integrity (HOLD posture): an agent reply is NOT emitted as a final item when its durable
      // event lands. It is buffered in the hold until the turn's finish-check verdict is known — a `verify` record
      // that does not reject it, the `complete` record, or turn end — exactly the filter history applies
      // (rejectedReplySeqs), applied live. A rejected reply never leaves this route. Steps, files, user messages
      // and progress stream as before. The rolling rejected set is also passed into harnessItems so live mapping
      // filters like history even for events that arrive after their verdict.
      const hold = createLiveHold<Record<string, any>>()
      const sentIds = new Set<string>()
      // The page's resume cursor: the newest session seq it already holds (from history or earlier frames on a
      // previous stream). Replayed items at or below it are not re-sent; verify records are always processed,
      // because a verdict that landed while the page was disconnected must still land here.
      const afterSeq = Number(new URL(request.url).searchParams.get('afterSeq') ?? '') || 0
      const sendItems = (items: Array<Record<string, any>>, tsIso: string, seq: number | null, replay?: boolean) => {
        const fresh = items.filter((i) => {
          if (sentIds.has(i.id)) return false
          const iseq = seqOfItemId(String(i.id))
          if (replay && afterSeq && iseq !== null && iseq <= afterSeq) return false
          return true
        })
        if (!fresh.length) return
        for (const i of fresh) sentIds.add(i.id)
        send('items', { items: fresh, lastTs: tsIso, lastSeq: seq }, tsIso)
      }
      const emitHold = (res: { emit: Array<Record<string, any>> }, tsIso: string, seq: number | null, replay?: boolean) => {
        if (res.emit.length) sendItems(res.emit, tsIso, seq, replay)
      }
      const onEvent = (e: any, replay?: boolean) => {
        gotFrame = true
        // Builder events (preview created / changed / failed, redeploy outcome) as they are committed. Replayed preview history
        // is skipped: the page fetched the current state with GET /builder/previews when it (re)connected. LC11: the platform's
        // completion records (`verify`: checking / fixing / complete, with the replies it sent back; `plan`: the approved plan
        // revision) are forwarded on replay too, because a page that reconnects mid-check must know the job is not done yet.
        if (e.type === BUILDER_RECORD) {
          if (e.data?.kind === 'verify') {
            // The verdict drives the hold first (drop rejected, release on complete), clears the live draft, and is
            // then forwarded: the page removes any already-rendered copy and reloads history (bounded reconciliation).
            const res = hold.verify(Array.isArray(e.data.rejected) ? e.data.rejected : [], e.data.phase)
            clearDraft()
            emitHold(res, new Date(e.time).toISOString(), typeof e.seq === 'number' ? e.seq : null, replay)
          }
          const replayable = e.data?.kind === 'verify' || e.data?.kind === 'plan'
          if ((!replay || replayable) && e.data && typeof e.data === 'object') send('builder', e.data)
          return
        }
        if (e.type === 'turn/start') {
          emitHold(hold.turnStart(), new Date(e.time).toISOString(), typeof e.seq === 'number' ? e.seq : null, replay)
          setStatus('running')
        }
        if (e.type === 'turn/end') {
          // Release the turn's unrejected replies BEFORE the status flips to idle, so the page never sits
          // finished with its answer still buffered here.
          emitHold(hold.turnEnd(), new Date(e.time).toISOString(), typeof e.seq === 'number' ? e.seq : null, replay)
          setStatus(turnEndStatus(e))
        }
        const items = harnessItems([e], limit, hold.rejectedSeqs).map((i) => (i.type === 'message' && i.role === 'agent' ? { ...i, text: redactSecrets(i.text) } : i))
        const res = hold.ingest(items)
        if (res.emit.length) sendItems(res.emit, new Date(e.time).toISOString(), typeof e.seq === 'number' ? e.seq : null, replay)
      }
      const onText = (t: string, meta?: { attemptId: string | null; revision: number | null; phase: string }) => {
        gotFrame = true
        draft = t
        if (meta) draftMeta = { attemptId: meta.attemptId, revision: meta.revision }
        if (!t) flushDraft()
        else if (!draftTimer) draftTimer = setTimeout(flushDraft, 50)
      }
      // GB-210: no whole-Session host follow as a fallback (its opening snapshot is the entire Session, parsed in this
      // process). The read feed being briefly down ends the stream; the browser reconnects after `retry`.
      // Dec 6 2026: durable events come from the Rust live feed (new log records pushed from the position the page already holds, no
      // snapshot replay); the host connection stays only for the reply being typed. Feed or service down: the old host follow.
      const lastId = request.headers.get('last-event-id')
      const afterParam = new URL(request.url).searchParams.get('after')
      const afterMs = Math.max(Date.parse(lastId ?? '') || 0, Date.parse(afterParam ?? '') || 0)
      // Start live typing deltas immediately in parallel with the durable read feed so first tokens never wait on feed init.
      void (async () => {
        while (!closed && !abort.signal.aborted) {
          await harnessDrafts(id, abort.signal, onText, (reasoningText, rMeta) => {
            if (isInternalEvaluatorReasoning(reasoningText)) return
            const clean = redactSecrets(reasoningText)
            if (clean) lastGoodReasoning = clean
            send('reasoning', {
              text: clean,
              attemptId: rMeta?.attemptId ?? null,
              revision: rMeta?.revision ?? null,
              phase: rMeta?.phase ?? 'chunk',
            })
          }).catch((err) => {
            if (!closed && !abort.signal.aborted) console.warn(`[agent-lab live] draft follow ended for ${id}: ${String(err?.message ?? err)}`)
          })
          if (closed || abort.signal.aborted) return
          await new Promise((r) => setTimeout(r, 3_000))
        }
      })()
      void (async () => {
        let prompted = false
        let wake: (() => void) | null = null
        const offPrompt = onChatPrompt(id, () => {
          prompted = true
          wake?.()
        })
        abort.signal.addEventListener('abort', () => {
          offPrompt()
          wake?.()
        }, { once: true })
        let reader = await openLiveFeed(id, afterMs, HISTORY_TYPES, abort.signal, afterSeq)
        if (!reader && !closed) {
          // A new chat has no session log until its first message. Keep this stream open and attach when one arrives.
          const log = await sessionLog(id, HISTORY_TYPES, { limit: 1 })
          const empty = Boolean(log && log.events.length === 0 && !log.last && !log.open)
          if (!closed && (empty || chatRecentlyPrompted(id))) {
            if (!prompted && !chatRecentlyPrompted(id)) {
              clearTimeout(firstFrameTimer)
              setStatus('idle')
              await new Promise<void>((resolve) => {
                wake = resolve
                if (prompted || closed) resolve()
              })
              wake = null
            }
            // The feed starts shortly after the host accepts the first message.
            const delays = [0, 250, 500, 1000, 2000, 3000, 5000, 8000, 10000]
            for (const delay of delays) {
              if (closed) break
              if (delay) await new Promise((r) => setTimeout(r, delay))
              if (closed) break
              reader = await openLiveFeed(id, afterMs, HISTORY_TYPES, abort.signal, afterSeq)
              if (reader) break
            }
          }
        }
        offPrompt()
        if (closed) {
          await reader?.cancel().catch(() => {})
          return
        }
        if (!reader) return viaHost()
        try {
          for await (const f of feedFrames(reader)) {
            if (closed) break
            gotFrame = true
            if (f.event === 'init') {
              for (const e of f.data.replay ?? []) onEvent(e, true)
              for (const e of f.data.events ?? []) onEvent(e, true)
              if (f.data.open) setStatus('running')
              else if (f.data.lastEnd?.type === 'turn/end') setStatus(turnEndStatus(f.data.lastEnd))
            } else if (f.event === 'events') {
              for (const e of f.data.events ?? []) onEvent(e)
              if (f.data.open) setStatus('running')
            }
          }
          close('feed ended')
        } catch (err) {
          if (!closed) console.warn(`[agent-lab live] feed failed for ${id}: ${String(err instanceof Error ? err.message : err)}`)
          close('feed failed')
        }
      })()
    },
    cancel() {
      endStream('stream cancelled')
    },
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  })
}
