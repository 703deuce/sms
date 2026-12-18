/**
 * Builder question and plan-approval cards on the stock harness mechanism (Dec 5 2026).
 *
 * The harness's `ask_user_question` tool (dsh-tool-ask-user) and plan review (dsh-plan-mode's exit_plan_mode, intent
 * `plan-review`) ask through `ctx.userQuestions`, whose answerer is the Agent-scoped waterfall `user-questions/request`,
 * forwarded by the API gateway to Clients connected with `interactions=answer` (the same path the stock web UI's
 * ui-user-questions plugin uses: `ctx.remote.$on('user-questions/request', …)`). Builder chats connect that way and answer
 * ONLY for their own Session (the client `agent` context resolves no other Session, so any other request falls through to
 * the next answerer exactly as before). General chats keep `interactions=none` and are unchanged.
 *
 * A forwarded request is held here until the customer answers on the Builder page (or the turn is cancelled). If this
 * server restarts, the Host forwards the still-open request again when the chat reconnects, so nothing is lost.
 */
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { isRedisConfigured, redisCmd, subscribeRedisChannel } from '@/lib/server/builder-redis'

export type QuestionOption = { label: string; description?: string }
export type QuestionItem = {
  id: string
  question: string
  header?: string
  options?: QuestionOption[]
  multiSelect?: boolean
  detail?: string
  intent?: { kind: string; approve?: string; reject?: string; always?: string }
}
export type QuestionAnswer = { answers: Array<{ id: string; selected: string[]; custom?: string }> }
export type PendingQuestion = { key: string; questions: QuestionItem[]; createdAt: string }

type Held = PendingQuestion & { resolve: (a: QuestionAnswer) => void; reject: (e: Error) => void }

const g = globalThis as unknown as { __agentLabQuestions?: Map<string, Map<string, Held>> }
const pending: Map<string, Map<string, Held>> = (g.__agentLabQuestions ??= new Map())
/**
 * Push, not polling (Dec 5 2026, Tony: no polling): every change to a chat's open questions is announced here, and the chat's
 * live stream (/api/agent-lab/conversations/<id>/live, the one the Builder page already holds) sends it as a `questions` frame.
 */
const gq = globalThis as unknown as { __agentLabQuestionEvents?: EventEmitter }
const changes: EventEmitter = (gq.__agentLabQuestionEvents ??= new EventEmitter().setMaxListeners(0))

const REDIS_ANS_CH = 'agentlab:builder:question-answers'
const gSub = globalThis as unknown as { __agentLabQuestionRedisSub?: boolean }
if (isRedisConfigured() && !gSub.__agentLabQuestionRedisSub) {
  gSub.__agentLabQuestionRedisSub = true
  subscribeRedisChannel(REDIS_ANS_CH, (payload) => {
    try {
      const msg = JSON.parse(payload) as { chatId?: string; key?: string; answer?: QuestionAnswer }
      if (msg.chatId && msg.key && msg.answer) {
        const held = pending.get(msg.chatId)?.get(msg.key)
        if (held) held.resolve(msg.answer)
      }
    } catch {}
  })
}


/** Subscribe to one chat's open-question changes; returns the unsubscribe function. */
export function onQuestionsChange(chatId: string, fn: () => void): () => void {
  changes.on(chatId, fn)
  return () => {
    changes.off(chatId, fn)
  }
}

const clip = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined)

/** Only the fields the page renders, size-capped. */
function cleanQuestions(raw: unknown): QuestionItem[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 8).map((q: any) => ({
    id: String(q?.id ?? ''),
    question: clip(q?.question, 4000) ?? '',
    header: clip(q?.header, 120),
    multiSelect: q?.multiSelect === true,
    detail: clip(q?.detail, 60_000),
    intent: q?.intent && typeof q.intent === 'object' ? { kind: String(q.intent.kind), approve: clip(q.intent.approve, 200), reject: clip(q.intent.reject, 200), always: clip(q.intent.always, 200) } : undefined,
    options: Array.isArray(q?.options) ? q.options.slice(0, 12).map((o: any) => ({ label: String(o?.label ?? '').slice(0, 300), description: clip(o?.description, 600) })) : undefined,
  }))
}

/**
 * The `user-questions/request` listener for one Builder chat. Resolves with the customer's answer; a cancelled turn or a
 * dropped connection aborts `request.signal`, which withdraws the card (the Host re-forwards an open request on reconnect).
 */
export function holdQuestion(chatId: string, request: { questions?: unknown; signal?: AbortSignal }): Promise<QuestionAnswer> {
  const questions = cleanQuestions(request.questions)
  const key = randomUUID()
  return new Promise<QuestionAnswer>((resolve, reject) => {
    const map = pending.get(chatId) ?? new Map<string, Held>()
    pending.set(chatId, map)
    const drop = () => {
      map.delete(key)
      if (!map.size) pending.delete(chatId)
      if (isRedisConfigured()) void redisCmd(['DEL', `agentlab:q:${chatId}:${key}`])
      changes.emit(chatId)
    }
    const held: Held = {
      key,
      questions,
      createdAt: new Date().toISOString(),
      resolve: (a) => {
        drop()
        resolve(a)
      },
      reject: (e) => {
        drop()
        reject(e)
      },
    }
    map.set(key, held)
    if (isRedisConfigured()) void redisCmd(['SET', `agentlab:q:${chatId}:${key}`, JSON.stringify({ key, questions, createdAt: held.createdAt }), 'EX', '3600'])
    changes.emit(chatId)
    request.signal?.addEventListener('abort', () => held.reject(new Error('the question was withdrawn')), { once: true })
  })
}

export function pendingQuestions(chatId: string): PendingQuestion[] {
  return [...(pending.get(chatId)?.values() ?? [])].map(({ key, questions, createdAt }) => ({ key, questions, createdAt }))
}

/** Every chat's open questions (Needs you page, Dec 16 2026): one entry per held request, with its chat id. */
export function allPendingQuestions(): Array<PendingQuestion & { chatId: string }> {
  const out: Array<PendingQuestion & { chatId: string }> = []
  for (const [chatId, map] of pending) for (const { key, questions, createdAt } of map.values()) out.push({ chatId, key, questions, createdAt })
  return out
}

/** Needs-you id for a held harness question: `h_<chat>_<key>` (both UUIDs; fits the answer route's id pattern). */
export const HARNESS_QUESTION_PREFIX = 'h_'
export function harnessQuestionId(chatId: string, key: string): string {
  return `${HARNESS_QUESTION_PREFIX}${chatId}_${key}`
}
export function parseHarnessQuestionId(id: string): { chatId: string; key: string } | null {
  if (!id.startsWith(HARNESS_QUESTION_PREFIX)) return null
  const [chatId, key, ...rest] = id.slice(HARNESS_QUESTION_PREFIX.length).split('_')
  return chatId && key && !rest.length ? { chatId, key } : null
}

/**
 * Answer a held question with one typed or picked reply (Needs you page): a reply that equals an offered label selects it,
 * anything else is the free-text answer, for every question in the batch. Approvals are never answered this way.
 */
export function answerQuestionText(chatId: string, key: string, text: string): 'ok' | 'gone' | 'bad' {
  const held = pending.get(chatId)?.get(key)
  if (!held) {
    if (isRedisConfigured()) {
      void redisCmd(['PUBLISH', REDIS_ANS_CH, JSON.stringify({ chatId, key, answer })])
      return 'ok'
    }
    return 'gone'
  }
  if (held.questions.some((q) => q.intent?.kind === 'approval')) return 'bad'
  const reply = text.trim()
  if (!reply) return 'bad'
  return answerQuestion(chatId, key, {
    answers: held.questions.map((q) => ((q.options ?? []).some((o) => o.label === reply) ? { id: q.id, selected: [reply] } : { id: q.id, selected: [], custom: reply })),
  })
}

/**
 * Answer one held question. The batch must name every question once; for each, `selected` holds offered labels only (a
 * skip is `selected: []` with no `custom`, which the tool tells the model is a skip).
 */
export function answerQuestion(chatId: string, key: string, answer: QuestionAnswer): 'ok' | 'gone' | 'bad' {
  const held = pending.get(chatId)?.get(key)
  if (!held) return 'gone'
  const items = Array.isArray(answer?.answers) ? answer.answers : []
  const ids = new Set(items.map((a) => a?.id))
  if (ids.size !== items.length || items.length !== held.questions.length || !held.questions.every((q) => ids.has(q.id))) return 'bad'
  const clean: QuestionAnswer = { answers: [] }
  for (const q of held.questions) {
    const a = items.find((x) => x.id === q.id)!
    const labels = new Set((q.options ?? []).map((o) => o.label))
    const selected = (Array.isArray(a.selected) ? a.selected : []).filter((s) => typeof s === 'string' && labels.has(s))
    if (!q.multiSelect && selected.length > 1) return 'bad'
    const custom = typeof a.custom === 'string' && a.custom.trim() ? a.custom.trim().slice(0, 4000) : undefined
    clean.answers.push({ id: q.id, selected: custom && !q.multiSelect ? [] : selected, ...(custom ? { custom } : {}) })
  }
  held.resolve(clean)
  return 'ok'
}

/**
 * Approval cards (Dec 8 2026) on the same stock mechanism: the harness's action guard returns the stock pre-execute
 * decision `ask` for an irreversible action (a send, a charge or refund, making an automation live); the stock
 * ApprovalService asks its `approval/request` waterfall, which the gateway forwards to this chat's connection. The request
 * is held here as one card with a fixed Approve / Reject choice and pushed on the chat's live stream like every other card.
 * Only the customer's Approve click resolves `allowed-once` (the call then runs once); Reject or a typed reply resolves
 * `rejected`. A cancelled turn or dropped connection withdraws the card (the Host treats it as no answer: fail closed).
 */
export const APPROVE_LABEL = 'Approve'
export const REJECT_LABEL = 'Reject'
export async function holdApproval(
  chatId: string,
  request: { reason?: unknown; displayReason?: unknown; signal?: AbortSignal },
): Promise<'allowed-once' | 'rejected'> {
  const shown = request.displayReason && typeof request.displayReason === 'object' ? (request.displayReason as { en?: unknown }).en : undefined
  const question = clip(shown, 4000) || clip(request.reason, 4000) || 'Your agent wants to run an action that cannot be undone.'
  // The guard's plain summary is the question; the exact command it parsed rides as displayReason.command (Dec 8 pass 3)
  // and is shown collapsed under it.
  const command = request.displayReason && typeof request.displayReason === 'object' ? (request.displayReason as { command?: unknown }).command : undefined
  const detail = clip(command, 4000) || undefined
  const answer = await holdQuestion(chatId, {
    signal: request.signal,
    questions: [
      {
        id: 'approval',
        header: 'Approval needed',
        question,
        ...(detail ? { detail } : {}),
        options: [
          { label: APPROVE_LABEL, description: 'Run it once, exactly as shown.' },
          { label: REJECT_LABEL, description: 'Do not run it.' },
        ],
        intent: { kind: 'approval', approve: APPROVE_LABEL, reject: REJECT_LABEL },
      },
    ],
  })
  const a = answer.answers[0]
  return a && !a.custom && a.selected.length === 1 && a.selected[0] === APPROVE_LABEL ? 'allowed-once' : 'rejected'
}
