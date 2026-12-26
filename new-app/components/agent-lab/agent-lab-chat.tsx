'use client'
import { agentFileUrl } from '@/lib/agent-lab/file-url'
import { copyText } from '@/lib/agent-lab/clipboard'
import { ChatFilesContext, type SentAttachment } from '@/components/agent-lab/chat-files-context'
import { UserMessageContent } from '@/components/agent-lab/chat-files'

import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, Fragment, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Activity, ArrowDown, ArrowUp, AudioLines, Bot, CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, Copy, FileText, Flag, Folder, GitCompare, Globe, KeyRound, LayoutPanelLeft, ListTodo, Loader2, Menu, MessageSquare, MessagesSquare, Monitor, Mic, MoreHorizontal, PanelRightOpen, Paperclip, Phone, Pin, PinOff, Plug, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, SkipForward, Sparkles, Square, SquarePen, Terminal, User, Users, Video, X } from 'lucide-react'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { useIsMobile } from '@/hooks/use-mobile'
import { AgentMarkdown } from '@/components/agent-lab/agent-lab-markdown'
import { SourceEvidenceStrip } from '@/components/shared/source-evidence'
import { extractTurnEvidence, type SourceEvidenceItem } from '@/lib/source-evidence'
import { PreviewCards } from '@/components/agent-lab/agent-lab-preview-card'
import { BuilderCards, BuilderUpdateRow, parseBuilderUpdate } from '@/components/agent-lab/agent-lab-builder-card'
import { FileCards, VideoPlayer, type DeliveredFile } from '@/components/agent-lab/agent-lab-file-cards'
import { DocPreview, docPreviewKind } from '@/components/agent-lab/agent-lab-doc-preview'
import { WorkingOnCard } from '@/components/agent-lab/working-on-card'
import { AgentQuestionCard, type QuestionPending } from '@/components/agent-lab/agent-lab-question-card'
import { ReadAloudButton } from '@/components/agent-lab/agent-lab-voice'
import {
  LiveScreen,
  VaultPanel,
  useDesktopStatus,
} from '@/components/agent-lab/agent-lab-extras'
import { displayName, formatWhen } from '@/lib/agent-lab/ops'
import { FILES_ONLY_TEXT, duplicateAgentReplyReason, messageKey, withAttachmentLine } from '@/lib/agent-lab/repeat'
import { cleanThreadTitle, stripAgentIdentity, stripInternalUserText } from '@/lib/agent-lab/strip-agent-identity'
import { Badge } from '@/components/ui/badge'
import { GradientIcon } from '@/components/agent-lab/ops/agent-hero'
import { HarborShimmer } from '@/components/agent-lab/builder/harbor-ui'
import { Button } from '@/components/ui/button'
import { TakeoverViewer, useTakeover } from '@/components/agent-lab/takeover-viewer'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'
import { AGENT_SWITCHER_OPEN_EVENT, AgentSwitcher, NEW_AGENT_OPEN_EVENT } from '@/components/agent-lab/agent-switcher'
import { ProjectSwitcher, type AgentLabProjectItem } from '@/components/agent-lab/project-switcher'
import { subscribeNotificationsEvents } from '@/lib/agent-lab-notifications-events'
import {
  VOICE_WORKER_COMPLETE_EVENT,
  deriveWorkerStatusLine,
  parseTurnAborted,
  parseTurnStatus,
  parseVoiceWorkerComplete,
  type TurnStatusEvent,
} from '@/lib/agent-lab/m5-events'
import type { AgentSettingsTab } from '@/components/agent-lab/agent-settings-drawer'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { AgentGroupRoom } from '@/components/agent-lab/agent-group-chat-dialog'
import { rememberSyncedGroups, saveGroupRoom, syncedGroupIds } from '@/lib/agent-lab/group-room-save'
import type { WorkspaceDockTab, WorkspaceTaskItem } from '@/components/agent-lab/agent-workspace-dock'

// Lazy-load heavy on-demand drawers, dialogs, terminal, and workspace dock to keep initial /app/agent-lab cold load lean.
const AgentSettingsDrawer = dynamic(() => import('@/components/agent-lab/agent-settings-drawer').then((m) => m.AgentSettingsDrawer), { ssr: false })
const CodeTerminal = dynamic(() => import('@/components/agent-lab/code/code-terminal').then((m) => m.CodeTerminal), { ssr: false })
const AgentVoiceCallDialog = dynamic(() => import('@/components/agent-lab/agent-voice-call-dialog').then((m) => m.AgentVoiceCallDialog), { ssr: false })
const AgentMeetingsSheet = dynamic(() => import('@/components/agent-lab/agent-meetings-sheet').then((m) => m.AgentMeetingsSheet), { ssr: false })
const AgentGroupRoomView = dynamic(() => import('@/components/agent-lab/agent-group-room').then((m) => m.AgentGroupRoomView), { ssr: false })
const AgentGroupChatDialog = dynamic(() => import('@/components/agent-lab/agent-group-chat-dialog').then((m) => m.AgentGroupChatDialog), { ssr: false })
const AgentWorkspaceDock = dynamic(() => import('@/components/agent-lab/agent-workspace-dock').then((m) => m.AgentWorkspaceDock), { ssr: false })
import { AgentFileCodeViewer, isCodeFile } from '@/components/agent-lab/agent-file-code-viewer'
import type { ActivityEntry } from '@/components/agent-lab/agent-activity-panel'
import { AGENT_NEW_THREAD_EVENT, AGENT_THREADS_CHANGED_EVENT } from '@/components/shell/sidebar-recent-threads'
import { conversationsListUrl, fetchAgentLabConversations } from '@/lib/agent-lab-conversations-cache'
import { AgentList, markAgentSeen } from '@/components/agent-lab/team/agent-list'
import { HandoffCard, HandoffStrip, RelayCard } from '@/components/agent-lab/team/handoff-card'
import { teamChanged, useAgents } from '@/components/agent-lab/team/use-team'
import { gbUrl } from '@/components/agent-lab/ops/gb14'
import { LIVE_ACTIVITY } from '@/components/agent-lab/ops/use-ops-data'
import { parseHandoff, parseRelayMessage, type Handoff, type TeamAgent } from '@/lib/agent-lab/team'
import { conversationBelongsTo, resolveChatAddress, type OwnerContext } from '@/lib/agent-lab/conversation-owner'
import { startLiveTranscribe, supportsLiveAudioCapture, type LiveTranscribeSession } from '@/lib/agent-lab/live-transcribe'
import { DetailToggle, ProgressDock, TurnSummary, shortWorkingSubtitle, useAdminDetail, useNow } from '@/components/agent-lab/agent-lab-progress'
import { deriveProgress } from '@/lib/agent-lab/progress'
import { AgentApiError, THREAD_UNAVAILABLE, isTerminalThreadError } from '@/lib/agent-lab/live-availability'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'
import { AgentAppearance } from '@/components/agent-lab/agent-appearance'
import { AllTasksView, ScheduleView } from '@/components/agent-lab/agent-plan-views'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { fmtClock, parseEventTime, splitTurns, summarizeTurn, turnEndedWithoutAnswer, visibleAgentMessageIds, type StepInfo } from '@/lib/agent-lab/progress'
import { rejectedItemIds, seqOfItemId } from '@/lib/agent-lab/delivery'

/** GB-18: which named agent this chat belongs to (avatar + name on its messages), and the team (hand-off cards). */
const ChatAgentContext = createContext<{ agent: TeamAgent | null; agents: TeamAgent[] }>({ agent: null, agents: [] })

type BgWorker = {
  job_id: string
  title: string
  kind: string
  status: 'queued' | 'running' | 'completed' | 'aborted' | 'failed'
  label: string
  elapsed_s: number
  created_at_ms: number
  started_at_ms: number | null
  finished_at_ms: number | null
  steer_count: number
}

const WORKER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Item = {
  id: string
  ts: string
  type: 'message' | 'action' | 'observation' | 'error' | 'files'
  role?: 'user' | 'agent'
  /** type 'files': what the agent presented (stock `present` tool), as picture / player / download cards. */
  files?: DeliveredFile[]
  /** Files the customer sent with this message, as encrypted file links. */
  attachments?: SentAttachment[]
  tool?: string
  title?: string
  text: string
  isError?: boolean
  systemNote?: boolean
  /** Local copy shown immediately on send; removed once the saved copy arrives. */
  pending?: boolean
  /** The page has accepted it (queued for the agent). Shown as sent; delivery can still be in progress. */
  accepted?: boolean
  /** How many messages with the same words were already on screen when this one was sent (see poll). */
  pendingBase?: number
  /** One tool call in plain words. Customers see these only as the single status line (agent-lab-progress.tsx). */
  step?: StepInfo
}
type Conversation = { id: string; title: string; status: string; createdAt: string | null; updatedAt?: string | null }
/** One responsibility row from the runner (gb14 `responsibilities?agent=`), for the empty thread's starter chips. */
type RespRow = { id: string; name?: string | null; title?: string | null; status?: string; paused?: boolean; done?: boolean }
type BackgroundJob = { n: number; name: string; status: string; progress: string; elapsed: string }
type JobsPollResult = { ok: true; active: number } | { ok: false; stale: true } | { ok: false; error: true }

type FileEntry = { path: string; name: string; size: number; modifiedAt: string }

const RUNNING = new Set(['running', 'queued', 'starting'])
/** Live stream watchdog: the server sends a `ping` at least every 15 s, so this much silence means the stream stalled. */
const LIVE_STALL_MS = 45_000
const LIVE_WATCHDOG_MS = 5_000
/** Reconnect backoff for a stream that was closed or stalled: 1 s, 2 s, 4 s … capped at 30 s; reset once a stream opens. */
const LIVE_RETRY_MIN_MS = 1_000
const LIVE_RETRY_MAX_MS = 30_000
const WRAP_UP =
  'Wrap it up and leave it: stop the current sub-work now (no more fixes or retries for it), make sure the best current output is saved, and deliver it with a short list of open issues.'
const SKIP = 'Skip that: drop the part you are working on right now, note it as skipped, and move on with the rest of the task.'
const VIDEO = /\.(mp4|m4v|mov|webm)$/i
const IMAGE = /\.(png|jpe?g|webp|gif)$/i
const AUDIO = /\.(mp3|wav|m4a)$/i

function fileUrl(path: string, download = false) {
  return agentFileUrl(path, download)
}

/** The browser's IANA time zone, sent with every message so the agent's clock, reminders and routines use it. */
function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

const LIVE_RECONNECTING = 'Live updates are reconnecting…'
const LIVE_MAX_RECONNECTS = 3

async function postForm<T>(url: string, form: FormData): Promise<T> {
  const res = await fetch(url, { method: 'POST', body: form })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`)
  return data as T
}

function fmtSize(n: number) {
  if (n > 1e9) return `${(n / 1e9).toFixed(1)} GB`
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} MB`
  return `${Math.max(1, Math.round(n / 1e3))} KB`
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new AgentApiError((data as { error?: string }).error ?? ('Request failed (' + res.status + ')'), res.status)
  return data as T
}

async function fetchJobs(id: string, signal?: AbortSignal): Promise<{ jobs: BackgroundJob[]; active: number }> {
  const res = await fetch(`/api/agent-lab/conversations/${encodeURIComponent(id)}/jobs`, { cache: 'no-store', signal })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`)
  return data as { jobs: BackgroundJob[]; active: number }
}

function SystemNote({ text }: { text: string }) {
  return (
    <p className="mx-auto max-w-[92%] whitespace-pre-wrap text-center text-[11px] leading-snug text-muted-foreground">{text}</p>
  )
}

function jobTopic(name: string): string {
  const n = name.trim()
  if (!n || /^background job$/i.test(n) || /^this work$/i.test(n)) return ''
  return n
}

/** Plain line for work running out of sight; never the raw queued/running status. */
function jobStripLine(job: BackgroundJob): string {
  const topic = jobTopic(job.name)
  const status = job.status.toLowerCase()
  if (status === 'queued' || status === 'pending' || status === 'starting') {
    return topic ? `Starting ${topic} in the background` : 'Starting work in the background'
  }
  if (status === 'finished' || status === 'done' || status === 'completed') {
    return topic ? `Finished ${topic}` : 'Finished the work in the background'
  }
  if (status === 'failed' || status === 'error') {
    return topic ? `Could not finish ${topic}` : 'The work in the background could not finish'
  }
  if (status === 'cancelled' || status === 'canceled' || status === 'stopped') {
    return topic ? `Stopped ${topic}` : 'Stopped the work in the background'
  }
  return topic ? `Working on ${topic} in the background` : 'Working on it in the background'
}

function JobsStrip({ jobs }: { jobs: BackgroundJob[] }) {
  if (!jobs.length) return null
  return (
    <div className="flex flex-col gap-1 border-b border-border bg-muted/30 px-4 py-2 text-xs">
      {jobs.map((j) => (
        <div key={j.n} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-medium text-foreground">{jobStripLine(j)}</span>
          <span className="text-muted-foreground">{j.elapsed}</span>
          {j.progress ? <span className="min-w-0 flex-1 truncate text-muted-foreground">{j.progress}</span> : null}
        </div>
      ))}
    </div>
  )
}

function fmtTime(ts: string) {
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** Drop the internal per-agent identity block from customer messages (and any title carried on an item). */
function cleanIdentityItems(list: Item[]): Item[] {
  if (!Array.isArray(list)) return list
  const out: Item[] = []
  for (const i of list) {
    if (i && i.type === 'message' && i.role === 'user' && typeof i.text === 'string' && (i.text.includes('[AGENT IDENTITY & ISOLATED CONTEXT') || i.text.startsWith('[free-chat-meta:'))) {
      const text = stripInternalUserText(i.text)
      if (!text) continue
      out.push({ ...i, text })
    } else out.push(i)
  }
  return out
}

/** Saved items and new ones in server order, with messages still going out always last: they were sent after everything shown. */
function withPendingLast(list: Item[]): Item[] {
  if (!list.some((i) => i.pending)) return list
  return [...list.filter((i) => !i.pending), ...list.filter((i) => i.pending)]
}

/** The newest chat message in a list (a message still going out counts only when nothing saved follows it). */
/** A just-sent message disappears once the saved copy arrives. Counted, so sending the same words twice keeps both on screen. */
function pendingDone(list: Item[]): Item[] {
  if (!list.some((i) => i.pending)) return list
  const saved = new Map<string, number>()
  for (const i of list) {
    if (i.role !== 'user' || i.type !== 'message' || i.pending) continue
    const k = messageKey(i.text)
    saved.set(k, (saved.get(k) ?? 0) + 1)
  }
  return list.filter((i) => !i.pending || (saved.get(messageKey(i.text)) ?? 0) <= (i.pendingBase ?? 0))
}

function sameMap(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

function lastMessageOf(list: readonly Item[]): Item | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].type === 'message' && !list[i].pending) return list[i]
  return undefined
}

/** The copy affordance on every message bubble: a button in the meta row (hover-revealed on desktop, always
 * reachable on touch), with a brief "Copied" state. Long-press on the bubble itself also copies (see ChatMessage). */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  return (
    <Button
      variant="ghost"
      type="button"
      aria-label={copied ? 'Copied' : 'Copy message'}
      title={copied ? 'Copied' : 'Copy message'}
      onClick={() => {
        void copyText(text).then((ok) => {
          if (!ok) return
          setCopied(true)
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => setCopied(false), 1600)
        })
      }}
      className="inline-flex size-7 items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground/80 shadow-none transition hover:bg-slate-200/60 hover:text-foreground md:size-5 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
    >
      {copied ? <Check className="size-3.5 text-success md:size-3" /> : <Copy className="size-3.5 md:size-3" />}
    </Button>
  )
}

const ChatMessage = memo(function ChatMessage({ item, waiting = false, sources }: { item: Item; waiting?: boolean; sources?: SourceEvidenceItem[] }) {
  const mine = item.role === 'user'
  const time = fmtTime(item.ts)
  const { agent, agents } = useContext(ChatAgentContext)
  // Long-press (touch/pen) on a bubble copies it, like every other chat app; the "Copied" pill confirms it landed.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressFired = useRef(false)
  const [pressCopied, setPressCopied] = useState(false)
  const clearPress = useCallback(() => {
    if (pressTimer.current) clearTimeout(pressTimer.current)
    pressTimer.current = null
  }, [])
  useEffect(() => clearPress, [clearPress])
  const builderUpdate = mine ? parseBuilderUpdate(item.text) : null
  if (builderUpdate) return <BuilderUpdateRow u={builderUpdate} time={time} />
  const handoff = mine ? parseHandoff(item.text) : null
  if (handoff) return <HandoffCard h={handoff} time={time} agents={agents} />
  // A message relayed in from another agent is agent-to-agent traffic, not the customer typing: show it as a card.
  const relay = mine ? parseRelayMessage(item.text) : null
  if (relay) {
    const fromAgent = relay.fromSession ? agents.find((a) => a.conversation_id && relay.fromSession === `session-${a.conversation_id}`) : undefined
    return <RelayCard fromName={relay.fromName ?? fromAgent?.name ?? 'A teammate'} body={relay.body} time={time} agents={agents} />
  }
  return (
    <div className={cn('group flex items-end gap-2', mine ? 'justify-end' : 'justify-start')} data-role={mine ? 'user' : 'agent'}>
      {mine ? null : (
        <AgentAvatar avatar={agent?.avatar} name={agent?.name ?? 'Agent'} color={agent?.color} agentId={agent?.id} isDefault={agent?.is_default} className="mb-5 size-7" />
      )}
      <div className={cn('flex min-w-0 flex-col', mine ? 'max-w-[82%] items-end md:max-w-[70%]' : 'w-fit min-w-0 max-w-[86%] items-start sm:max-w-[78%]')}>
        <div
          className={cn(
            'relative min-w-0 max-w-full break-words px-4 py-2.5 text-[15px] leading-relaxed shadow-sm [-webkit-touch-callout:none] md:text-sm md:leading-normal',
            mine
              ? 'agent-bubble-user whitespace-pre-wrap rounded-[1.25rem] rounded-br-md bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(15,63,196,0.18),0_6px_16px_-8px_rgba(15,63,196,0.35)]'
              : 'agent-bubble-agent w-fit rounded-2xl rounded-bl-md border border-slate-200/80 bg-[#F3F5F9] px-4 py-3 text-foreground shadow-[0_1px_2px_rgba(11,31,51,0.04)] md:text-[15px] md:leading-[1.65] dark:border-slate-700/70 dark:bg-slate-800/85',
          )}
          onPointerDown={(e) => {
            if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
            clearPress()
            pressTimer.current = setTimeout(() => {
              pressFired.current = true
              void copyText(item.text).then((ok) => {
                if (!ok) return
                setPressCopied(true)
                setTimeout(() => setPressCopied(false), 1600)
              })
            }, 550)
          }}
          onPointerUp={clearPress}
          onPointerCancel={clearPress}
          onPointerLeave={clearPress}
          onContextMenu={(e) => {
            if (pressFired.current) {
              e.preventDefault()
              pressFired.current = false
            }
          }}
        >
          {mine ? <UserMessageContent text={stripInternalUserText(item.text)} attachments={item.attachments} pending={item.pending} /> : <AgentMarkdown text={item.text} sources={sources} />}
          {pressCopied ? (
            <span className="absolute -top-7 left-1/2 z-10 -translate-x-1/2 rounded-full bg-foreground px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-background shadow">Copied</span>
          ) : null}
        </div>
        {mine || !sources?.length ? null : <SourceEvidenceStrip sources={sources} compact className="mt-2.5 mb-0" />}
        {mine ? null : <BuilderCards text={item.text} />}
        {mine ? null : <PreviewCards text={item.text} />}
        <div data-harbor="message-meta" className={cn('mt-1 flex items-center gap-1 tabular-nums', mine ? 'flex-row-reverse' : 'flex-row')}>
          {mine && (item.pending || waiting) ? (
            <span className="px-1 text-[10px] text-muted-foreground">
              {item.pending && !item.accepted ? 'Sending…' : `Delivered · ${agent?.name || 'your agent'} will see it at its next step`}
            </span>
          ) : time ? (
            <span className="px-1 text-[10px] text-muted-foreground">{mine ? 'You' : agent?.name || 'Agent'} · {time}</span>
          ) : null}
          <CopyButton text={item.text} />
          <span className="inline-flex"><ReadAloudButton id={item.id} text={mine ? messageKey(item.text) : item.text} /></span>
        </div>
      </div>
      {mine ? (
        <div className="mb-5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted max-md:hidden">
          <User className="size-4" />
        </div>
      ) : null}
    </div>
  )
})

const MAX_RECORDING_SECS = 300

export function VoiceButton({
  onRecorded,
  onRecordingChange,
  stopRef,
  disabled,
  busy,
  liveTranscribe,
  onLiveStart,
  onLiveTranscript,
  onLiveFinal,
  onFinalizingChange,
}: {
  onRecorded: (file: File) => void
  onRecordingChange: (recording: boolean) => void
  stopRef: { current: (() => void) | null }
  disabled?: boolean
  busy?: boolean
  liveTranscribe?: boolean
  onLiveStart?: () => void
  onLiveTranscript?: (text: string) => void
  onLiveFinal?: (result: { text: string; error: string | null }) => void
  onFinalizingChange?: (finalizing: boolean) => void
}) {
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const [liveActive, setLiveActive] = useState(false)
  const liveSessionRef = useRef<LiveTranscribeSession | null>(null)
  const stoppingLiveRef = useRef(false)
  const [secs, setSecs] = useState(0)
  const isRecording = Boolean(rec) || liveActive

  useEffect(() => {
    if (!isRecording) return
    const t = setInterval(() => setSecs((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [isRecording])

  useEffect(() => {
    return () => {
      liveSessionRef.current?.cancel()
      liveSessionRef.current = null
    }
  }, [])

  const stopLive = useCallback(async () => {
    const session = liveSessionRef.current
    if (!session || stoppingLiveRef.current) return
    stoppingLiveRef.current = true
    liveSessionRef.current = null
    setLiveActive(false)
    stopRef.current = null
    onRecordingChange(false)
    onFinalizingChange?.(true)
    try {
      const result = await session.stop()
      onLiveFinal?.({ text: result.text, error: result.error })
    } catch (e) {
      console.error('[voice:live] stop failed', e)
      onLiveFinal?.({ text: '', error: e instanceof Error ? e.message : String(e) })
    } finally {
      onFinalizingChange?.(false)
      stoppingLiveRef.current = false
    }
  }, [onFinalizingChange, onLiveFinal, onRecordingChange, stopRef])

  useEffect(() => {
    if (secs < MAX_RECORDING_SECS) return
    if (rec && rec.state === 'recording') rec.stop()
    else if (liveActive) void stopLive()
  }, [rec, liveActive, secs, stopLive])

  const start = async () => {
    if (liveTranscribe && supportsLiveAudioCapture()) {
      try {
        onLiveStart?.()
        const session = await startLiveTranscribe({
          onTranscript: (text) => onLiveTranscript?.(text),
        })
        liveSessionRef.current = session
        setSecs(0)
        setLiveActive(true)
        stopRef.current = () => { void stopLive() }
        onRecordingChange(true)
        return
      } catch (e) {
        console.error('[voice:live] record start failed', e)
        alert('Microphone permission is needed to record your message.')
        return
      }
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ?? ''
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      mr.onstop = () => {
        console.info('[voice] record stop', { chunks: chunks.length, bytes: chunks.reduce((n, c) => n + c.size, 0) })
        stream.getTracks().forEach((tr) => tr.stop())
        const mime = mr.mimeType || type || 'audio/webm'
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
        if (chunks.length) onRecorded(new File(chunks, `voice-memo-${stamp}.${ext}`, { type: mime }))
        setRec(null)
        stopRef.current = null
        onRecordingChange(false)
      }
      mr.start()
      console.info('[voice] record start', { mimeType: mr.mimeType })
      setSecs(0)
      setRec(mr)
      stopRef.current = () => mr.stop()
      onRecordingChange(true)
    } catch (e) {
      console.error('[voice] record start failed', e)
      alert('Microphone permission is needed to record your message.')
    }
  }
  const stopCurrent = () => {
    if (liveActive) void stopLive()
    else rec?.stop()
  }
  return isRecording ? (
    <Button size="icon" variant="destructive" className="relative size-11 shrink-0 rounded-full" onClick={stopCurrent} aria-label="Stop recording" title="Recording — tap to stop and send what you said">
      <span className="absolute inset-0 animate-ping rounded-full bg-destructive/30" aria-hidden />
      <span className="relative flex flex-col items-center leading-none">
        <span className="text-[10px] font-semibold tabular-nums">{secs}s</span>
        <span className="text-[7px] font-medium tracking-wide uppercase">tap to send</span>
      </span>
    </Button>
  ) : busy ? (
    <Button size="icon" variant="ghost" className="size-11 shrink-0 rounded-full" disabled aria-label="Turning your recording into text" title="Turning your recording into text">
      <Loader2 className="animate-spin" />
    </Button>
  ) : (
    <Button size="icon" variant="ghost" className="size-11 shrink-0 rounded-full" disabled={disabled} onClick={() => void start()} aria-label="Record your message" title="Record your message (it is sent as text)">
      <Mic />
    </Button>
  )
}

const ToolRow = memo(function ToolRow({ title, text, isError, defaultOpen }: { title: string; text?: string; isError?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(defaultOpen))
  const body = text?.trim()
  if (!body) {
    return (
      <div className={cn('flex items-center gap-1.5 py-0.5 text-xs text-muted-foreground', isError && 'text-destructive')}>
        <Terminal className="size-3 shrink-0" />
        <span className="truncate">{title}</span>
      </div>
    )
  }
  return (
    <details className="group text-xs" open={defaultOpen} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary
        className={cn(
          'flex cursor-pointer list-none items-center gap-1.5 py-0.5 text-muted-foreground select-none [&::-webkit-details-marker]:hidden',
          isError && 'text-destructive',
        )}
      >
        <ChevronRight className="size-3 shrink-0 transition-transform group-open:rotate-90" />
        <Terminal className="size-3 shrink-0" />
        <span className="min-w-0 truncate">{title}</span>
      </summary>
      {open ? <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted/60 p-2 font-mono text-[11px]">{body}</pre> : null}
    </details>
  )
})

function ActivityGroup({ steps, last, live, startedAt = null, children }: { steps: number; errors: number; last: string; live: boolean; startedAt?: number | null; children: ReactNode }) {
  // Steps are only built in the page while the group is open: a long run has thousands of them.
  const [open, setOpen] = useState(live)
  const now = useNow(live)
  useEffect(() => {
    if (live) setOpen(true)
  }, [live])
  return (
    <details className="group/act max-w-full md:ml-9 md:max-w-[80%] rounded-xl border border-dashed border-border bg-muted/30 px-3 py-1.5 text-xs" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3 shrink-0 transition-transform group-open/act:rotate-90" />
        <Terminal className="size-3 shrink-0" />
        <span className="shrink-0 font-medium">
          {live ? 'Working' : 'Worked'} · {steps} step{steps === 1 ? '' : 's'}
          {live && startedAt ? <span className="tabular-nums"> · {fmtClock(Math.max(0, now - startedAt))}</span> : null}
        </span>
        {last ? <span className="min-w-0 truncate opacity-80">· {last}</span> : null}
      </summary>
      {open ? <div className="mt-1.5 flex flex-col gap-0.5 border-l border-border pl-2">{children}</div> : null}
    </details>
  )
}

const THREAD_WINDOW = 300

function ChatThread({ items: allItems, live = false }: { items: Item[]; live?: boolean }) {
  // Only the newest part of a very long run is built; the rest is one click away. Keeps the tab light on runs with thousands of steps.
  const [shown, setShown] = useState(THREAD_WINDOW)
  const hidden = Math.max(0, allItems.length - shown)
  const items = hidden ? allItems.slice(hidden) : allItems
  const out: ReactNode[] = []
  if (hidden) {
    out.push(
      <Button variant="ghost" key="earlier" type="button" className="self-center rounded-md border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted" onClick={() => setShown((n) => n + THREAD_WINDOW)}>
        Show earlier ({hidden})
      </Button>,
    )
  }
  let group: { key: string; rows: ReactNode[]; errors: number; last: string; startAt: number | null } | null = null
  const flush = (isLast: boolean) => {
    if (!group) return
    out.push(
      <ActivityGroup key={`act-${group.key}`} steps={group.rows.length} errors={group.errors} last={group.last} live={live && isLast} startedAt={group.startAt}>
        {group.rows}
      </ActivityGroup>,
    )
    group = null
  }
  const nodes = {
    push(node: ReactNode, meta?: { tool: boolean; title?: string; error?: boolean; key: string; ts?: string }) {
      if (meta?.tool) {
        if (!group) group = { key: meta.key, rows: [], errors: 0, last: '', startAt: meta.ts ? parseEventTime(meta.ts) : null }
        group.rows.push(node)
        if (meta.error) group.errors += 1
        if (meta.title) group.last = meta.title
        return
      }
      flush(false)
      out.push(node)
    },
  }
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item.type === 'message') {
      if (item.systemNote) {
        nodes.push(<SystemNote key={item.id} text={item.text} />)
        continue
      }
      // The newest message is the customer's and the agent is still working: say it was delivered and will be read.
      const waiting = live && i === items.length - 1 && item.role === 'user' && !item.pending && items.some((x, j) => j < i && (x.type !== 'message' || x.role === 'agent'))
      nodes.push(<ChatMessage key={item.id} item={item} waiting={waiting} />)
      continue
    }
    if (item.type === 'action') {
      if (item.title === 'Prepared the background job') {
        const next = items[i + 1]
        if (next && next.type === 'observation' && (!next.tool || !item.tool || next.tool === item.tool)) i += 1
        continue
      }
      const next = items[i + 1]
      const paired = next && next.type === 'observation' && (!next.tool || !item.tool || next.tool === item.tool)
      if (paired && next) {
        const title = item.title || next.title || item.tool || 'Tool'
        const text = [item.text, next.text].filter((s) => s && s.trim()).join('\n\n')
        nodes.push(
          <ToolRow key={item.id} title={title} text={text} isError={next.isError} defaultOpen={item.tool === 'helper' || next.tool === 'helper'} />,
          { tool: true, title, error: next.isError, key: item.id, ts: item.ts },
        )
        i += 1
        continue
      }
      nodes.push(<ToolRow key={item.id} title={item.title || item.tool || 'Tool'} text={item.text} isError={item.isError} />, {
        tool: true,
        title: item.title || item.tool || 'Tool',
        error: item.isError,
        key: item.id,
        ts: item.ts,
      })
      continue
    }
    if (item.type === 'observation') {
      if (!item.text.trim() && !item.title) continue
      nodes.push(
        <ToolRow
          key={item.id}
          title={item.title ?? (item.isError ? 'Output (error)' : 'Output')}
          text={item.text}
          isError={item.isError}
          defaultOpen={item.tool === 'helper'}
        />,
        { tool: true, title: item.title ?? 'Output', error: item.isError, key: item.id, ts: item.ts },
      )
      continue
    }
    nodes.push(<ToolRow key={item.id} title={item.title || 'Error'} text={item.text} isError />, {
      tool: true,
      title: item.title || 'Error',
      error: true,
      key: item.id,
      ts: item.ts,
    })
  }
  flush(true)
  return <>{out}</>
}

/** Shown in place of a raw error: customers get one plain sentence, never provider or tool text. */
const PLAIN_ERROR = 'Something went wrong on our side; please try again'

/**
 * The customer's thread: their messages, the agent's answers, and nothing in between. Tool calls and the agent's step-by-step
 * narration are not rows here; they feed the one status line (ProgressDock). A finished turn gets a small "What I did" summary.
 */
export function CustomerThread({ items, live = false, endedBadly = false, onMakeReusable, renderAction, renderHiddenMessage }: { items: Item[]; live?: boolean; endedBadly?: boolean; onMakeReusable?: (lines: string[]) => void; renderAction?: (item: Item) => ReactNode; renderHiddenMessage?: (item: Item) => ReactNode }) {
  const [shown, setShown] = useState(THREAD_WINDOW)
  const turns = splitTurns(items)
  const out: ReactNode[] = []
  turns.forEach((turn, t) => {
    const turnLive = live && t === turns.length - 1
    const keep = visibleAgentMessageIds(turn, turnLive)
    turn.forEach((item, idx) => {
      if (item.type === 'message') {
        if (item.systemNote) {
          out.push(<SystemNote key={item.id} text={item.text} />)
          return
        }
        if (item.role === 'agent' && !keep.has(item.id)) {
          if (renderHiddenMessage) {
            const note = renderHiddenMessage(item)
            if (note) out.push(<Fragment key={`hidden-${item.id}`}>{note}</Fragment>)
          }
          return
        }
        const waiting = turnLive && item === items[items.length - 1] && item.role === 'user' && !item.pending && items.some((x, j) => j < items.length - 1 && (x.type !== 'message' || x.role === 'agent'))
        const turnSources = item.role === 'agent' ? extractTurnEvidence(turn, item.text) : undefined
        out.push(<ChatMessage key={item.id} item={item} waiting={waiting} sources={turnSources} />)
        return
      }
      if (item.type === 'action' && renderAction) {
        const extra = renderAction(item)
        if (extra) out.push(<Fragment key={`action-${item.id}`}>{extra}</Fragment>)
        return
      }
      if (item.type === 'files') {
        out.push(<FileCards key={item.id} files={item.files ?? []} />)
        return
      }
      // Tool calls, their outputs and runner notes are never rows for customers. A failed run ends with one plain sentence.
      if (item.type === 'error' && !turnLive && idx === turn.length - 1) {
        out.push(<SystemNote key={item.id} text={/could not start/i.test(item.text) ? item.text : PLAIN_ERROR} />)
      }
    })
    // The conversation ended stopped/cancelled/failed and the last turn never produced its answer (only the
    // pre-work acknowledgement is on screen): say so plainly instead of letting that note pose as the answer.
    if (endedBadly && t === turns.length - 1 && turnEndedWithoutAnswer(turn)) {
      out.push(<SystemNote key={`unfinished-${turn[0].id}`} text="This answer didn’t finish — the agent stopped before completing it." />)
    }
    if (!turnLive) {
      const lines = summarizeTurn(turn)
      if (lines.length) out.push(<TurnSummary key={`sum-${turn[0].id}`} lines={lines} onMakeReusable={onMakeReusable ? () => onMakeReusable(lines) : undefined} />)
    }
  })
  const hidden = Math.max(0, out.length - shown)
  return (
    <>
      {hidden ? (
        <Button variant="outline" type="button" className="h-auto self-center rounded-md border border-border bg-transparent px-3 py-1 text-xs font-normal text-muted-foreground shadow-none hover:bg-muted" onClick={() => setShown((n) => n + THREAD_WINDOW)}>
          Show earlier ({hidden})
        </Button>
      ) : null}
      {hidden ? out.slice(hidden) : out}
    </>
  )
}

/**
 * The structured needs-you card (competitor study, Dec 6 2026): when the agent is waiting on the user, the thread itself
 * says what it needs — in the agent's own sentence, the one it handed off with — and what is still moving meanwhile, with
 * the way to answer right on the card. The ProgressDock mirrors the waiting line under the composer.
 */
type ApprovalPending = { chat?: string; key: string; createdAt: string; questions: Array<{ id: string; question: string; header?: string; detail?: string; intent?: { kind: string; approve?: string; reject?: string } }> }

/**
 * The agent's irreversible action (a send, a charge or refund, making an automation live) waits on the customer's click
 * (Dec 8 2026). The card is pushed on the chat's live stream (`questions` frames); Approve runs the action once, Reject
 * stops it. The answer goes to the harness through this chat's own connection (lib/server/agent-lab-questions.ts).
 */
function ApprovalCard({ chatId, pending }: { chatId: string; pending: ApprovalPending }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const q = pending.questions.find((x) => x.intent?.kind === 'approval')
  if (!q?.intent?.approve || !q.intent.reject) return null
  const answer = async (label: string) => {
    setBusy(label)
    setErr(null)
    const r = await fetch('/api/agent-lab/builder/questions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat: chatId, key: pending.key, answer: { answers: [{ id: q.id, selected: [label] }] } }),
    }).catch(() => null)
    if (!r?.ok) {
      setErr(((await r?.json().catch(() => null)) as { error?: string } | null)?.error || 'That did not go through. Please try again.')
      setBusy(null)
    }
  }
  return (
    <div className="max-w-full overflow-hidden rounded-2xl border border-amber-200/90 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.06)] md:ml-9 md:max-w-[92%] dark:border-amber-500/40 dark:bg-card" data-testid="approval-card">
      <div className="flex items-center gap-2.5 border-b border-amber-100 bg-gradient-to-r from-amber-50/90 via-amber-50/40 to-transparent px-4 py-2.5 dark:border-amber-500/20 dark:from-amber-500/10">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-xs">
          <ShieldCheck className="size-4" />
        </span>
        <span className="text-sm font-semibold text-foreground">{q.header || 'Approval needed'}</span>
        <Badge variant="outline" className="ml-auto border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">Action required</Badge>
      </div>
      <div className="px-4 py-3 text-sm">
        <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-slate-700 dark:text-foreground/90">{q.question}</p>
        {q.detail ? (
          <details className="mt-2.5 text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none font-medium text-slate-600 hover:text-slate-900 dark:text-muted-foreground">Show the exact command</summary>
            <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-800 dark:border-border dark:bg-muted/60 dark:text-foreground">{q.detail}</pre>
          </details>
        ) : null}
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button size="sm" className="rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-xs hover:from-blue-700 hover:to-blue-600" disabled={!!busy} onClick={() => answer(q.intent!.approve!)} data-testid="approval-approve">
            {busy === q.intent.approve ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} {q.intent.approve}
          </Button>
          <Button size="sm" variant="outline" className="rounded-xl border-slate-200 bg-white hover:bg-slate-50 dark:border-border dark:bg-card" disabled={!!busy} onClick={() => answer(q.intent!.reject!)} data-testid="approval-reject">
            <X className="size-3.5" /> {q.intent.reject}
          </Button>
        </div>
        {err ? <p className="mt-2 text-xs text-destructive">{err}</p> : null}
      </div>
    </div>
  )
}

function NeedsYouCard({
  agentName,
  need,
  meanwhile,
  onOpenScreen,
  onDone,
}: {
  agentName: string
  need: string
  meanwhile: string
  onOpenScreen: () => void
  onDone: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="max-w-full overflow-hidden rounded-2xl border border-blue-200/90 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.06)] md:ml-9 md:max-w-[92%] dark:border-blue-500/40 dark:bg-card" data-testid="needs-you-card">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-blue-100 bg-gradient-to-r from-blue-50/90 via-sky-50/40 to-transparent px-4 py-2.5 dark:border-blue-500/20 dark:from-blue-500/10">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-xs">
          <KeyRound className="size-4" />
        </span>
        <span className="text-sm font-semibold text-foreground">Sign-in / Hand-off needed</span>
        <Badge variant="outline" className="ml-auto border-blue-200 bg-blue-50 text-[11px] font-medium text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-300">{agentName} is paused</Badge>
      </div>
      <div className="px-4 py-3 text-sm">
        <dl className="flex flex-col gap-2.5">
          <div>
            <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-muted-foreground">What I need</dt>
            <dd className="mt-0.5 leading-relaxed text-slate-800 dark:text-foreground">{need}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-muted-foreground">Meanwhile</dt>
            <dd className="mt-0.5 leading-relaxed text-muted-foreground">{meanwhile}</dd>
          </div>
        </dl>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="rounded-xl border-slate-200 bg-white hover:bg-slate-50 dark:border-border dark:bg-card" onClick={onOpenScreen}>
            <Monitor className="size-3.5" /> Open live screen
          </Button>
          <Button
            size="sm"
            className="rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-xs hover:from-blue-700 hover:to-blue-600"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onDone()
              } finally {
                setBusy(false)
              }
            }}
          >
            <CheckCircle2 className="size-3.5" /> I&apos;m done
          </Button>
        </div>
      </div>
    </div>
  )
}

type TaskCriterion = { id: string; text: string; status: string }
type TaskMilestone = { id: string; text: string; status: string; criteria: string[] }
type TaskRecord = { goal: string; phase: string; milestones: TaskMilestone[]; criteria: TaskCriterion[] }

function verdictMark(status: string) {
  return status === 'PASS' ? '✓' : status === 'FAIL' ? '✗' : '?'
}

function TaskChecklist({ task }: { task: TaskRecord }) {
  const byId = new Map(task.criteria.map((c) => [c.id, c]))
  const linked = new Set(task.milestones.flatMap((m) => m.criteria))
  const loose = task.criteria.filter((c) => !linked.has(c.id))
  return (
    <div className="flex flex-col gap-1 rounded-md border p-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Checklist</span>
        {task.phase ? <span className="text-muted-foreground">{task.phase}</span> : null}
      </div>
      {task.goal ? <p className="text-muted-foreground">{task.goal}</p> : null}
      {task.milestones.map((m) => (
        <div key={m.id}>
          <div className={m.status === 'done' ? 'text-muted-foreground line-through' : ''}>
            {m.status === 'done' ? '☑' : '☐'} {m.text}
          </div>
          {m.criteria.map((cid) => {
            const c = byId.get(cid)
            return c ? (
              <div key={cid} className="pl-4" title={c.status}>
                {verdictMark(c.status)} {c.text}
              </div>
            ) : null
          })}
        </div>
      ))}
      {loose.map((c) => (
        <div key={c.id} title={c.status}>
          {verdictMark(c.status)} {c.text}
        </div>
      ))}
    </div>
  )
}

export function AgentLabChat() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conversationsHasMore, setConversationsHasMore] = useState(false)
  const [loadingMoreConvs, setLoadingMoreConvs] = useState(false)
  const convNextOffsetRef = useRef(0)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loadedHistoryId, setLoadedHistoryId] = useState<string | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [status, setStatus] = useState<string>('idle')
  const [jobs, setJobs] = useState<BackgroundJob[]>([])
  /** Reply text arriving token by token (OpenHands StreamingDeltaEvent); replaced by the saved message when it lands. */
  const [streamText, setStreamText] = useState('')
  const [jobsActiveCount, setJobsActiveCount] = useState(0)
  const [bgWorkers, setBgWorkers] = useState<BgWorker[]>([])
  const [files, setFiles] = useState<FileEntry[]>([])
  const [task, setTask] = useState<TaskRecord | null>(null)
  const [preview, setPreview] = useState<FileEntry | null>(null)
  const [draft, setDraft] = useState('')
  const [inflight, setInflight] = useState(0)
  const sending = inflight > 0
  const acceptTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => () => {
    for (const t of acceptTimers.current.values()) clearTimeout(t)
    acceptTimers.current.clear()
  }, [])
  const [error, setError] = useState<string | null>(null)
  const [liveRetry, setLiveRetry] = useState(0)
  const [approvals, setApprovals] = useState<ApprovalPending[]>([])
  // Dec 16 2026 (P1-3): the agent's other open questions (ask_user_question, plan review), answered on an inline card.
  const [asks, setAsks] = useState<QuestionPending[]>([])
  const [attachments, setAttachments] = useState<File[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
    const [mobileList, setMobileList] = useState(false)
  const [filesOpen, setFilesOpen] = useState(false)
  const [connectedCount, setConnectedCount] = useState<number | null>(null)
  const [stoppingRun, setStoppingRun] = useState(false)
  const [activeProjectSlug, setActiveProjectSlug] = useState<string | null>(null)
  const [turnStatus, setTurnStatus] = useState<TurnStatusEvent | null>(null)
  const [voiceHandoffBanner, setVoiceHandoffBanner] = useState<{ id: string; summary: string } | null>(null)
  // Threads: the New chat picker is open, and the screen is a fresh (not yet saved) thread rather than the main chat.
  const [pickerOpen, setPickerOpen] = useState(false)
  const [freshThread, setFreshThread] = useState(false)
  // The agent the customer picked in the New chat picker while another agent was open: once the address has switched
  // to that agent, the fresh-thread effect below clears its main chat into the new thread.
  const pendingFresh = useRef<string | null>(null)
  const [mobileFiles, setMobileFiles] = useState(false)
  const filesUserClosed = useRef(false)

  // Phone: the hamburger opens the bots (where a chat app keeps its thread list). Composer grows while focused.
  const [mobileAgents, setMobileAgents] = useState(false)
  const [composerFocused, setComposerFocused] = useState(false)
  const [showScreen, setShowScreen] = useState(false)
  const [showVault, setShowVault] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [threadSearch, setThreadSearch] = useState('')
  // Server title search (?q=): debounced so typing does not fire a request per key; stale replies are aborted.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Conversation[]>([])
  const [searchHasMore, setSearchHasMore] = useState(false)
  const [searchLoading, setSearchLoading] = useState(false)
  const searchNextOffsetRef = useRef(0)
  const searchQueryRef = useRef('')
  const [pinnedThreadIds, setPinnedThreadIds] = useState<string[]>([])
  const [groupRooms, setGroupRooms] = useState<AgentGroupRoom[]>([])
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null)
  const [groupDialogOpen, setGroupDialogOpen] = useState(false)
  const [voiceCallOpen, setVoiceCallOpen] = useState(false)
  const [meetingsOpen, setMeetingsOpen] = useState(false)
  const [mobilePlan, setMobilePlan] = useState<'tasks' | 'schedule' | null>(null)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [terminalMinimized, setTerminalMinimized] = useState(false)
  const [dockOpen, setDockOpen] = useState(true)
  const [dockTab, setDockTab] = useState<WorkspaceDockTab>('work')
  const [reasoningSummary, setReasoningSummary] = useState('')
  const [terminalHasOutput, setTerminalHasOutput] = useState(false)

  useEffect(() => {
    try {
      const savedPins = window.localStorage.getItem('transovo:agent-pinned-threads')
      if (savedPins) setPinnedThreadIds(JSON.parse(savedPins))
      const savedGroups = window.localStorage.getItem('transovo:agent-group-rooms')
      if (savedGroups) setGroupRooms(JSON.parse(savedGroups))
    } catch {
      /* ignore */
    }
  }, [])

  const togglePinThread = useCallback((id: string) => {
    setPinnedThreadIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]
      try {
        window.localStorage.setItem('transovo:agent-pinned-threads', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const handleCreateGroupRoom = useCallback((room: AgentGroupRoom) => {
    setGroupRooms((prev) => {
      const next = [room, ...prev]
      try {
        window.localStorage.setItem('transovo:agent-group-rooms', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
    setActiveGroupId(room.id)
    void saveGroupRoom(room).catch(() => setError('This group was saved on this device, but could not be saved to your workspace. Please try again.'))
  }, [])

  const openDockTab = useCallback((tab: WorkspaceDockTab) => {
    if (tab === 'screen') setShowScreen(true)
    if (tab === 'files') {
      filesUserClosed.current = false
      setFilesOpen(true)
      setMobileFiles(true)
    }
    setDockTab(tab)
    setDockOpen(true)
  }, [])

  const activeGroupRoom = groupRooms.find((g) => g.id === activeGroupId) ?? null
  useEffect(() => {
    if (!activeGroupId) return
    const onLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.target === '_blank') return
      const url = new URL(link.href, window.location.href)
      if (url.origin === window.location.origin && url.pathname === '/app/agent-lab' &&
          (url.searchParams.has('agent') || url.searchParams.has('c') || url.searchParams.has('new'))) {
        setActiveGroupId(null)
      }
    }
    document.addEventListener('click', onLink, true)
    return () => document.removeEventListener('click', onLink, true)
  }, [activeGroupId])
  const groupRestored = useRef(false)
  useEffect(() => {
    if (!groupRestored.current) {
      groupRestored.current = true
      try {
        const saved = window.sessionStorage.getItem('transovo:active-agent-group')
        if (saved) {
          setActiveGroupId((current) => current ?? saved)
          return
        }
      } catch { /* storage unavailable */ }
    }
    try {
      if (activeGroupId) window.sessionStorage.setItem('transovo:active-agent-group', activeGroupId)
      else window.sessionStorage.removeItem('transovo:active-agent-group')
    } catch { /* storage unavailable */ }
  }, [activeGroupId])
  useEffect(() => {
    let alive = true
    fetch('/api/agent-lab/connections/connected', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { connected?: Record<string, { status?: string }> } | null) => {
        if (!alive || !d?.connected) return
        const n = Object.values(d.connected).filter((v) => !v?.status || v.status === 'active' || v.status === 'connected').length
        setConnectedCount(n)
      })
      .catch(() => null)
    return () => {
      alive = false
    }
  }, [settingsOpen])
  const [settingsTab, setSettingsTab] = useState<AgentSettingsTab>('soul')
  // Mobile pass (Dec 14): one compact top bar that hides while reading/typing, a "more" sheet, jump-to-latest.
  const isMobile = useIsMobile()
  const sidebar = useSidebar()
  const [moreOpen, setMoreOpen] = useState(false)
  const [barHidden, setBarHidden] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const lastScrollY = useRef(0)
  const lastUserScroll = useRef(0)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  // The composer is a one-line pill on a phone that grows with the text up to ~5 lines.
  useLayoutEffect(() => {
    const el = composerRef.current
    if (!el) return
    if (!isMobile) {
      el.style.height = ''
      return
    }
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`
  }, [draft, isMobile, composerFocused])
  const desk = useDesktopStatus()
  const reloadDesk = desk.reload
  const handoffWaiting = desk.status?.status === 'waiting'
  // GB-199: the agent's own (sandboxed) browser handed to the customer: live view + input + Done, per chat.
  const takeover = useTakeover(activeId)
  const reloadTakeover = takeover.reload
  useEffect(() => {
    if (showScreen) void reloadTakeover()
  }, [showScreen, reloadTakeover])
  // COS-156 follow-up: the customer just sent a message; the progress pill starts clean from this moment.
  const [sentAt, setSentAt] = useState<number | null>(null)
  const takeoverToken = takeover.info?.waiting && takeover.info.token ? takeover.info.token : null
  const [showTakeover, setShowTakeover] = useState(false)
  const adminView = useAdminDetail()
  const showDetail = adminView.isAdmin && adminView.detail
  const lastTs = useRef<string | null>(null)
  // Phase 1 delivery integrity: the newest session seq this page holds (item ids are h-<seq>), sent back as
  // ?afterSeq= on every live (re)connect so the route replays only what this page has not seen — verify records
  // included. The live draft is keyed by the host's attemptId; a frame from an older attempt/revision is stale.
  const lastSeq = useRef(0)
  const draftAttempt = useRef<{ attemptId: string | null; revision: number } | null>(null)
  const noteSeqs = (list: readonly Item[]) => {
    for (const i of list) {
      const q = seqOfItemId(i.id)
      if (q !== null && q > lastSeq.current) lastSeq.current = q
    }
  }
  const keepPendingRef = useRef(false)
  // Messages go out one after another, in the order they were sent, without waiting for the agent's replies.
  const sendChain = useRef<Promise<void>>(Promise.resolve())
  // Set synchronously in send()/steer() so a second Enter in the same tick cannot submit the same message twice
  // (state updates have not cleared the draft yet). Cleared when that send has been queued.
  const sendBusy = useRef(false)
  // The first message of a new chat: later messages typed while it is being created wait behind it and go to the same chat.
  const creatingRef = useRef<{ id: string | null } | null>(null)
  const freshIdRef = useRef<string | null>(null)
  const pendingSeq = useRef(0)
  const itemsRef = useRef<Item[]>([])
  const activeIdRef = useRef<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const firstSeqRef = useRef<number | null>(null)
  const loadingOlderRef = useRef(false)
  const prependSnapRef = useRef<{ height: number; top: number } | null>(null)
  const skipBottomScrollRef = useRef(false)
  const instantBottomScrollRef = useRef(false)
  const liveOpenedForRef = useRef<string | null>(null)
  const jobsPollGenRef = useRef(0)
  const jobsAbortRef = useRef<AbortController | null>(null)

  // GB-18: named agents. ?agent=<id> opens that agent's own persistent chat; ?c=<conversation id> (deep links from the
  // dashboard and work pages) opens that chat under the agent it belongs to. No param = the main agent.
  const searchParams = useSearchParams()
  const agentParam = searchParams?.get('agent') ?? null
  const cParam = searchParams?.get('c') ?? null
  // On a phone, /app/agent-lab with no agent picked is the agent list (home screen); desktop shows list + chat.
  const phoneHome = !agentParam && !cParam
  // Phone chat screen: the app's global top bar steps aside so the chat has a single compact bar (see globals.css).
  useEffect(() => {
    if (phoneHome) return
    document.documentElement.dataset.immersive = '1'
    return () => {
      delete document.documentElement.dataset.immersive
    }
  }, [phoneHome])
  // The main menu opens the Vault and Live screen panels here with ?panel=vault / ?panel=screen (they left the chat header).
  const panelParam = searchParams?.get('panel') ?? null
  const agentsQ = useAgents()
  const agents = agentsQ.data?.items ?? []
  const groupsAgentData = agentsQ.data
  const groupsLoaded = useRef(false)
  useEffect(() => {
    if (!groupsAgentData || groupsLoaded.current) return
    groupsLoaded.current = true
    void (async () => {
      try {
        const r = await fetch('/api/agent-lab/gb14/groups', { cache: 'no-store' })
        if (!r.ok) return
        const d = (await r.json()) as { items?: { id: string; name: string; member_ids: string[]; created_at: number }[] }
        const server = d.items ?? []
        let local: AgentGroupRoom[] = []
        try {
          const raw = JSON.parse(window.localStorage.getItem('transovo:agent-group-rooms') || '[]')
          if (Array.isArray(raw)) local = raw
        } catch { /* storage unavailable */ }
        // Upload groups created before group chats were stored on the server.
        // A previously synced group missing from the server was deleted; do not recreate it.
        const synced = syncedGroupIds()
        const deleted = new Set(local.filter((g) => synced.has(g.id) && !server.some((s) => s.id === g.id)).map((g) => g.id))
        rememberSyncedGroups(server.map((g) => g.id))
        for (const g of local) {
          if (server.some((s) => s.id === g.id) || deleted.has(g.id)) continue
          await fetch('/api/agent-lab/gb14/groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: g.id, name: g.name, member_ids: g.agentIds }),
          }).then((uploaded) => { if (uploaded.ok) rememberSyncedGroups([g.id]) })
        }
        setActiveGroupId((current) => current && deleted.has(current) ? null : current)
        const mapped: AgentGroupRoom[] = server.map((s) => {
          const prev = local.find((g) => g.id === s.id)
          const ids = Array.isArray(s.member_ids) ? s.member_ids : []
          return {
            id: s.id,
            name: s.name,
            agentIds: ids,
            agentNames: prev?.agentNames ?? ids.map((id) => groupsAgentData.items.find((a) => a.id === id)?.name ?? 'Agent'),
            createdAt: new Date(s.created_at * 1000).toISOString(),
            ...(prev?.pinned ? { pinned: true } : {}),
          }
        })
        setGroupRooms((prev) => {
          const merged = [...prev.filter((g) => !deleted.has(g.id) && !mapped.some((m) => m.id === g.id)), ...mapped]
          try { window.localStorage.setItem('transovo:agent-group-rooms', JSON.stringify(merged)) } catch { /* storage unavailable */ }
          return merged
        })
      } catch { /* the groups saved on this device remain available */ }
    })()
  }, [groupsAgentData])
  const defaultAgentId = agentsQ.data?.default_id ?? 'agent-lab'
  const [convMap, setConvMap] = useState<Record<string, string>>({})
  // BT-33: the map has arrived (or could not be loaded: then everything belongs to the main agent, as before).
  const [convMapLoaded, setConvMapLoaded] = useState(false)
  // Conversations this page created, and for which agent: the server's map takes a moment to list them.
  const localOwners = useRef(new Map<string, string>())
  // BT-33: the address names an agent (or a chat of one) that is not known yet: an empty chat that cannot send.
  const [addressWaiting, setAddressWaiting] = useState(false)
  const [agentWaitExpired, setAgentWaitExpired] = useState<string | null>(null)
  const missingReloadedFor = useRef<{ agent: string; data: unknown } | null>(null)
  const [handoffs, setHandoffs] = useState<Handoff[]>([])
  // Starter chips for an empty thread: this agent's enabled responsibilities, offered as first messages.
  const [respChips, setRespChips] = useState<{ id: string; label: string; ask: string }[]>([])
  // Pinned result pane (desktop): the newest file the agent presented, kept beside the chat until it is closed.
  const [pinned, setPinned] = useState<DeliveredFile | null>(null)
  const dismissedPin = useRef<string | null>(null)
  const [agentId, setAgentId] = useState<string | null>(null)
  const openedFor = useRef<string | null>(null)
  const freshChat = useRef(false)
  // The ?agent=/?c= pair the open-chat effect below last acted on. A refresh of the agent list or the conversation map (pushed by the agent-list event stream)
  // changes the effect's inputs without changing the address, and must never reset or switch the chat the customer has open.
  const appliedParams = useRef<string | null>(null)
  const paramsKey = `${agentParam ?? ''}|${cParam ?? ''}`
  const currentAgent = agents.find((a) => a.id === agentId) ?? agents.find((a) => a.is_default) ?? null

  const loadConvMap = useCallback(async () => {
    try {
      const d = await api<{ map: Record<string, string> }>(gbUrl('agents/conversation-map'))
      const next = d.map ?? {}
      setConvMap((prev) => (sameMap(prev, next) ? prev : next))
    } catch {
      /* the map is optional: everything then belongs to the main agent */
    } finally {
      setConvMapLoaded(true)
    }
  }, [])

  useEffect(() => {
    void loadConvMap()
  }, [loadConvMap])

  // New chat picker, cross-agent pick: the address change opens the picked agent's main chat first; clear it into a
  // fresh thread so the first message starts the thread. freshChat keeps the main chat from being reopened over it.
  useEffect(() => {
    if (!agentId || pendingFresh.current !== agentId) return
    pendingFresh.current = null
    const a = agentsQ.data?.items.find((x) => x.id === agentId)
    freshChat.current = Boolean(a?.conversation_id)
    setFreshThread(true)
    startNewConversation()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, agentsQ.data])

  // A real conversation on screen means the fresh-thread welcome no longer applies.
  useEffect(() => {
    if (activeId) setFreshThread(false)
  }, [activeId])

  const agentMissing = Boolean(agentParam && !agents.some((a) => a.id === agentParam))
  // BT-33: an agent named in the address that the list still lacks after this long does not exist.
  useEffect(() => {
    if (!agentParam || !agentMissing) return
    const t = setTimeout(() => setAgentWaitExpired(agentParam), 6000)
    return () => clearTimeout(t)
  }, [agentParam, agentMissing])

  useEffect(() => {
    // Act only when the address (?agent=, ?c=) has changed since this effect last acted on it. The effect also re-runs whenever the
    // agent list or the conversation map is refreshed; such a run must not reset or switch the customer's open chat (Nov 28 9:02 PM
    // ET test: a new chat was replaced by the main chat 60 ms after it was created, and the ?c= written for it was removed again).
    const changed = appliedParams.current !== paramsKey
    const validC = cParam && /^[\w-]{8,80}$/.test(cParam) ? cParam : null
    // BT-33: an agent that the list lacks is refreshed once; if it is still missing after that (or after 6 s) it does not exist.
    let missingForGood = false
    if (agentParam && agentsQ.data && agentMissing) {
      const seen = missingReloadedFor.current
      if (!seen || seen.agent !== agentParam) {
        missingReloadedFor.current = { agent: agentParam, data: agentsQ.data }
        agentsQ.reload()
      } else if (seen.data !== agentsQ.data) missingForGood = true
      if (agentWaitExpired === agentParam) missingForGood = true
    }
    // Wait until agentsQ.data has loaded so defaultAgentId is the real server default (e.g. 'admin'), not the fallback 'agent-lab' — prevents show -> flash -> reload on ?c= URLs.
    if (!agentsQ.data) return
    const decision = resolveChatAddress({
      agentParam,
      cParam: validC,
      agents,
      agentsLoaded: Boolean(agentsQ.data),
      convMap,
      convMapLoaded,
      defaultAgentId,
      local: localOwners.current,
      agentMissingForGood: missingForGood,
    })
    setAddressWaiting(decision.kind === 'wait' && Boolean(agentParam || validC))
    if (decision.kind === 'wait') {
      // BT-33: never show (or post into) another agent's chat while the address is still being worked out.
      if (changed && (agentParam || validC)) {
        openedFor.current = null
        setAgentId(null)
        setActiveId(null)
        setItems([])
        setStatus('idle')
        setJobs([])
        setJobsActiveCount(0)
      }
      return
    }
    if (decision.kind === 'drop-c') {
      // BT-33: ?c= is a conversation of a different agent than ?agent=. Drop it; the address then opens the agent's own chat.
      const url = new URL(window.location.href)
      url.searchParams.delete('c')
      window.history.replaceState(null, '', url.toString())
      return
    }
    if (decision.kind === 'conversation') {
      const c = decision.id
      if (changed && openedFor.current !== `c:${c}`) {
        openedFor.current = `c:${c}`
        setActiveId(c)
      }
      appliedParams.current = paramsKey
      if (changed || convMap[c]) setAgentId(decision.agentId)
      return
    }
    if (!agentsQ.data) return
    const want = decision.agentId
    const key = `a:${want}`
    const a = agents.find((x) => x.id === want)
    // The address named an agent that does not exist: leave it unapplied, so the list gaining that agent later still opens it.
    const applied = decision.fallback ? null : paramsKey
    if (openedFor.current === key) {
      appliedParams.current = applied
      // the agent's main chat was just started on the server: follow it without resetting the screen (never while a new chat is being created)
      if (a?.conversation_id && !activeId && !freshChat.current && !creatingRef.current && !freshIdRef.current) setActiveId(a.conversation_id)
      return
    }
    // The address is the same as last time and the chat on screen was opened by the customer (or by the address bar sync): keep it.
    if (!changed && appliedParams.current !== null) return
    openedFor.current = key
    appliedParams.current = applied
    setAgentId(want)
    setActiveId(decision.conversationId)
    setItems([])
    setStatus('idle')
    setJobs([])
    setJobsActiveCount(0)
    setBgWorkers([])
    setMobileList(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentParam, cParam, agentsQ.data, convMap, convMapLoaded, agentWaitExpired])

  // ?new=1 (the page headers' "Chat with your agent" button): once the address's agent is open, start a fresh thread with it
  // instead of showing its existing chat. Acts once per agent+address; the first message then creates the chat.
  const handoffParam = searchParams?.get('handoff') ?? null
  const handoffProject = searchParams?.get('project') ?? null
  const handoffHandled = useRef<string | null>(null)
  useEffect(() => {
    if (!handoffParam || handoffHandled.current === handoffParam) return
    handoffHandled.current = handoffParam
    const label = handoffProject?.trim() || 'my Builder project'
    setDraft((prev) =>
      prev.trim()
        ? prev
        : `Take over backend wiring for "${label}" (/app/agent-lab/builder?p=${handoffParam}). Review the approved front-end design and wire up the backend, database, forms, and APIs cleanly.`,
    )
    const url = new URL(window.location.href)
    url.searchParams.delete('handoff')
    url.searchParams.delete('project')
    window.history.replaceState(null, '', url.toString())
  }, [handoffParam, handoffProject])

  const newParam = searchParams?.get('new') ?? null
  const newThreadRef = useRef<(() => boolean) | null>(null)
  newThreadRef.current = () => {
    if (!agentId || !agentsQ.data || !openedFor.current) return false
    setActiveGroupId(null)
    startNewThread()
    sidebar.setOpenMobile(false)
    const url = new URL(window.location.href)
    url.searchParams.delete('new')
    url.searchParams.delete('c')
    url.searchParams.set('agent', agentId)
    openedFor.current = 'a:' + agentId
    appliedParams.current = agentId + '|'
    window.history.replaceState(null, '', url.toString())
    return true
  }
  useEffect(() => {
    const onNewThread = (e: Event) => {
      if (newThreadRef.current?.()) e.preventDefault()
    }
    window.addEventListener(AGENT_NEW_THREAD_EVENT, onNewThread)
    return () => window.removeEventListener(AGENT_NEW_THREAD_EVENT, onNewThread)
  }, [])
  useEffect(() => {
    if (newParam !== '1' || !agentId || !agentsQ.data) return
    if (agentParam && agentId !== agentParam) return
    if (!openedFor.current) return
    newThreadRef.current?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newParam, agentParam, agentId, agentsQ.data, activeId])

  // BT-33, the general rule: the open conversation must belong to the selected agent. If it does not (a stale ?c=, a fast switch between
  // agents, a late list), the screen returns to a new, empty chat for the selected agent. The server's map is read fresh before deciding.
  const ownerCtx: OwnerContext = { local: localOwners.current, convMap, agents, defaultAgentId }
  const ownerCtxRef = useRef(ownerCtx)
  ownerCtxRef.current = ownerCtx
  useEffect(() => {
    if (!activeId || !agentId || !convMapLoaded || !agentsQ.data) return
    if (conversationBelongsTo(activeId, agentId, ownerCtxRef.current)) return
    let cancelled = false
    void (async () => {
      let fresh = ownerCtxRef.current.convMap
      try {
        const d = await api<{ map: Record<string, string> }>(gbUrl('agents/conversation-map'))
        fresh = d.map ?? fresh
        setConvMap((prev) => (sameMap(prev, fresh) ? prev : fresh))
      } catch {
        /* decide on what is known */
      }
      if (cancelled || activeIdRef.current !== activeId) return
      if (conversationBelongsTo(activeId, agentId, { ...ownerCtxRef.current, convMap: fresh })) return
      console.warn('[agent-lab chat] conversation belongs to another agent; opening a new chat', { activeId, agentId })
      freshChat.current = Boolean(agentsQ.data?.items.find((a) => a.id === agentId)?.conversation_id)
      openedFor.current = `a:${agentId}`
      setActiveId(null)
      setItems([])
      setStatus('idle')
      setJobs([])
      setJobsActiveCount(0)
      const url = new URL(window.location.href)
      if (url.searchParams.has('c')) {
        url.searchParams.delete('c')
        window.history.replaceState(null, '', url.toString())
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, agentId, convMap, convMapLoaded, agentsQ.data])

  useEffect(() => {
    setMobileAgents(false)
  }, [paramsKey])

  useEffect(() => {
    if (!panelParam) return
    if (panelParam === 'vault') setShowVault(true)
    else if (panelParam === 'screen') setShowScreen(true)
    else if (panelParam === 'files') {
      if (window.matchMedia('(max-width: 767px)').matches) setMobileFiles(true)
      else {
        filesUserClosed.current = false
        setFilesOpen(true)
      }
    }
    // Drop ?panel= once applied, so picking the same menu item again reopens the panel (null state: see the ?c= effect below).
    const url = new URL(window.location.href)
    url.searchParams.delete('panel')
    window.history.replaceState(null, '', url.toString())
  }, [panelParam])

  // chattest-batch: keep the open chat in the address bar (?c=<id>), so a reload reopens it instead of the main chat.
  // The page read ?c= but never wrote it. openedFor is set first so the URL change does not reset the open chat.
  useEffect(() => {
    if (typeof window === 'undefined' || !activeId || !agentId) return
    const url = new URL(window.location.href)
    const main = currentAgent?.conversation_id === activeId
    const want = main ? null : activeId
    if ((url.searchParams.get('c') ?? null) === want) return
    if (want) {
      url.searchParams.set('c', want)
      openedFor.current = `c:${want}`
    } else {
      url.searchParams.delete('c')
      openedFor.current = `a:${agentId}`
    }
    if (agentId !== defaultAgentId || url.searchParams.has('agent') || !want) url.searchParams.set('agent', agentId)
    // null, not window.history.state: Next's patched history.replaceState (next/dist/client/components/app-router.js) skips the router when the
    // state it is given already carries Next's own __NA marker, so the address bar changed but useSearchParams (cParam) stayed stale.
    // With null the router is told (docs 01-app/02-guides/single-page-applications.md "Shallow routing on the client").
    window.history.replaceState(null, '', url.toString())
  }, [activeId, agentId, currentAgent?.conversation_id, defaultAgentId])

  // Hand-offs to and from the open chat (the strip above the messages). Loaded when the chat opens and again when a
  // turn starts or finishes (loadTurnExtras below); no timer.
  const loadHandoffs = useCallback(async (id: string) => {
    try {
      const d = await api<{ items: Handoff[] }>(gbUrl(`delegations?conversation=${encodeURIComponent(id)}&limit=20`))
      if (activeIdRef.current === id) setHandoffs(d.items ?? [])
    } catch {
      /* optional */
    }
  }, [])
  useEffect(() => {
    setHandoffs([])
    if (activeId) void loadHandoffs(activeId)
  }, [activeId, loadHandoffs])

  // Starter chips derive from the open agent's enabled responsibilities — the standing work it owns — never a
  // hard-coded list. Loaded once per agent; the chips only render while a thread is empty.
  useEffect(() => {
    if (!agentId) return
    let cancelled = false
    void (async () => {
      try {
        const d = await api<{ items: RespRow[] }>(gbUrl(`responsibilities?agent=${encodeURIComponent(agentId)}`))
        if (cancelled) return
        const chips = (d.items ?? [])
          .filter((r) => !r.done && !r.paused && r.status !== 'paused')
          .slice(0, 4)
          .map((r) => {
            const label = displayName(r.name || r.title) || (r.name ?? r.title ?? '')
            const ask = label.length > 60 || /[.!?]$/.test(label) ? label : `Let's do this now: ${label}`
            return { id: r.id, label, ask }
          })
          .filter((c) => c.label)
        setRespChips(chips)
      } catch {
        if (!cancelled) setRespChips([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [agentId])

  useEffect(() => {
    filesUserClosed.current = false
    setMobileFiles(false)
  }, [activeId])

  useEffect(() => {
    if (files.length === 0) {
      setFilesOpen(false)
      return
    }
    if (!filesUserClosed.current && window.matchMedia('(max-width: 767px)').matches) setFilesOpen(true)
  }, [files.length])

  const loadConversations = useCallback(async (opts?: { fresh?: boolean }) => {
    try {
      const data = await fetchAgentLabConversations<Conversation>(conversationsListUrl(), opts)
      const cleaned = (data.conversations ?? []).map((c) => ({ ...c, title: cleanThreadTitle(c.title) }))
      convNextOffsetRef.current = typeof data.nextOffset === 'number' ? data.nextOffset : cleaned.length
      setConversationsHasMore(Boolean(data.hasMore))
      setConversations((prev) => {
        if (prev.length > cleaned.length) {
          // Preserve any extra pages the user already loaded via "Load more", updating the top slice in place.
          const topIds = new Set(cleaned.map((c) => c.id))
          const rest = prev.filter((c) => !topIds.has(c.id))
          const merged = [...cleaned, ...rest]
          return JSON.stringify(prev) === JSON.stringify(merged) ? prev : merged
        }
        return JSON.stringify(prev) === JSON.stringify(cleaned) ? prev : cleaned
      })
    } catch {
      // chattest-batch: the chat list is refreshed again shortly; a single slow answer is not an outage.
    }
  }, [])

  const loadMoreConversations = useCallback(async () => {
    const searching = debouncedSearch.trim()
    if (loadingMoreConvs || !(searching ? searchHasMore : conversationsHasMore)) return
    setLoadingMoreConvs(true)
    try {
      const offset = searching ? searchNextOffsetRef.current : convNextOffsetRef.current || conversations.length
      const data = await fetchAgentLabConversations<Conversation>(
        conversationsListUrl({ offset, q: searching || undefined }),
      )
      if (searching) {
        if (searchQueryRef.current !== searching) return
        const cleanedSearch = (data.conversations ?? []).map((c) => ({ ...c, title: cleanThreadTitle(c.title) }))
        searchNextOffsetRef.current = typeof data.nextOffset === 'number' ? data.nextOffset : offset + cleanedSearch.length
        setSearchHasMore(Boolean(data.hasMore))
        setSearchResults((prev) => {
          const seen = new Set(prev.map((c) => c.id))
          const fresh = cleanedSearch.filter((c) => !seen.has(c.id))
          return fresh.length ? [...prev, ...fresh] : prev
        })
        return
      }
      const cleaned = (data.conversations ?? []).map((c) => ({ ...c, title: cleanThreadTitle(c.title) }))
      convNextOffsetRef.current = typeof data.nextOffset === 'number' ? data.nextOffset : offset + cleaned.length
      setConversationsHasMore(Boolean(data.hasMore))
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id))
        const fresh = cleaned.filter((c) => !seen.has(c.id))
        return fresh.length ? [...prev, ...fresh] : prev
      })
    } catch {
      /* ignore; user can retry */
    } finally {
      setLoadingMoreConvs(false)
    }
  }, [loadingMoreConvs, conversationsHasMore, conversations.length, debouncedSearch, searchHasMore])

  // The checklist is the agent's task record (log/task.json): milestones, each with its success criteria.
  const loadTask = useCallback(async () => {
    if (!activeId) return setTask(null)
    try {
      const d = await api<{ task: TaskRecord | null }>(`/api/agent-lab/conversations/${encodeURIComponent(activeId)}/tasks`)
      setTask(d.task && (d.task.milestones.length || d.task.criteria.length) ? d.task : null)
    } catch {
      /* the checklist is optional */
    }
  }, [activeId])

  // The files panel shows the current conversation's job folder only.
  const loadFiles = useCallback(async () => {
    if (!activeId) {
      setFiles([])
      setTask(null)
      return
    }
    void loadTask()
    try {
      const data = await api<{ files: FileEntry[] }>(`/api/agent-lab/files?conversation=${encodeURIComponent(activeId)}`)
      // The server already hides log/, work/ and helper internals; a background job's finished files (helpers/<id>/out/) stay.
      setFiles((data.files ?? []).filter((f) => !/(?:^|\/)(?:log|work)\//.test(f.path) && !/(?:^|\/)helpers\/[^/]+\/(?!out\/)/.test(f.path)))
    } catch {
      /* the list is optional */
    }
  }, [activeId, loadTask])

  useEffect(() => {
    setPreview(null)
  }, [activeId])

  // Pinned result pane: the newest presented file opens (or swaps into) the pane beside the chat on desktop, and
  // stays while the conversation continues. Closing it dismisses that file; a newer presentation reopens the pane.
  const latestPresented = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const f = items[i].files
      if (items[i].type === 'files' && f?.length) return f[f.length - 1]
    }
    return null
  }, [items])
  useEffect(() => {
    if (latestPresented && latestPresented.url !== dismissedPin.current) setPinned(latestPresented)
  }, [latestPresented])
  useEffect(() => {
    dismissedPin.current = null
    setPinned(null)
  }, [activeId])

  /** Status from the history load or the live stream; also kept on the conversation's row in the list. */
  const applyStatus = useCallback((id: string, status: string) => {
    setStatus(status)
    setConversations((prev) => {
      const i = prev.findIndex((c) => c.id === id)
      if (i < 0 || prev[i].status === status) return prev
      const next = prev.slice()
      next[i] = { ...next[i], status }
      return next
    })
  }, [])

  /** Add items from the history load (reset) or the live stream; ids already shown and same-turn repeated replies are skipped. */
  const mergeItems = useCallback((rawIncoming: Item[], reset = false) => {
    // Belt and braces with the server: the internal agent identity block never reaches a customer bubble.
    const incoming = cleanIdentityItems(rawIncoming)
    setItems((prev) => {
      const base = reset ? prev.filter((i) => i.pending) : prev
      const seen = new Set(base.map((i) => i.id))
      const fresh: Item[] = []
      let last = lastMessageOf(base)
      for (const i of incoming) {
        // An id already shown, or an agent reply that only repeats the one just above it in the same turn (message + finish).
        if (seen.has(i.id)) continue
        const reason = last ? duplicateAgentReplyReason([last], i) : null
        if (reason) {
          console.info('[agent-lab chat] dropped duplicate agent message', { id: i.id, ts: i.ts, reason })
          continue
        }
        fresh.push(i)
        if (i.type === 'message') last = i
      }
      if (!fresh.length && !reset) {
        // Nothing new: keep the very same list (a new array re-renders the whole thread).
        const done = pendingDone(prev)
        return done.length === prev.length ? prev : done
      }
      return pendingDone(withPendingLast([...base, ...fresh]))
    })
  }, [])

  /** Prepend an older page of items above the current thread, deduplicating by id. */
  const prependItems = useCallback((rawOlder: Item[]) => {
    const older = cleanIdentityItems(rawOlder)
    if (!older.length) return
    setItems((prev) => {
      const seen = new Set(prev.map((i) => i.id))
      const fresh: Item[] = []
      for (const i of older) {
        if (seen.has(i.id)) continue
        seen.add(i.id)
        fresh.push(i)
      }
      return fresh.length ? [...fresh, ...prev] : prev
    })
  }, [])

  /** One history load (only the last couple of bubbles on initial open; older messages lazy-load on scroll-up); the live stream takes over after it. */
  const loadHistory = useCallback(async (id: string, opts: { reset?: boolean } = {}) => {
    const reset = opts.reset !== false
    const url = reset ? `/api/agent-lab/conversations/${encodeURIComponent(id)}` : `/api/agent-lab/conversations/${encodeURIComponent(id)}?limit=20`
    const data = await api<{ items: Item[]; status: string; lastTs: string | null; hasMore?: boolean; firstSeq?: number | null }>(url)
    // BT-33: they switched chats (or agents) while this loaded: its items must not appear in the chat that is open now.
    if (activeIdRef.current !== id) return data.status
    lastTs.current = data.lastTs
    noteSeqs(data.items)
    applyStatus(id, data.status)
    if (reset) {
      instantBottomScrollRef.current = true
      setHasMore(Boolean(data.hasMore))
      firstSeqRef.current = typeof data.firstSeq === 'number' ? data.firstSeq : null
    }
    mergeItems(data.items, reset)
    setLoadedHistoryId(id)
    return data.status
  }, [applyStatus, mergeItems])

  /** Lazy-load the next older window when scrolling to the top, preserving the viewport's scroll position. */
  const loadOlder = useCallback(async () => {
    const id = activeIdRef.current
    const before = firstSeqRef.current
    if (!id || !before || loadingOlderRef.current) return
    loadingOlderRef.current = true
    setLoadingOlder(true)
    try {
      const data = await api<{ items: Item[]; hasMore?: boolean; firstSeq?: number | null }>(
        `/api/agent-lab/conversations/${encodeURIComponent(id)}?beforeSeq=${before}`,
      )
      if (activeIdRef.current !== id) return
      const el = scrollRef.current
      if (el && data.items.length) {
        prependSnapRef.current = { height: el.scrollHeight, top: el.scrollTop }
        skipBottomScrollRef.current = true
      }
      setHasMore(Boolean(data.hasMore))
      firstSeqRef.current = typeof data.firstSeq === 'number' ? data.firstSeq : null
      prependItems(data.items)
    } catch {
      /* leave hasMore as-is so a later scroll-up can retry */
    } finally {
      loadingOlderRef.current = false
      setLoadingOlder(false)
    }
  }, [prependItems])

  useEffect(() => {
    void loadFiles()
  }, [loadFiles])

  // Defer the recent-chats list fetch until after first paint / active chat load so the upstream chat index never delays the open chat.
  // Load once; later changes arrive through send, turn-end and team events, not when the agent list object changes.
  const agentsReady = Boolean(agentsQ.data)
  const conversationsRequested = useRef(false)
  useEffect(() => {
    if (!agentsReady || conversationsRequested.current) return
    const timer = window.setTimeout(() => {
      conversationsRequested.current = true
      void loadConversations()
    }, activeIdRef.current ? 150 : 0)
    return () => window.clearTimeout(timer)
  }, [agentsReady, loadConversations])

  const pollJobs = useCallback(async (id: string, signal?: AbortSignal): Promise<JobsPollResult> => {
    const gen = jobsPollGenRef.current
    try {
      const data = await fetchJobs(id, signal)
      if (gen !== jobsPollGenRef.current) return { ok: false, stale: true }
      setJobs(data.jobs)
      setJobsActiveCount(data.active)
      return { ok: true, active: data.active }
    } catch (e) {
      const aborted = signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')
      if (aborted || gen !== jobsPollGenRef.current) return { ok: false, stale: true }
      setJobs([])
      setJobsActiveCount(0)
      return { ok: false, error: true }
    }
  }, [])

  const running = RUNNING.has(status)
  itemsRef.current = items
  // Admin detail view: one row per tool call (the engine sends a start and a finish event for each).
  const detailItems = useMemo(() => {
    if (!showDetail) return items
    const last = new Map<string, number>()
    items.forEach((i, n) => { if (i.step?.callId) last.set(i.step.callId, n) })
    return items.filter((i, n) => !i.step?.callId || last.get(i.step.callId) === n)
  }, [items, showDetail])
  activeIdRef.current = activeId
  useEffect(() => {
    freshIdRef.current = null
  }, [activeId])

  useEffect(() => {
    jobsPollGenRef.current += 1
    jobsAbortRef.current?.abort()
    const ac = new AbortController()
    jobsAbortRef.current = ac
    setJobs([])
    setJobsActiveCount(0)
    return () => ac.abort()
  }, [activeId])

  // Background jobs: loaded when the chat opens, then again when a turn starts or finishes (loadTurnExtras).
  // A job's progress reaches the chat as conversation events, so no timer is needed.
  useEffect(() => {
    if (!activeId) return
    void pollJobs(activeId, jobsAbortRef.current?.signal)
  }, [activeId, pollJobs])

  // Zero-polling notifications push stream: refresh team/needs-you state when responsibility_created arrives.
  useEffect(() => {
    return subscribeNotificationsEvents((payload) => {
      if (payload && (payload.kind === 'responsibility_created' || payload.event === 'responsibility_created')) {
        agentsQ.reload()
      }
    })
  }, [agentsQ])

  // Non-blocking background workers & M5 turn/voice SSE: pure push stream (zero polling, cleanly closed on unmount/switch).
  useEffect(() => {
    setBgWorkers([])
    setTurnStatus(null)
    setVoiceHandoffBanner(null)
    if (!activeId || !WORKER_UUID_RE.test(activeId)) return

    let closed = false
    const upsertWorker = (worker: BgWorker) => {
      if (!worker || !worker.job_id) return
      setBgWorkers((prev) => {
        const idx = prev.findIndex((w) => w.job_id === worker.job_id)
        if (idx === -1) return [worker, ...prev].slice(0, 24)
        const next = prev.slice()
        next[idx] = worker
        return next
      })
    }

    const resyncSnapshot = async () => {
      try {
        const data = await api<{ workers?: BgWorker[] }>(
          `/api/agent-lab/conversations/${encodeURIComponent(activeId)}/workers`,
        )
        if (!closed && Array.isArray(data.workers)) setBgWorkers(data.workers)
      } catch {
        /* ignore transient resync error; SSE stays connected */
      }
    }

    const es = new EventSource(`/api/agent-lab/conversations/${encodeURIComponent(activeId)}/workers/events`)
    es.addEventListener('snapshot', (ev: MessageEvent) => {
      if (closed) return
      try {
        const parsed = JSON.parse(ev.data) as { workers?: BgWorker[] }
        if (Array.isArray(parsed.workers)) setBgWorkers(parsed.workers)
      } catch {
        /* ignore malformed frame */
      }
    })
    const onWorkerFrame = (ev: MessageEvent) => {
      if (closed) return
      try {
        upsertWorker(JSON.parse(ev.data) as BgWorker)
      } catch {
        /* ignore malformed frame */
      }
    }
    for (const name of [
      'worker_queued',
      'worker_started',
      'worker_progress',
      'worker_steered',
      'worker_completed',
      'worker_aborted',
      'worker_failed',
    ]) {
      es.addEventListener(name, onWorkerFrame)
    }
    // M5 P2-04: single plain-English working status line from turn_status (zero per-worker chips).
    es.addEventListener('turn_status', (ev: MessageEvent) => {
      if (closed) return
      const parsed = parseTurnStatus(typeof ev.data === 'string' ? ev.data : '{}')
      if (!parsed) return
      if (parsed.project_slug) setActiveProjectSlug(parsed.project_slug)
      setTurnStatus(parsed.active_workers > 0 ? parsed : null)
    })
    // M5 P2-18: Cascade Stop confirmation clears working line & inline Stop button immediately.
    const onTurnAborted = (ev: MessageEvent) => {
      if (closed) return
      parseTurnAborted(typeof ev.data === 'string' ? ev.data : '{}', ev.type)
      setTurnStatus(null)
      setBgWorkers((prev) =>
        prev.map((w) => (w.status === 'running' || w.status === 'queued' ? { ...w, status: 'aborted' } : w)),
      )
      setJobsActiveCount(0)
      setStatus('idle')
      sendBusy.current = false
      setStoppingRun(false)
    }
    es.addEventListener('turn_aborted', onTurnAborted)
    es.addEventListener('cancelled_by_user', onTurnAborted)
    // M5 P2-05: Voice worker handoff/summary smoothly surfaces in chat and notifies voice-call UI.
    es.addEventListener('voice_worker_complete', (ev: MessageEvent) => {
      if (closed) return
      const parsed = parseVoiceWorkerComplete(typeof ev.data === 'string' ? ev.data : '{}')
      if (!parsed) return
      setTurnStatus(null)
      if (parsed.project_slug) setActiveProjectSlug(parsed.project_slug)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(VOICE_WORKER_COMPLETE_EVENT, { detail: parsed }))
      }
      if (parsed.spoken_summary) {
        setVoiceHandoffBanner({
          id: parsed.full_message_id || `voice-${Date.now()}`,
          summary: parsed.spoken_summary,
        })
      }
      void loadHistory(activeId, { reset: false }).catch(() => {})
    })
    es.addEventListener('lagged', () => {
      if (!closed) void resyncSnapshot()
    })

    return () => {
      closed = true
      es.close()
    }
  }, [activeId, loadHistory])

  /**
   * Side panels (jobs strip, hand-offs, checklist, desktop notice): loaded when the chat opens and once when a turn
   * starts or finishes. Not on every live-stream event: that re-read the job folder (bash on the agent server) about
   * every 3 s while the agent worked.
   */
  const loadTurnExtras = useCallback((id: string) => {
    if (activeIdRef.current !== id) return
    void pollJobs(id, jobsAbortRef.current?.signal)
    void loadHandoffs(id)
    void loadTask()
    void reloadDesk()
  }, [pollJobs, loadHandoffs, loadTask, reloadDesk])

  // Open a conversation: load its history once, then follow it live over Server-Sent Events
  // (/api/agent-lab/conversations/[id]/live). The browser's EventSource reconnects by itself after a cleanly dropped
  // connection. Two cases it does not cover, both handled here on top of it:
  //  - CLOSED (the server answered an error): retried with backoff, not only when the tab is next used.
  //  - Silently stalled (an open stream that stopped delivering, or a reconnect attempt that never got an answer): the
  //    server sends a `ping` at least every 15 s, so after LIVE_STALL_MS with no frame at all the watchdog closes the
  //    EventSource and reconnects.
  // Every reconnect first reloads the history (the same load as opening the chat), so whatever happened while the stream
  // was down (replies, the turn ending) shows, then follows live again from the newest event.
  const liveCallbacksRef = useRef({ loadFiles, loadConversations, loadTurnExtras, reloadDesk })
  liveCallbacksRef.current = { loadFiles, loadConversations, loadTurnExtras, reloadDesk }

  useEffect(() => {
    if (!activeId) {
      liveOpenedForRef.current = null
      return
    }
    let stopped = false
    let es: EventSource | null = null
    let wasRunning = false
    // chattest-batch: show the banner only for a real, sustained outage (45 s or more without a connection).
    let failSince = 0
    // Watchdog state: when the stream last proved it was alive, the pending reconnect, and the next backoff step.
    let lastFrame = Date.now()
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let reconnecting = false
    let backoff = LIVE_RETRY_MIN_MS
    // Set once the first history load has finished and the first stream was opened (before that nothing reconnects).
    let ready = false
    const alive = () => {
      lastFrame = Date.now()
    }
    // catchUp: the turn ended on the live stream (not a reconnect, which just reloaded the history itself): one history
    // read reconciles the thread. Dec 16 2026: this single read per turn replaces the full-history reload on every
    // finish-check (verify) frame.
    const onTurnState = (s: string, catchUp = false) => {
      const isRunning = RUNNING.has(s)
      if (wasRunning && !isRunning) {
        setStreamText('')
        void liveCallbacksRef.current.loadFiles()
        void liveCallbacksRef.current.loadConversations({ fresh: true })
        if (catchUp) void loadHistory(activeId, { reset: false }).catch(() => {})
      }
      if (wasRunning !== isRunning) {
        // Other parts of the page (notifications, agent list, desktop notice) refresh once on a turn change.
        window.dispatchEvent(new Event(LIVE_ACTIVITY))
        liveCallbacksRef.current.loadTurnExtras(activeId)
      }
      wasRunning = isRunning
    }
    let reconnectAttempts = 0
    const stopUnavailable = () => {
      if (stopped) return
      stopped = true
      es?.close()
      es = null
      clearTimeout(reconnectTimer)
      reconnectTimer = undefined
      if (activeIdRef.current === activeId) { setError(THREAD_UNAVAILABLE); setLoadedHistoryId(activeId) }
    }
    /** Drop the current stream (if any) and follow again after a backoff wait, catching up from the history first. */
    const reconnect = (why: string, immediate = false) => {
      if (stopped) return
      if (!reconnecting && !immediate) {
        reconnectAttempts += 1
        if (reconnectAttempts > LIVE_MAX_RECONNECTS) {
          stopUnavailable()
          return
        }
      }
      if (reconnecting) {
        // Already waiting: only a tab-shown retry skips the rest of the wait. Already reloading: let that one finish.
        if (!immediate || reconnectTimer === undefined) return
        clearTimeout(reconnectTimer)
      }
      es?.close()
      es = null
      // Phase 1: a reconnect never carries a draft across — the old attempt's text dies here, before history
      // reloads and the new stream's own empty draft frame arrives.
      setStreamText('')
      draftAttempt.current = null
      reconnecting = true
      if (!failSince) failSince = Date.now()
      if (Date.now() - failSince >= 45_000) setError(LIVE_RECONNECTING)
      const wait = immediate ? 0 : backoff
      if (!immediate) backoff = Math.min(backoff * 2, LIVE_RETRY_MAX_MS)
      console.info('[agent-lab live] reconnecting', { conversation: activeId, why, waitMs: wait })
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined
        if (stopped) return
        void loadHistory(activeId, { reset: false })
          .then((s) => {
            if (!stopped) onTurnState(s)
          })
          .catch((e) => {
            if (isTerminalThreadError(e)) stopUnavailable()
          })
          .finally(() => {
            reconnecting = false
            openLive()
          })
      }, wait)
    }
    const openLive = () => {
      if (stopped || es) return
      const after = lastTs.current
      lastFrame = Date.now()
      es = new EventSource(`/api/agent-lab/conversations/${encodeURIComponent(activeId)}/live?afterSeq=${lastSeq.current}${after ? `&after=${encodeURIComponent(after)}` : ''}`)
      es.addEventListener('unavailable', () => {
        stopUnavailable()
      })
      es.addEventListener('open', () => {
        alive()
        failSince = 0
        backoff = LIVE_RETRY_MIN_MS
        // Clear only the stream's own reconnecting notice: a send error (e.g. the chat limit) must stay on screen.
        setError((e) => (e === LIVE_RECONNECTING ? null : e))
      })
      const openedAt = Date.now()
      es.addEventListener('ping', () => {
        alive()
        // Only a stream that stayed connected resets the reconnect budget.
        if (Date.now() - openedAt >= 10_000) reconnectAttempts = 0
      })
      es.addEventListener('questions', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { questions?: QuestionPending[] }
        const open = d.questions ?? []
        const isApproval = (q: QuestionPending) => q.questions.some((x) => x.intent?.kind === 'approval')
        setApprovals(open.filter(isApproval).map((q) => ({ ...q, chat: activeId })))
        setAsks(open.filter((q) => !isApproval(q)).map((q) => ({ ...q, chat: activeId })))
      })
      es.addEventListener('status', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { status: string; startFailed?: boolean }
        applyStatus(activeId, d.status)
        void reloadTakeover()
        if (d.startFailed) {
          mergeItems([{ id: `start-failed-${activeId}`, ts: new Date().toISOString(), type: 'error', text: 'This chat could not start. Please send your message again.', isError: true }])
        }
        onTurnState(d.status, true)
      })
      es.addEventListener('items', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { items: Item[]; lastTs: string | null; lastSeq?: number | null }
        if (d.lastTs && (!lastTs.current || d.lastTs > lastTs.current)) lastTs.current = d.lastTs
        if (typeof d.lastSeq === 'number' && d.lastSeq > lastSeq.current) lastSeq.current = d.lastSeq
        noteSeqs(d.items)
        // A saved agent message or a new step ends the streamed draft (the saved copy replaces it).
        if (d.items.some((i) => i.role === 'agent' || i.type === 'action')) setStreamText('')
        mergeItems(d.items)
        // The agent just presented files (stock `present`): refresh the Files panel now, not only when the turn ends.
        if (d.items.some((i) => i.type === 'files')) void liveCallbacksRef.current.loadFiles()
        // A sign-in hand-off (the agent waiting on its screen) starts mid-turn: check the desktop notice when the
        // agent runs `handoff`, not on every event.
        if (d.items.some((i) => i.type === 'action' && /(?:^|[\s;&|/])handoff(?:\s|$)/.test(i.text))) void liveCallbacksRef.current.reloadDesk()
        // Takeover state is re-read on live events (no polling): browser steps and turn messages can start or end a hand-off.
        if (d.items.some((i) => i.type === 'message' || /browser|takeover|handoff/i.test(`${i.tool ?? ''} ${i.title ?? ''}`))) void reloadTakeover()
      })
      es.addEventListener('builder', (m) => {
        alive()
        // Phase 1: the finish check's verdict is a first-class live event here (it used to have no listener, so a
        // sent-back reply stayed rendered until a stall-triggered reload). On a verify record: remove every
        // rendered copy of a rejected reply (h-<seq>, exactly the Builder page's rejectedIds discipline), clear
        // the live draft. Dec 16 2026 (no polling): no full-history reload here any more; the route's hold already drops a
        // rejected reply and releases the accepted one as an `items` frame, and the turn's end does one catch-up read.
        try {
          const d = JSON.parse((m as MessageEvent<string>).data) as { kind?: string; phase?: string; rejected?: number[] }
          if (d.kind !== 'verify') return
          const rej = rejectedItemIds(Array.isArray(d.rejected) ? d.rejected : [])
          if (rej.size) {
            setItems((prev) => prev.filter((i) => !rej.has(i.id)))
            setStreamText('')
            draftAttempt.current = null
          }
        } catch {
          /* a malformed builder frame never breaks the stream */
        }
      })
      es.addEventListener('gone', () => {
        es?.close()
        es = null
        stopped = true
      })
      es.addEventListener('draft', (m) => {
        alive()
        const d = JSON.parse((m as MessageEvent<string>).data) as { text: string; attemptId?: string | null; revision?: number | null }
        // Drafts are keyed by (session, attemptId): a frame from a different attempt replaces the bubble; a
        // frame with an older revision of the same attempt is a stale replay and is ignored.
        const cur = draftAttempt.current
        if (d.attemptId != null && cur && cur.attemptId === d.attemptId && typeof d.revision === 'number' && d.revision < cur.revision) return
        draftAttempt.current = { attemptId: d.attemptId ?? null, revision: typeof d.revision === 'number' ? d.revision : 0 }
        if (!d.text) draftAttempt.current = null
        setStreamText(d.text)
      })
      es.addEventListener('reasoning', (m) => {
        alive()
        try {
          const d = JSON.parse((m as MessageEvent<string>).data) as { text?: string; phase?: string }
          if (d.phase === 'start') setReasoningSummary('')
          else if (typeof d.text === 'string') setReasoningSummary(d.text)
        } catch {
          /* ignore malformed reasoning frame */
        }
      })
      es.addEventListener('error', () => {
        // Phase 1: an errored stream's draft is not the agent's reply — clear it instead of letting it sit
        // rendered across the reconnect (the reconnect path clears it again before reloading history).
        setStreamText('')
        draftAttempt.current = null
        if (!failSince) failSince = Date.now()
        if (Date.now() - failSince >= 45_000) setError(LIVE_RECONNECTING)
        // readyState CLOSED = the browser gave up (an HTTP error, not a dropped stream): retry with backoff ourselves.
        if (es?.readyState === EventSource.CLOSED) reconnect('closed by the server')
      })
    }
    // Stall watchdog. Background tabs may run this late (browsers throttle timers); it still fires, and coming back to the
    // tab checks at once (onVisible).
    const stalled = () => !!es && Date.now() - lastFrame > LIVE_STALL_MS
    const watchdog = setInterval(() => {
      if (!stopped && !reconnecting && stalled()) reconnect(`no frame for ${Math.round((Date.now() - lastFrame) / 1000)} s`)
    }, LIVE_WATCHDOG_MS)
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || stopped || !ready) return
      // Back on the tab: a stream that is down or stalled reconnects now instead of after the remaining backoff wait.
      if (!es || stalled()) {
        backoff = LIVE_RETRY_MIN_MS
        reconnect(es ? 'stalled (tab shown)' : 'not connected (tab shown)', true)
      }
    }
    const sameConversation = liveOpenedForRef.current === activeId
    liveOpenedForRef.current = activeId
    if (!sameConversation) {
      lastTs.current = null
      lastSeq.current = 0
      draftAttempt.current = null
      firstSeqRef.current = null
      loadingOlderRef.current = false
      prependSnapRef.current = null
      skipBottomScrollRef.current = false
      setHasMore(false)
      setLoadingOlder(false)
      setStreamText('')
      const keep = keepPendingRef.current
      keepPendingRef.current = false
      setItems((prev) => (keep ? prev.filter((i) => i.pending) : []))
      if (keep) {
        // Brand-new chat just created by send(): there is no prior history, so attach /live immediately
        // instead of blocking SSE behind a GET /conversations/[id] round-trip.
        setLoadedHistoryId(activeId)
        wasRunning = true
        ready = true
        openLive()
      } else {
        void loadHistory(activeId)
          .then((s) => {
            wasRunning = RUNNING.has(s)
          })
          .catch((e) => {
            if (stopped || activeIdRef.current !== activeId) return
            if (isTerminalThreadError(e)) stopUnavailable()
            else { setError('Could not load this chat. Please try again.'); setLoadedHistoryId(activeId) }
          })
          .finally(() => {
            ready = true
            openLive()
          })
      }
    } else {
      // Same chat: keep the messages on screen. Clearing them here jumped the view to the top,
      // and the history reload then scrolled back to the bottom.
      keepPendingRef.current = false
      void loadHistory(activeId, { reset: false })
        .then((s) => {
          wasRunning = RUNNING.has(s)
        })
        .catch((e) => {
          if (stopped || activeIdRef.current !== activeId) return
          if (isTerminalThreadError(e)) stopUnavailable()
          else { setError('Could not load this chat. Please try again.'); setLoadedHistoryId(activeId) }
        })
        .finally(() => {
          ready = true
          openLive()
        })
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      stopped = true
      es?.close()
      clearInterval(watchdog)
      clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [activeId, loadHistory, applyStatus, mergeItems, liveRetry])

  // A thread's loading error belongs to that thread only: leaving it (or starting a new one) clears the banner.
  useEffect(() => {
    return () => {
      setError((e) => (e === THREAD_UNAVAILABLE || e === LIVE_RECONNECTING || e === 'Could not load this chat. Please try again.' ? null : e))
    }
  }, [activeId, liveRetry])

  useLayoutEffect(() => {
    const snap = prependSnapRef.current
    const el = scrollRef.current
    if (!snap || !el) return
    prependSnapRef.current = null
    el.scrollTop = snap.top + (el.scrollHeight - snap.height)
  }, [items])

  useEffect(() => {
    if (skipBottomScrollRef.current) {
      skipBottomScrollRef.current = false
      return
    }
    instantBottomScrollRef.current = false
    const pane = scrollRef.current
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [items.length])

  function clearAcceptTimer(pendingId?: string) {
    if (!pendingId) return
    const t = acceptTimers.current.get(pendingId)
    if (t) {
      clearTimeout(t)
      acceptTimers.current.delete(pendingId)
    }
  }

  /** The bubble is sent: our server has it, or a second has passed. Delivery to the agent can still be in progress. */
  function markAccepted(pendingId?: string) {
    if (!pendingId) return
    clearAcceptTimer(pendingId)
    setItems((prev) =>
      prev.some((i) => i.id === pendingId && i.pending && !i.accepted)
        ? prev.map((i) => (i.id === pendingId ? { ...i, accepted: true } : i))
        : prev,
    )
  }

  /** Queue one send behind the ones already going out, so several quick messages arrive in order and none is skipped. */
  function enqueueSend(task: () => Promise<void>) {
    setInflight((n) => n + 1)
    sendChain.current = sendChain.current
      .then(task)
      .catch(() => {})
      .finally(() => setInflight((n) => Math.max(0, n - 1)))
  }

  /** Shown at once while the message goes out; replaced by the saved copy. */
  function showPending(text: string, fileNames: string[] = []) {
    const words = text || FILES_ONLY_TEXT
    const key = messageKey(words)
    const already = itemsRef.current.filter((i) => i.type === 'message' && i.role === 'user' && messageKey(i.text) === key).length
    const item: Item = {
      id: `local-${Date.now()}-${++pendingSeq.current}`,
      ts: new Date().toISOString(),
      type: 'message',
      role: 'user',
      text: withAttachmentLine(words, fileNames),
      pending: true,
      pendingBase: already,
    }
    setItems((prev) => [...prev, item])
    setSentAt(Date.now())
    // GB-210: no timer. The bubble reads “Sending…” until the server's POST answer confirms it (markAccepted after the
    // await); a failed send drops it and puts the words back with the error.
    return item.id
  }

  function dropPending(pendingId?: string) {
    if (!pendingId) return
    clearAcceptTimer(pendingId)
    setItems((prev) => prev.filter((i) => i.id !== pendingId))
  }

  /** After a failed send: did the server get the message anyway? Counted against the copies already on screen. */
  async function recoverAfterSend(id: string, message: string): Promise<boolean> {
    try {
      const data = await api<{ items: Item[]; status: string; lastTs: string | null }>(
        `/api/agent-lab/conversations/${id}`,
      )
      const key = messageKey(message || FILES_ONLY_TEXT)
      const isIt = (i: Item) => i.type === 'message' && i.role === 'user' && messageKey(i.text) === key
      const onServer = data.items.filter(isIt).length
      const known = itemsRef.current.filter((i) => !i.pending && isIt(i)).length
      if (activeIdRef.current === id) {
        lastTs.current = data.lastTs
        setStatus(data.status)
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id))
          const fresh = data.items.filter((i) => !seen.has(i.id))
          return fresh.length ? withPendingLast([...prev, ...fresh]) : prev
        })
      }
      return onServer > known
    } catch {
      return false
    }
  }

  /** GB-199: the customer finished in the live browser. End the takeover (the agent keeps that signed-in browser), then
   *  tell the agent to carry on in the same session. */
  async function finishTakeover() {
    const token = takeoverToken
    if (!token) return
    try {
      const r = await fetch('/api/agent-lab/takeover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'done', token }) })
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; state?: string }
      if (!r.ok || !d.ok) throw new Error(d.error ?? d.state ?? `Request failed (${r.status})`)
      setShowTakeover(false)
      await takeover.reload()
      steer('I finished in the live browser (takeover done). Continue in that same signed-in browser session.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  /** Quick steering while the agent works: sent as a normal message, read before its next step. */
  function steer(text: string) {
    if (!activeId || sendBusy.current) return
    const id = activeId
    // BT-33: never post into a conversation that belongs to a different agent than the one selected.
    if (addressWaiting || (currentAgent && convMapLoaded && !conversationBelongsTo(id, currentAgent.id, ownerCtx))) {
      setError('This chat is not open under the right agent yet. Please try again in a moment.')
      return
    }
    sendBusy.current = true
    const pendingId = showPending(text)
    setError(null)
    queueMicrotask(() => { sendBusy.current = false })
    enqueueSend(async () => {
      try {
        const form = new FormData()
        form.append('message', text)
        form.append('timezone', browserTimeZone())
        await postForm(`/api/agent-lab/conversations/${id}/messages`, form)
        markAccepted(pendingId)
      } catch (e) {
        if (await recoverAfterSend(id, text)) {
          markAccepted(pendingId)
          setError(null)
        } else {
          dropPending(pendingId)
          setError(e instanceof Error ? e.message : String(e))
        }
      }
    })
  }

  function sendTranscriptToChat(text: string) {
    if (sendBusy.current || addressWaiting) throw new Error('Chat is not ready')
    send(text, { preserveDraft: true })
  }

  function send(spoken?: string, opts?: { replaceDraft?: boolean; preserveDraft?: boolean }) {
    if (sendBusy.current) return
    const message = spoken ? (opts?.replaceDraft || opts?.preserveDraft ? spoken.trim() : [draft.trim(), spoken.trim()].filter(Boolean).join('\n\n')) : draft.trim()
    if (!message && !attachments.length) return
    if (addressWaiting) {
      setError('Opening this agent. Please send your message again in a moment.')
      return
    }
    // BT-33: a conversation must belong to the selected agent. If the one on screen does not, start a new chat for this agent instead.
    const shownId = activeId ?? freshIdRef.current
    const foreign = Boolean(shownId && currentAgent && convMapLoaded && !conversationBelongsTo(shownId, currentAgent.id, ownerCtx))
    const id = foreign ? null : shownId
    if (foreign) {
      startNewConversation()
      freshChat.current = Boolean(currentAgent?.conversation_id)
    }
    const creating = id ? null : creatingRef.current // a new chat is already being created: this message goes to it, after it
    const holder: { id: string | null } | null = id || creating ? null : { id: null }
    const preserveDraft = Boolean(opts?.preserveDraft)
    const pendingFiles = preserveDraft ? [] : attachments
    const pendingId = showPending(message, pendingFiles.map((f) => f.name))
    if (!preserveDraft) {
      setDraft('')
      setAttachments([])
      if (fileInput.current) fileInput.current.value = ''
    }
    setError(null)
    if (holder) creatingRef.current = holder
    sendBusy.current = true
    queueMicrotask(() => { sendBusy.current = false })
    enqueueSend(async () => {
      // The chat this message goes to may have been in creation by the send ahead of it in the chain; the chain
      // runs in order, so that creation has finished by now — one way or the other.
      const target = id ?? creating?.id ?? null
      let myHolder = holder
      if (!target && !myHolder && creating && (!creatingRef.current || creatingRef.current === creating)) {
        // The creation this message waited on failed (its holder never got an id): start this message's own chat
        // instead of failing the message with "could not be started" (front-end test Dec 16 2026, F1).
        myHolder = { id: null }
        creatingRef.current = myHolder
      }
      try {
        const form = new FormData()
        form.append('message', message)
        form.append('timezone', browserTimeZone())
        for (const f of pendingFiles) form.append('files', f, f.name)
        if (myHolder) {
          keepPendingRef.current = true
          if (currentAgent) form.append('agentId', currentAgent.id)
          if (currentAgent && (freshChat.current || (currentAgent.conversation_id && currentAgent.conversation_id !== id))) form.append('agentMain', '0')
          const started = await postForm<{ id: string }>('/api/agent-lab/conversations', form)
          freshChat.current = false // only once the chat exists: a failed start keeps the screen on the fresh chat instead of falling back to the main one
          myHolder.id = started.id
          freshIdRef.current = started.id
          localOwners.current.set(started.id, currentAgent?.id ?? defaultAgentId) // BT-33: ours, before the server's map lists it
          setActiveId(started.id)
          markAccepted(pendingId)
          // One list reload right after the chat is created: the server lists a queued chat from its first second (conversations route, startingChats).
          void loadConversations({ fresh: true })
          void loadConvMap()
          teamChanged()
        } else if (target) {
          await postForm(`/api/agent-lab/conversations/${target}/messages`, form)
          markAccepted(pendingId)
          if (activeIdRef.current === target) setStatus('running')
        } else {
          throw new Error('The new chat could not be started. Please send your message again.')
        }
      } catch (e) {
        if (target && (await recoverAfterSend(target, message))) {
          markAccepted(pendingId)
          setError(null)
        } else {
          dropPending(pendingId)
          // Put the words and files back without overwriting what they have typed since — and never stack the
          // same words twice when two failed sends of one message both restore the draft.
          setDraft((d) => {
            const t = d.trim()
            if (!t) return message
            if (t === message || t.startsWith(`${message}\n`)) return d
            return `${message}\n${d}`
          })
          setAttachments((a) => [...pendingFiles, ...a].slice(0, 20))
          setError(e instanceof Error ? e.message : String(e))
        }
      } finally {
        if (myHolder && creatingRef.current === myHolder) creatingRef.current = null
      }
    })
  }

  /**
   * "Turn this into a reusable skill" under a finished turn: sends the taught phrase with that turn's own summary
   * prefilled, so the agent confirms the name and how it should run before saving anything. When the user already
   * has words in the composer, the phrase is appended there instead of sending over their draft.
   */
  function makeReusable(lines: string[]) {
    const phrase = [
      'Turn what you just did into a reusable skill.',
      '',
      'Here is what you just did:',
      ...lines.map((l) => `- ${l}`),
      '',
      'Confirm the name for it and how it should run with me before you save it.',
    ].join('\n')
    if (draft.trim()) setDraft((d) => `${d}\n\n${phrase}`)
    else send(phrase)
  }

  // A recording becomes text (Whisper on the agent server) and is then sent exactly like typed words, through send().
  const sendRef = useRef(send)
  sendRef.current = send
  const [transcribing, setTranscribing] = useState(false)
  const [recording, setRecording] = useState(false)
  const stopRecordingRef = useRef<(() => void) | null>(null)
  const voiceChatAtStartRef = useRef<string | null>(null)
  const voiceDraftBaseRef = useRef('')

  const handleLiveVoiceStart = useCallback(() => {
    voiceChatAtStartRef.current = activeIdRef.current
    voiceDraftBaseRef.current = draft
    setError(null)
  }, [draft])

  const handleLiveVoiceTranscript = useCallback((spokenSoFar: string) => {
    if (activeIdRef.current !== voiceChatAtStartRef.current) return
    const base = voiceDraftBaseRef.current.trim()
    setDraft(base ? `${base}\n\n${spokenSoFar}` : spokenSoFar)
  }, [])

  const handleLiveVoiceFinal = useCallback(({ text, error: errMsg }: { text: string; error: string | null }) => {
    const chatAtStart = voiceChatAtStartRef.current
    const base = voiceDraftBaseRef.current.trim()
    const words = text.trim()
    if (!words) {
      if (activeIdRef.current === chatAtStart) setDraft(voiceDraftBaseRef.current)
      if (errMsg) {
        setError(errMsg)
      } else if (base && activeIdRef.current === chatAtStart) {
        sendRef.current(base, { replaceDraft: true })
      } else {
        setError('No words were heard in that recording. Please try again or type your message.')
      }
      return
    }
    const combined = base ? `${base}\n\n${words}` : words
    console.info('[voice:live] send', { chars: combined.length, sameChat: activeIdRef.current === chatAtStart })
    // They moved to another chat while it was being transcribed: leave the words in the box instead of sending them there.
    if (activeIdRef.current !== chatAtStart) setDraft((d) => (d.trim() ? `${d}\n\n${words}` : words))
    else sendRef.current(combined, { replaceDraft: true })
  }, [])

  async function sendRecording(file: File) {
    const chatAtStart = activeIdRef.current
    console.info('[voice] upload start', { bytes: file.size, type: file.type })
    setTranscribing(true)
    setError(null)
    try {
      const res = await fetch('/api/agent-lab/voice/transcribe', { method: 'POST', headers: { 'Content-Type': file.type || 'audio/webm' }, body: file })
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
      console.info('[voice] transcription response', { status: res.status })
      if (!res.ok) throw new Error(data.error ?? `Could not turn the recording into text (${res.status})`)
      const words = String(data.text ?? '').trim()
      console.info('[voice] transcription result', { chars: words.length })
      if (!words) throw new Error('No words were heard in that recording. Please try again or type your message.')
      console.info('[voice] send', { chars: words.length, sameChat: activeIdRef.current === chatAtStart })
      // They moved to another chat while it was being transcribed: leave the words in the box instead of sending them there.
      if (activeIdRef.current !== chatAtStart) setDraft((d) => (d.trim() ? `${d}\n\n${words}` : words))
      else sendRef.current(words)
    } catch (e) {
      console.error('[voice] failed', e)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setTranscribing(false)
    }
  }

  const seenAt = currentAgent?.last_message?.at ?? 0
  useEffect(() => {
    if (!currentAgent || !seenAt) return
    if (phoneHome && !window.matchMedia('(min-width: 768px)').matches) return
    markAgentSeen(currentAgent.id, seenAt)
  }, [currentAgent?.id, seenAt, phoneHome]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeBgWorkers = useMemo(
    () => bgWorkers.filter((w) => w.status === 'running' || w.status === 'queued'),
    [bgWorkers],
  )
  const primaryBgWorker = activeBgWorkers[0] ?? null
  const workerStatus = useMemo(
    () => deriveWorkerStatusLine(turnStatus, primaryBgWorker),
    [turnStatus, primaryBgWorker],
  )
  const backgroundActive = jobsActiveCount > 0 || activeBgWorkers.length > 0 || workerStatus.active
  // For the needs-you card: what is still moving while the agent waits on the user, said in words. The agent itself is
  // blocked on the hand-off, so only background jobs count; with none, it is honestly paused.
  const meanwhileLine = useMemo(() => {
    const active = jobs.filter((j) => !/finished|done|completed|failed|error|cancelled|canceled|stopped/i.test(j.status))
    if (active.length) return active.map((j) => jobStripLine(j)).join(' · ')
    if (activeBgWorkers.length) return activeBgWorkers.map((w) => w.label || w.title || 'Working in background').join(' · ')
    return 'Paused — nothing else running'
  }, [jobs, activeBgWorkers])
  const agentName = currentAgent?.name ?? 'your agent'
  // Top header live state (John, Dec 18 2026): busy from the millisecond Send is pressed until the reply finishes.
  const headerBusy = running || backgroundActive || sending
  const headerLine = useMemo(() => {
    if (!headerBusy) return ''
    if (running || sending) return deriveProgress(items, true, { needsYou: handoffWaiting || !!takeoverToken }).line
    if (turnStatus?.summary_line && turnStatus.active_workers > 0) return turnStatus.summary_line
    if (primaryBgWorker) return primaryBgWorker.label || primaryBgWorker.title || 'Working in background'
    return deriveProgress(items, true, { needsYou: handoffWaiting || !!takeoverToken }).line
  }, [items, headerBusy, running, sending, turnStatus, primaryBgWorker, handoffWaiting, takeoverToken])
  const headerSubtitle = handoffWaiting || takeoverToken ? 'Needs you' : headerBusy ? shortWorkingSubtitle(headerLine) : null
  const isMainChat = Boolean(activeId && currentAgent?.conversation_id === activeId)
  const activeTitle = !activeId || isMainChat
    ? agentName
    : `${agentName} · ${displayName(conversations.find((c) => c.id === activeId)?.title) || 'Earlier chat'}`
  // Chats in the list: the ones that belong to the open agent (old chats belong to the main agent).
  // The sidebar loads itself on mount, so only later changes are announced.
  const announcedThreads = useRef<string | null>(null)
  useEffect(() => {
    const key = (agentId ?? '') + ':' + conversations.length
    const prev = announcedThreads.current
    announcedThreads.current = key
    if (prev === null || prev === key) return
    window.dispatchEvent(new CustomEvent(AGENT_THREADS_CHANGED_EVENT))
  }, [agentId, conversations.length])

  function switchToAgent(a: TeamAgent) {
    setActiveGroupId(null)
    setAgentId(a.id)
    setActiveId(a.conversation_id ?? null)
    setItems([])
    setStatus('idle')
    const url = new URL(window.location.href)
    url.searchParams.set('agent', a.id)
    url.searchParams.delete('c')
    url.searchParams.delete('new')
    // Leave appliedParams as it was: until useSearchParams catches up with the new address, the address effect sees
    // "unchanged" and keeps the agent just picked instead of re-opening the previous one.
    openedFor.current = `a:${a.id}`
    freshChat.current = false
    window.history.replaceState(null, '', url.toString())
    window.dispatchEvent(new CustomEvent(AGENT_THREADS_CHANGED_EVENT))
  }

  const agentConversations = conversations.filter((c) => (convMap[c.id] ?? defaultAgentId) === (currentAgent?.id ?? defaultAgentId))
  // A fresh thread has no conversation yet; its shell opens in this agent's existing workspace until the first message.
  const terminalChatId =
    [activeId, currentAgent?.conversation_id, ...agentConversations.map((c) => c.id), agents.find((a) => a.is_default)?.conversation_id]
      .find((id): id is string => Boolean(id && /^[0-9a-f-]{36}$/i.test(id))) ?? null

  const mainConversation = currentAgent?.conversation_id ? agentConversations.find((c) => c.id === currentAgent.conversation_id) : undefined
  const earlierConversations = agentConversations.filter((c) => c.id !== currentAgent?.conversation_id)

  function startNewConversation() {
    setActiveGroupId(null)
    setActiveId(null)
    setItems([])
    setStatus('idle')
    setJobs([])
    setJobsActiveCount(0)
    setMobileList(false)
  }

  /** A new thread with the open agent: an empty lane whose first message creates it (as a non-main chat when the
   * agent already has a main conversation — see the agentMain logic in send()). The agent's memory is shared. */
  function startNewThread() {
    freshChat.current = Boolean(currentAgent?.conversation_id)
    setFreshThread(true)
    startNewConversation()
    // A fresh thread has no conversation: remove the previous one from the address so a reload stays fresh.
    const url = new URL(window.location.href)
    if (agentId) {
      url.searchParams.delete('c')
      url.searchParams.delete('new')
      url.searchParams.set('agent', agentId)
      openedFor.current = 'a:' + agentId
      appliedParams.current = agentId + '|'
      window.history.replaceState(null, '', url.toString())
    }
  }

  /** New chat picker: start a fresh thread with the picked agent (switching agents first when it is not the open one). */
  function pickAgent(a: TeamAgent) {
    setActiveGroupId(null)
    setPickerOpen(false)
    if (a.id === agentId) {
      startNewThread()
      return
    }
    pendingFresh.current = a.id
    const url = new URL(window.location.href)
    url.searchParams.set('agent', a.id)
    url.searchParams.delete('c')
    window.history.replaceState(null, '', url.toString())
  }

  function openMainChat() {
    setActiveGroupId(null)
    freshChat.current = false
    setActiveId(currentAgent?.conversation_id ?? null)
    if (!currentAgent?.conversation_id) startNewConversation()
    setMobileList(false)
  }

  // Threads (Dec 6 2026, reversing GB-18's one-conversation rule on Deuce's call): the drawer is the open agent's
  // thread list — visually separate from the agents list (the left column). The main conversation stays pinned and
  // primary; threads are separate lanes for topics, all sharing the agent's memory and business knowledge.
  // Wire "Search chats…" to GET /api/agent-lab/conversations?q=… so chats beyond the loaded page can be found.
  useEffect(() => {
    const q = threadSearch.trim()
    const timer = window.setTimeout(() => setDebouncedSearch(q), 250)
    return () => window.clearTimeout(timer)
  }, [threadSearch])

  useEffect(() => {
    searchQueryRef.current = debouncedSearch
    if (!debouncedSearch) {
      setSearchResults([])
      setSearchHasMore(false)
      setSearchLoading(false)
      searchNextOffsetRef.current = 0
      return
    }
    const ac = new AbortController()
    setSearchLoading(true)
    void fetchAgentLabConversations<Conversation>(conversationsListUrl({ q: debouncedSearch }), { signal: ac.signal })
      .then((data) => {
        if (ac.signal.aborted || searchQueryRef.current !== debouncedSearch) return
        const cleaned = (data.conversations ?? []).map((c) => ({ ...c, title: cleanThreadTitle(c.title) }))
        searchNextOffsetRef.current = typeof data.nextOffset === 'number' ? data.nextOffset : cleaned.length
        setSearchHasMore(Boolean(data.hasMore))
        setSearchResults(cleaned)
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return
        setSearchResults([])
        setSearchHasMore(false)
      })
      .finally(() => {
        if (!ac.signal.aborted) setSearchLoading(false)
      })
    return () => ac.abort()
  }, [debouncedSearch])

  const normalizedSearch = threadSearch.trim().toLowerCase()
  const searchActive = Boolean(threadSearch.trim() && debouncedSearch)
  const searchPool = searchActive
    ? searchResults.filter((c) => (convMap[c.id] ?? defaultAgentId) === (currentAgent?.id ?? defaultAgentId) && c.id !== currentAgent?.conversation_id)
    : earlierConversations
  const filteredThreads = searchPool.filter((c) => {
    if (!normalizedSearch || searchActive) return true
    const label = (displayName(c.title) || c.title || '').toLowerCase()
    return label.includes(normalizedSearch)
  })
  const pinnedThreads = filteredThreads.filter((c) => pinnedThreadIds.includes(c.id))
  const unpinnedThreads = filteredThreads.filter((c) => !pinnedThreadIds.includes(c.id))
  const filteredGroups = groupRooms.filter((g) =>
    !normalizedSearch || g.name.toLowerCase().includes(normalizedSearch) || g.agentNames.some((n) => n.toLowerCase().includes(normalizedSearch)),
  )

  const dockActivityEntries: ActivityEntry[] = useMemo(() => {
    const out: ActivityEntry[] = []
    for (let i = items.length - 1; i >= 0 && out.length < 25; i--) {
      const it = items[i] as any
      const kind = it.type || it.kind
      if (kind === 'step' || kind === 'tool' || kind === 'status' || kind === 'files') {
        out.push({
          id: it.id || `act-${i}`,
          title: String(it.text || (kind === 'files' ? 'Delivered workspace files' : 'Agent step')).slice(0, 90),
          detail: typeof it.detail === 'string' ? it.detail.slice(0, 160) : undefined,
          status: running && out.length === 0 ? 'running' : 'done',
          at: it.ts ? formatActivityTime(it.ts) || undefined : undefined,
        })
      } else if (kind === 'message' && it.role === 'agent' && typeof it.text === 'string' && it.text.trim()) {
        out.push({
          id: it.id || `msg-${i}`,
          title: `${agentName} replied`,
          detail: it.text.trim().slice(0, 140),
          status: 'done',
          at: it.ts ? formatActivityTime(it.ts) || undefined : undefined,
        })
      }
    }
    return out
  }, [items, running, agentName])

  const latestGoalText = useMemo(() => {
    if (task?.goal) return task.goal
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i] as any
      if (it.type === 'message' && it.role === 'user' && typeof it.text === 'string' && it.text.trim()) {
        return stripInternalUserText(it.text).slice(0, 160)
      }
    }
    return null
  }, [items, task?.goal])

  const chatFiles = useMemo(() => ({ conversation: activeId, files }), [activeId, files])

  const isCodingNow = useMemo(() => {
    if (preview && isCodeFile(preview.name)) return true
    return files.some((f) => isCodeFile(f.name))
  }, [preview, files])

  const recentVoiceContext = useMemo(() => {
    return items
      .filter((it: any) => it.type === 'message' && typeof it.text === 'string' && it.text.trim())
      .slice(-8)
      .map((it: any) => ({ role: it.role === 'user' ? 'user' : 'agent', text: stripInternalUserText(it.text) }))
  }, [items])

  const latestAgentReplyText = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i] as any
      if (it.type === 'message' && it.role === 'agent' && typeof it.text === 'string' && it.text.trim()) {
        return it.text.trim()
      }
    }
    return null
  }, [items])

  const dockTasks: WorkspaceTaskItem[] = [
    ...jobs.map((j, idx) => ({
      id: (j as any).id || 'job-' + idx,
      title: (j as any).title || j.name || 'Background task',
      status: (['done', 'completed'].includes(j.status) ? 'done' : j.status === 'queued' ? 'queued' : 'running') as WorkspaceTaskItem['status'],
      meta: j.status,
    })),
    ...(task?.milestones ?? []).map((m, idx) => ({
      id: m.id || 'chk-' + idx,
      title: m.text || 'Checklist step',
      status: (['done', 'completed', 'PASS'].includes(m.status) ? 'done' : m.status === 'running' || m.status === 'in_progress' ? 'running' : 'queued') as WorkspaceTaskItem['status'],
    })),
  ]

  const threadsBody = (
    <>
      {task ? (
        <details className="mx-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 dark:border-border dark:bg-muted/40">
          <summary className="cursor-pointer text-xs font-medium text-slate-600 dark:text-muted-foreground">Checklist{task.phase ? ` · ${task.phase}` : ''}</summary>
          <div className="mt-1 max-h-48 overflow-y-auto">
            <TaskChecklist task={task} />
          </div>
        </details>
      ) : null}

      {/* Search + New thread + Group chat row */}
      <div className="flex items-center gap-1.5 px-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search chats…"
            aria-label="Search past chats"
            data-testid="agent-thread-search"
            className="h-8 bg-slate-50/80 pl-8 pr-9 text-xs max-md:h-11 max-md:pr-12 dark:bg-muted/40"
          />
          {threadSearch ? (
            // The wrapper centers the button. The Button's pressed style changes its own translate, which used to move
            // the X out from under the pointer between pointerdown and pointerup.
            <span className="pointer-events-auto absolute inset-y-0 right-0 z-10 flex items-center pr-1 max-md:pr-0">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Clear search"
                title="Clear search"
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setThreadSearch('')
                  setDebouncedSearch('')
                  searchQueryRef.current = ''
                  setSearchResults([])
                  setSearchHasMore(false)
                  setSearchLoading(false)
                  searchNextOffsetRef.current = 0
                }}
                className="relative size-7 shrink-0 translate-none active:translate-none max-md:size-11"
              >
                <X className="pointer-events-none size-3.5" />
              </Button>
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          className="size-8 shrink-0 rounded-lg"
          onClick={() => {
            setActiveGroupId(null)
            startNewThread()
          }}
          aria-label="New thread"
          title="New thread"
          data-testid="new-thread-btn"
        >
          <Plus className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          className="size-8 shrink-0 rounded-lg"
          onClick={() => setGroupDialogOpen(true)}
          aria-label="New group chat"
          title="New group chat with several bots"
          data-testid="new-group-chat-btn"
        >
          <Users className="size-3.5 text-blue-600" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1">
        <div className="px-2 pt-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Main</div>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setActiveGroupId(null)
            openMainChat()
          }}
          className={cn(
            'h-auto w-full justify-start gap-2.5 rounded-xl border px-2.5 py-2 text-left',
            !activeGroupId && (isMainChat || (!activeId && !freshThread && !freshChat.current))
              ? 'border-blue-200/90 bg-blue-50/70 font-medium text-foreground hover:bg-blue-50/90 dark:border-blue-500/40 dark:bg-blue-500/10'
              : 'border-transparent hover:bg-muted/70',
          )}
        >
          <MessageSquare className="size-4 shrink-0 text-blue-600" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <span className="truncate">Main conversation</span>
              <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[9.5px]">Primary</Badge>
            </span>
            <span className="block truncate text-[11px] font-normal text-muted-foreground">
              {mainConversation ? formatWhen(mainConversation.updatedAt ?? mainConversation.createdAt) : `Direct chat with ${agentName}`}
            </span>
          </span>
        </Button>

        {filteredGroups.length > 0 ? (
          <>
            <div className="flex items-center justify-between px-2 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span>Group chats</span>
              <Badge variant="secondary" className="h-4 px-1 text-[9.5px]">{filteredGroups.length}</Badge>
            </div>
            {filteredGroups.map((g) => (
              <Button
                key={g.id}
                type="button"
                variant="ghost"
                onClick={() => {
                  setActiveGroupId(g.id)
                  setMobileList(false)
                }}
                data-testid={`group-room-${g.id}`}
                className={cn(
                  'h-auto w-full justify-start gap-2 rounded-xl px-2.5 py-2 text-left',
                  activeGroupId === g.id ? 'bg-blue-50/80 font-medium ring-1 ring-blue-200/80 dark:bg-muted' : 'hover:bg-muted/70',
                )}
              >
                <Users className="size-3.5 shrink-0 text-blue-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-foreground">{g.name}</span>
                  <span className="block truncate text-[10.5px] font-normal text-muted-foreground">
                    {g.agentNames.join(', ')}
                  </span>
                </span>
              </Button>
            ))}
          </>
        ) : null}

        {pinnedThreads.length > 0 ? (
          <>
            <div className="px-2 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Pinned</div>
            {pinnedThreads.map((c) => {
              const working = RUNNING.has(c.status) || c.status === 'working'
              return (
                <div
                  key={c.id}
                  className={cn(
                    'harbor-thread-row group flex items-center gap-1 rounded-xl px-2 py-1.5 transition hover:bg-muted/70',
                    !activeGroupId && c.id === activeId && 'harbor-thread-active bg-muted font-medium',
                  )}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setActiveGroupId(null)
                      setActiveId(c.id)
                      setMobileList(false)
                    }}
                    className="h-auto min-w-0 flex-1 flex-col items-stretch gap-0 rounded-lg px-1 py-0.5 text-left font-normal hover:bg-transparent"
                  >
                    <div className="flex items-center gap-1.5 text-xs">
                      <Pin className="size-3 shrink-0 text-blue-600" />
                      <span className="min-w-0 flex-1 truncate">{displayName(c.title) || c.title}</span>
                    </div>
                    <div className="pl-4.5 text-[10.5px] text-muted-foreground">
                      {working ? 'Working · ' : ''}
                      {formatWhen(c.updatedAt ?? c.createdAt)}
                    </div>
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label="Unpin chat"
                    onClick={() => togglePinThread(c.id)}
                    className="size-6 shrink-0 opacity-70 hover:opacity-100"
                  >
                    <PinOff className="size-3" />
                  </Button>
                </div>
              )
            })}
          </>
        ) : null}

        <div className="flex items-center justify-between px-2 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Threads</span>
          {unpinnedThreads.length > 0 ? <span className="text-[10px] font-normal">{unpinnedThreads.length}</span> : null}
        </div>
        {unpinnedThreads.map((c) => {
          const working = RUNNING.has(c.status) || c.status === 'working'
          return (
            <div
              key={c.id}
              className={cn(
                'harbor-thread-row group flex items-center gap-1 rounded-xl px-2 py-1.5 transition hover:bg-muted/70',
                !activeGroupId && c.id === activeId && 'harbor-thread-active bg-muted font-medium',
              )}
            >
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setActiveGroupId(null)
                  setActiveId(c.id)
                  setMobileList(false)
                }}
                className="h-auto min-w-0 flex-1 flex-col items-stretch gap-0 rounded-lg px-1 py-0.5 text-left font-normal hover:bg-transparent"
              >
                <div className="flex items-center gap-2 text-xs">
                  <span className={cn('size-1.5 shrink-0 rounded-full', working ? 'animate-pulse bg-emerald-500' : 'bg-muted-foreground/40')} />
                  <span className="min-w-0 flex-1 truncate">{displayName(c.title) || c.title}</span>
                </div>
                <div className="pl-3.5 text-[10.5px] text-muted-foreground">
                  {working ? 'Working · ' : ''}
                  {formatWhen(c.updatedAt ?? c.createdAt)}
                </div>
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Pin chat"
                title="Pin chat"
                onClick={() => togglePinThread(c.id)}
                className="size-6 shrink-0 opacity-0 transition group-hover:opacity-100 focus:opacity-100"
              >
                <Pin className="size-3" />
              </Button>
            </div>
          )
        })}
        {(searchActive ? searchHasMore : conversationsHasMore) ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={loadingMoreConvs}
            onClick={() => void loadMoreConversations()}
            className="mt-1 h-7 w-full justify-center rounded-lg text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
          >
            {loadingMoreConvs ? 'Loading…' : 'Load more chats'}
          </Button>
        ) : null}
        {!filteredThreads.length ? (
          <p className="px-2.5 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
            {normalizedSearch ? 'No matching chats.' : 'No threads yet. Click + to start a focused topic lane.'}
          </p>
        ) : null}
      </div>

      {/* Often-used workspace links */}
      <div data-harbor="thread-links" className="grid grid-cols-2 gap-1 border-t border-border/80 px-1.5 pt-2">
        <Button
          size="xs"
          variant="ghost"
          className="h-7 justify-start gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-foreground dark:text-muted-foreground"
          onClick={() => openDockTab('activity')}
        >
          <Activity className="size-3.5 text-blue-600" /> Activity
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="h-7 justify-start gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-foreground dark:text-muted-foreground"
          render={<Link href="/app/agent-lab/needs-you" />}
        >
          <Flag className="size-3.5 text-amber-600" /> Needs you
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="h-7 justify-start gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-foreground dark:text-muted-foreground"
          onClick={() => openDockTab('files')}
        >
          <Folder className="size-3.5 text-blue-600" /> Files
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="h-7 justify-start gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-foreground dark:text-muted-foreground"
          onClick={() => openDockTab('screen')}
        >
          <Monitor className="size-3.5 text-blue-600" /> Live screen
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="col-span-2 h-7 justify-start gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-foreground dark:text-muted-foreground"
          onClick={() => {
            setSettingsTab('schedule')
            setSettingsOpen(true)
          }}
        >
          <CalendarClock className="size-3.5 text-blue-600" /> Scheduled work &amp; calendar
        </Button>
      </div>
    </>
  )

  const stopRun = useCallback(async () => {
    if (!activeId || stoppingRun) return
    setStoppingRun(true)
    const id = encodeURIComponent(activeId)
    try {
      // Cascade stop: the front-desk turn, every background worker, and every background job for this chat.
      await Promise.allSettled([
        fetch(`/api/agent-lab/conversations/${id}/stop`, { method: 'POST' }),
        fetch(`/api/agent-lab/conversations/${id}/workers/abort`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }),
        fetch(`/api/agent-lab/conversations/${id}/jobs/cancel`, { method: 'POST' }),
      ])
      setTurnStatus(null)
      setBgWorkers((prev) =>
        prev.map((w) => (w.status === 'running' || w.status === 'queued' ? { ...w, status: 'aborted' } : w)),
      )
      setJobsActiveCount(0)
      } catch {
      /* best effort */
    } finally {
      setStoppingRun(false)
    }
  }, [activeId, stoppingRun])

  const handleSelectProject = useCallback(
    (project: AgentLabProjectItem | null) => {
      setActiveGroupId(null)
      setActiveProjectSlug(project?.slug ?? null)
      if (project?.chat_id && project.chat_id !== activeId) {
        freshChat.current = false
        setFreshThread(false)
        setActiveId(project.chat_id)
      }
    },
    [activeId],
  )

  const filesBody = (
    <>
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="text-sm font-medium">Files</span>
        <div className="flex items-center">
          <Button size="icon-sm" variant="ghost" onClick={() => void loadFiles()} aria-label="Refresh files">
            <RefreshCw />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Close files"
            onClick={() => {
              filesUserClosed.current = true
              setFilesOpen(false)
              setMobileFiles(false)
            }}
          >
            <X />
          </Button>
        </div>
      </div>
      {preview ? (
        <div className="px-3 pb-2">
          <div className="rounded-lg border border-border p-2">
            {VIDEO.test(preview.name) ? (
              <VideoPlayer key={preview.path} url={fileUrl(preview.path)} downloadUrl={fileUrl(preview.path, true)} title={preview.name} className="max-h-64 w-full rounded bg-black" inline />
            ) : IMAGE.test(preview.name) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={fileUrl(preview.path)} alt={preview.name} className="w-full rounded" />
            ) : AUDIO.test(preview.name) ? (
              <audio key={preview.path} src={fileUrl(preview.path)} controls className="w-full" />
            ) : docPreviewKind(preview.name) ? (
              <DocPreview url={fileUrl(preview.path)} name={preview.name} size="panel" />
            ) : (
              <p className="rounded bg-muted px-2 py-6 text-center text-xs text-muted-foreground">No preview for this file type. Use Download to open it.</p>
            )}
            <div className="mt-1 flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{displayName(preview.name) || preview.name}</span>
              <a className="underline" href={fileUrl(preview.path, true)}>
                Download
              </a>
            </div>
          </div>
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3">
        {files.length === 0 ? <p className="px-1 text-xs text-muted-foreground">No files yet.</p> : null}
        {files.map((f) => (
          <Button variant="ghost"
            key={f.path}
            type="button"
            onClick={() => setPreview(f)}
            title={f.name}
            className={cn('flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted', preview?.path === f.path && 'bg-muted')}
          >
            <FileText className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className="shrink-0 text-muted-foreground">{fmtSize(f.size)}</span>
          </Button>
        ))}
      </div>
    </>
  )

  return (
    <div data-agent-lab-page className="relative flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#eef4ff_0%,#f5f8ff_36%,#f8fafc_100%)] dark:bg-none dark:bg-background dark:text-foreground">
      <AgentAppearance />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_75%_55%_at_50%_0%,rgba(37,99,235,0.14),rgba(59,130,246,0.05)_50%,transparent_78%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(59,130,246,0.14),transparent_70%)]"
      />
      {error ? (
        <div className="shrink-0 px-3 pt-2">
          <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}{' '}
            {activeId && (error === THREAD_UNAVAILABLE || error === 'Could not load this chat. Please try again.') ? (
              <Button variant="ghost" size="sm" className="underline max-md:h-11" onClick={() => { setError(null); setLiveRetry((n) => n + 1) }}>
                Try again
              </Button>
            ) : null}
            <Button variant="ghost" className="underline" onClick={() => setError(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}
      {/* The sign-in hand-off no longer lives up here as a banner: it is the needs-you card in the thread below. */}
      {showVault && !isMobile ? (
        <div className="shrink-0 overflow-y-auto border-b border-border">
          <VaultPanel onClose={() => setShowVault(false)} />
        </div>
      ) : null}

      <BottomSheet open={showVault && isMobile} onClose={() => setShowVault(false)} hideHeader maxHeight="88dvh" testId="vault">
        <VaultPanel onClose={() => setShowVault(false)} />
      </BottomSheet>
      <BottomSheet open={Boolean(mobilePlan) && isMobile} onClose={() => setMobilePlan(null)} title="Tasks & Plan" testId="mobile-plan">
        <div className="flex h-[70dvh] min-h-0 flex-col">
          <Tabs value={mobilePlan ?? 'tasks'} onValueChange={(v) => setMobilePlan(v as 'tasks' | 'schedule')} className="shrink-0 px-3 pb-2">
            <TabsList className="grid h-11 w-full grid-cols-2">
              <TabsTrigger value="tasks" className="h-10">All tasks</TabsTrigger>
              <TabsTrigger value="schedule" className="h-10">Schedule</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="min-h-0 flex-1">
            {mobilePlan === 'schedule' ? (
              <ScheduleView agentId={currentAgent?.id} agentName={agentName} onManage={() => { setMobilePlan(null); setSettingsTab('schedule'); setSettingsOpen(true) }} />
            ) : mobilePlan === 'tasks' ? <AllTasksView tasks={dockTasks} agentName={agentName} /> : null}
          </div>
        </div>
      </BottomSheet>
      <BottomSheet open={showScreen && isMobile} onClose={() => setShowScreen(false)} hideHeader maxHeight="88dvh" testId="live-screen">
        <LiveScreen running={running} onClose={() => setShowScreen(false)} />
      </BottomSheet>
      <BottomSheet open={moreOpen && isMobile} onClose={() => setMoreOpen(false)} title={agentName} subtitle={activeTitle} testId="more">
        <div className="flex flex-col px-2 pb-3">
          {activeId && !isMainChat && currentAgent?.conversation_id ? (
            <SheetRow icon={MessageSquare} label={`Back to main chat with ${agentName}`} onClick={() => { setMoreOpen(false); openMainChat() }} />
          ) : null}
          <SheetRow icon={MessagesSquare} label="Threads" detail={earlierConversations.length ? String(earlierConversations.length) : undefined} onClick={() => { setMoreOpen(false); setMobileList(true) }} />
          <SheetRow icon={Folder} label="Files in this chat" detail={files.length ? String(files.length) : undefined} onClick={() => { setMoreOpen(false); setMobileFiles(true) }} />
          <SheetRow icon={Monitor} label="Live screen" detail={showScreen ? 'Open' : undefined} onClick={() => { setMoreOpen(false); setShowScreen(true) }} />
          <SheetRow icon={Phone} label="Voice call" onClick={() => { setMoreOpen(false); setVoiceCallOpen(true) }} />
          <SheetRow icon={Video} label="Meetings & notes" onClick={() => { setMoreOpen(false); setMeetingsOpen(true) }} />
          <SheetRow icon={Users} label="Group chat" onClick={() => { setMoreOpen(false); setGroupDialogOpen(true) }} />
          <SheetRow icon={ListTodo} label="All tasks" detail={dockTasks.length ? String(dockTasks.length) : undefined} onClick={() => { setMoreOpen(false); setMobilePlan('tasks') }} />
          <SheetRow icon={CalendarClock} label="Schedule" onClick={() => { setMoreOpen(false); setMobilePlan('schedule') }} />
          <SheetRow icon={Terminal} label="Terminal" detail={terminalOpen ? 'Open' : undefined} onClick={() => { setMoreOpen(false); setTerminalOpen((v) => !v) }} />
          <SheetRow icon={Activity} label="Activity" href={`/app/agent-lab/activity${currentAgent ? `?agent=${encodeURIComponent(currentAgent.id)}` : ''}`} onClick={() => setMoreOpen(false)} />
          <SheetRow icon={Flag} label="Needs you" href="/app/agent-lab/needs-you" onClick={() => setMoreOpen(false)} />
          <SheetRow icon={KeyRound} label="Vault" onClick={() => { setMoreOpen(false); setShowVault(true) }} />
          <SheetRow icon={Settings2} label="Agent settings" onClick={() => { setMoreOpen(false); setSettingsTab('soul'); setSettingsOpen(true) }} />
          {running ? (
            <>
              <SheetRow icon={Flag} label="Wrap up now" detail="Best result so far" disabled={sending} onClick={() => { setMoreOpen(false); steer(WRAP_UP) }} />
              <SheetRow icon={SkipForward} label="Skip this part" detail="Continue with the rest" disabled={sending} onClick={() => { setMoreOpen(false); steer(SKIP) }} />
            </>
          ) : null}
          {adminView.isAdmin ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-sm text-muted-foreground">Detail view</span>
              <DetailToggle detail={adminView.detail} onChange={adminView.setDetail} />
            </div>
          ) : null}
        </div>
      </BottomSheet>

      <BottomSheet open={mobileAgents && isMobile} onClose={() => setMobileAgents(false)} title="Switch agent" subtitle="Each agent keeps a main chat plus threads for topics" testId="agents">
        <div className="flex min-h-[40dvh] flex-col">
          <div className="min-h-0 flex-1" onClick={(e) => { if ((e.target as HTMLElement).closest('a[data-agent-row]')) { setActiveGroupId(null); setMobileAgents(false) } }}>
            <AgentList currentId={currentAgent?.id} className="w-full" />
          </div>
          <div className="sticky bottom-0 border-t border-border/70 bg-background px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button variant="ghost"
              type="button"
              data-testid="mobile-new-agent-button"
              onClick={() => {
                setMobileAgents(false)
                window.dispatchEvent(new CustomEvent(NEW_AGENT_OPEN_EVENT))
              }}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm transition active:bg-primary/90"
            >
              <Plus className="size-4" />
              <span>New Agent</span>
            </Button>
          </div>
        </div>
      </BottomSheet>
      <BottomSheet open={mobileList && isMobile} onClose={() => setMobileList(false)} title={`${agentName} · Threads`} testId="threads">
        <div className="flex flex-col gap-2 px-3 pb-3">{threadsBody}</div>
      </BottomSheet>
      {mobileList && !isMobile ? (
        <div className="absolute inset-0 z-20">
          <Button variant="custom" type="button" className="absolute inset-0 bg-black/40" aria-label="Close threads" onClick={() => setMobileList(false)} />
          <aside className="absolute inset-y-0 right-0 flex w-[min(22rem,90vw)] flex-col gap-2 bg-card p-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{agentName} · Threads</span>
              <Button size="icon-sm" variant="ghost" aria-label="Close threads" onClick={() => setMobileList(false)}>
                <X />
              </Button>
            </div>
            {threadsBody}
          </aside>
        </div>
      ) : null}
      <BottomSheet open={pickerOpen && isMobile} onClose={() => setPickerOpen(false)} title="Start a new chat" subtitle="A fresh thread — the agent keeps everything it knows" testId="new-chat">
        <div className="flex flex-col gap-1 px-2 pb-3">
          {agents.map((a) => (
            <Button variant="ghost" key={a.id} type="button" onClick={() => pickAgent(a)} className="flex min-h-14 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition active:bg-muted">
              <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} agentId={a.id} isDefault={a.is_default} running={a.running} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[15px] font-medium">
                  <span className="truncate">{a.name}</span>
                  {a.id === currentAgent?.id ? <Badge variant="outline" className="shrink-0">Open now</Badge> : null}
                </span>
                {a.role ? <span className="block truncate text-xs text-muted-foreground">{a.role}</span> : null}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Button>
          ))}
        </div>
      </BottomSheet>
      {pickerOpen && !isMobile ? (
        <div className="absolute inset-0 z-30">
          <Button variant="custom" type="button" className="absolute inset-0 bg-black/40" aria-label="Close agent picker" onClick={() => setPickerOpen(false)} />
          <div className="absolute top-1/2 left-1/2 w-[min(26rem,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-semibold">Start a new chat</p>
                <p className="pt-1 text-sm text-muted-foreground">Pick who joins it. You get a fresh thread with that agent — they keep everything they know about your business.</p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label="Close agent picker" onClick={() => setPickerOpen(false)}>
                <X />
              </Button>
            </div>
            <div className="mt-3 flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
              {agents.map((a) => (
                <Button
                  key={a.id}
                  type="button"
                  variant="ghost"
                  onClick={() => pickAgent(a)}
                  className="flex h-auto w-full items-center justify-start gap-3 rounded-xl px-3 py-2.5 text-left font-normal transition hover:bg-muted"
                >
                  <AgentAvatar avatar={a.avatar} name={a.name} color={a.color} agentId={a.id} isDefault={a.is_default} running={a.running} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{a.name}</span>
                      {a.is_default ? <Badge variant="secondary" className="shrink-0">Main agent</Badge> : null}
                      {a.id === currentAgent?.id ? <Badge variant="outline" className="shrink-0">Open now</Badge> : null}
                    </span>
                    {a.role ? <span className="block truncate text-xs text-muted-foreground">{a.role}</span> : null}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Button>
              ))}
              {!agents.length ? <p className="px-1 py-2 text-sm text-muted-foreground">No agents yet.</p> : null}
            </div>
          </div>
        </div>
      ) : null}
      <BottomSheet open={mobileFiles && isMobile} onClose={() => setMobileFiles(false)} hideHeader height="80dvh" bodyClassName="flex flex-col" testId="files">
        <AgentFileCodeViewer
          files={files}
          agentId={currentAgent?.id}
          selectedFile={preview}
          onSelectFile={setPreview}
          onRefresh={() => void loadFiles()}
          onClose={() => setMobileFiles(false)}
          fileUrl={fileUrl}
          renderNonCodePreview={(file) => (
            <div className="rounded-lg border border-border bg-white p-2 dark:bg-background">
              {VIDEO.test(file.name) ? (
                <VideoPlayer key={file.path} url={fileUrl(file.path)} downloadUrl={fileUrl(file.path, true)} title={file.name} className="max-h-56 w-full rounded bg-black" inline />
              ) : IMAGE.test(file.name) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(file.path)} alt={file.name} className="w-full rounded" />
              ) : AUDIO.test(file.name) ? (
                <audio key={file.path} src={fileUrl(file.path)} controls className="w-full" />
              ) : docPreviewKind(file.name) ? (
                <DocPreview url={fileUrl(file.path)} name={file.name} size="panel" />
              ) : (
                <p className="rounded bg-muted px-2 py-5 text-center text-xs text-muted-foreground">No preview for this file type. Use Download to open it.</p>
              )}
            </div>
          )}
        />
      </BottomSheet>

      {voiceCallOpen ? (
        <AgentVoiceCallDialog
          open={voiceCallOpen}
          onOpenChange={setVoiceCallOpen}
          agentName={agentName}
          conversationId={activeId}
          recentContext={recentVoiceContext}
          latestAgentReply={latestAgentReplyText}
          onSendToChat={async (spoken) => {
            if (!spoken.trim()) return
            sendTranscriptToChat(spoken.trim())
          }}
        />
      ) : null}
      {meetingsOpen ? (
        <AgentMeetingsSheet
          open={meetingsOpen}
          onOpenChange={setMeetingsOpen}
          agentName={agentName}
          onAskAgentInChat={(text) => {
            setDraft((d) => (d.trim() ? d.trim() + String.fromCharCode(10, 10) + text : text))
            window.setTimeout(() => composerRef.current?.focus(), 50)
          }}
          onSendToChat={(text) => sendTranscriptToChat(text)}
        />
      ) : null}
      {groupDialogOpen ? (
        <AgentGroupChatDialog
          open={groupDialogOpen}
          onOpenChange={setGroupDialogOpen}
          agents={agents}
          onCreateGroup={handleCreateGroupRoom}
        />
      ) : null}
      {settingsOpen ? (
        <AgentSettingsDrawer
          open={settingsOpen}
          initialTab={settingsTab}
          agent={currentAgent}
          agents={agents}
          onClose={() => setSettingsOpen(false)}
          onToggleLiveScreen={() => {
            const viewing = isMobile ? showScreen : showScreen && (dockOpen ? dockTab === 'screen' : true)
            setSettingsOpen(false)
            if (viewing) {
              setShowScreen(false)
              setDockTab('work')
              return
            }
            setShowScreen(true)
            setDockTab('screen')
            setFilesOpen(false)
            if (!isMobile) setDockOpen(true)
          }}
          onAgentDeleted={(deletedId) => {
            agentsQ.reload()
            const fallback = agents.find((a) => a.id !== deletedId && a.is_default) ?? agents.find((a) => a.id !== deletedId)
            if (fallback) switchToAgent(fallback)
          }}
        />
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside
          data-testid="agent-threads-pane"
          className="hidden w-72 shrink-0 flex-col gap-2 overflow-hidden border-r border-slate-200/85 bg-white/95 px-2.5 py-3 shadow-[2px_0_20px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md md:flex dark:border-border dark:bg-card/85 [&_.agent-thread-help]:hidden"
        >
          <div className="flex items-center justify-between px-2">
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-muted-foreground">Threads</span>
          </div>
          {threadsBody}
        </aside>
        <section className="@container/agentchat relative flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Phone: stable top bar with proper safe-area padding; never slides away or covers buttons */}
          <div className="shrink-0 border-b border-border bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden" data-testid="agent-mobile-bar">
            <div className="flex min-h-14 items-center justify-between gap-1 px-2 py-1.5">
              <Button size="icon" variant="ghost" className="size-10 shrink-0" aria-label="Open menu" onClick={() => sidebar.setOpenMobile(true)}>
                <Menu className="size-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="flex h-auto min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 py-1 hover:bg-muted/60"
                aria-label={`Switch agent (currently ${agentName})`}
                aria-haspopup="dialog"
                data-testid="mobile-agent-header"
                onClick={() => setMobileAgents(true)}
              >
                <AgentAvatar avatar={currentAgent?.avatar} name={agentName} color={currentAgent?.color} agentId={currentAgent?.id} isDefault={currentAgent?.is_default ?? true} size="sm" working={headerBusy} running={currentAgent?.running} className="size-8 shrink-0" />
                <span className="flex min-w-0 flex-col items-start">
                  <span className="flex max-w-full items-center gap-0.5 text-[13px] leading-tight font-semibold text-foreground">
                    <span className="truncate">{activeGroupRoom?.name ?? agentName}</span>
                    <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                  </span>
                  <span
                    className={cn('flex max-w-full items-center gap-1 text-[10.5px] leading-tight font-medium', headerSubtitle ? (headerSubtitle === 'Needs you' ? 'text-amber-600' : 'live-status-shimmer') : 'text-emerald-600')}
                    data-testid="mobile-agent-header-status"
                    aria-live="polite"
                  >
                    {headerSubtitle ? null : <span className="inline-block size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />}
                    <span className="truncate">{activeGroupRoom ? 'Group chat' : headerSubtitle ?? 'Ready'}</span>
                  </span>
                </span>
              </Button>
              <div className="flex shrink-0 items-center gap-0.5">
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10 shrink-0"
                  aria-label="Agent settings"
                  data-testid="mobile-agent-settings-btn"
                  onClick={() => {
                    setSettingsTab('soul')
                    setSettingsOpen(true)
                  }}
                >
                  <Settings2 className="size-5" />
                </Button>
                <Button size="icon" variant="ghost" className="size-10 shrink-0" aria-label="Start a new chat" onClick={() => setPickerOpen(true)}>
                  <SquarePen className="size-5" />
                </Button>
                <Button size="icon" variant="ghost" className="relative size-10 shrink-0" aria-label="More" onClick={() => setMoreOpen(true)}>
                  <MoreHorizontal className="size-5" />
                  {showScreen || running ? <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-primary" /> : null}
                </Button>
              </div>
            </div>
            <div className="border-t border-slate-200/75 bg-slate-50/75 dark:border-border dark:bg-muted/30">
              <ProjectSwitcher
                activeChatId={activeId}
                activeProjectSlug={activeProjectSlug}
                onSelectProject={handleSelectProject}
                variant="mobile"
              />
            </div>
          </div>
          <div className="relative z-30 flex h-14 shrink-0 flex-nowrap items-center justify-between gap-3 overflow-visible border-b border-slate-200/85 bg-white/95 px-3.5 shadow-[0_1px_12px_-6px_rgba(15,23,42,0.10)] backdrop-blur-md max-md:hidden md:px-4 dark:border-border dark:bg-background/90" data-testid="agent-desktop-header">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <SidebarTrigger className="size-8 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-muted" />
              <AgentSwitcher
                agents={agents}
                currentAgent={currentAgent}
                onSelectAgent={(a) => {
                  setActiveGroupId(null)
                  switchToAgent(a)
                }}
                onAgentCreated={(created) => {
                  agentsQ.reload()
                  switchToAgent(created)
                }}
                working={running || backgroundActive || sending}
                statusLine={running || backgroundActive || sending ? `${agentName} is working` : null}
              />
              <ProjectSwitcher
                activeChatId={activeId}
                activeProjectSlug={activeProjectSlug}
                onSelectProject={handleSelectProject}
                variant="desktop"
              />
              {activeGroupRoom ? (
                <Badge variant="outline" className="hidden items-center gap-1 border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-blue-700 sm:inline-flex">
                  <Users className="size-3" /> {activeGroupRoom.name}
                </Badge>
              ) : (
                <span
                  className={cn(
                    'hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-medium sm:inline-flex',
                    headerSubtitle === 'Needs you'
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : headerSubtitle
                        ? 'border-blue-200/80 bg-blue-50/80 text-blue-700'
                        : 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700',
                  )}
                  data-testid="desktop-agent-header-status"
                  aria-live="polite"
                >
                  {headerSubtitle ? null : <span className="inline-block size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />}
                  <span className="truncate">{headerSubtitle ?? 'Ready'}</span>
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                className="sr-only"
                aria-label={`Switch agent (currently ${agentName})`}
                data-testid="desktop-agent-header"
                onClick={() => window.dispatchEvent(new CustomEvent(AGENT_SWITCHER_OPEN_EVENT))}
              >
                {agentName}
              </Button>
            </div>
            <div className="flex shrink-0 items-center justify-end gap-1.5">
              {activeId && !isMainChat && currentAgent?.conversation_id ? (
                <Button size="sm" variant="outline" className="h-8 shrink-0 rounded-lg px-2.5 text-xs" onClick={openMainChat}>
                  Main chat
                </Button>
              ) : null}
              {adminView.isAdmin ? <DetailToggle detail={adminView.detail} onChange={adminView.setDetail} /> : null}
              {running ? (
                <>
                  <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1 rounded-lg px-2.5 text-xs" disabled={sending} onClick={() => steer(WRAP_UP)}>
                    <Flag className="size-3.5" /> Wrap up
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1 rounded-lg px-2.5 text-xs" disabled={sending} onClick={() => steer(SKIP)}>
                    <SkipForward className="size-3.5" /> Skip
                  </Button>
                </>
              ) : null}

              {/* Unified workspace strip: Terminal, Files, and Panels (Meetings, Connections, Activity, Live Screen, etc.) */}
              <div className="flex h-8 items-center gap-0.5 rounded-lg border border-slate-200/90 bg-slate-100/75 p-0.5 shadow-2xs dark:border-border dark:bg-muted/50">
                <Button
                  size="xs"
                  variant={terminalOpen ? 'default' : 'ghost'}
                  data-testid="agent-terminal-toggle"
                  aria-label="Terminal"
                  className={cn(
                    'h-7 shrink-0 gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all',
                    terminalOpen ? 'bg-blue-600 text-white shadow-2xs hover:bg-blue-700' : 'text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs dark:text-muted-foreground',
                  )}
                  onClick={() => {
                    setTerminalOpen((v) => !v)
                    setTerminalMinimized(false)
                  }}
                  title="Toggle interactive terminal"
                >
                  <Terminal className="size-3.5" />
                  <span className="hidden lg:inline @max-[900px]/agentchat:!hidden">Terminal</span>
                </Button>
                <Button
                  size="xs"
                  variant={dockOpen && dockTab === 'files' ? 'default' : 'ghost'}
                  data-testid="agent-files-toggle"
                  aria-label="Files"
                  className={cn(
                    'h-7 shrink-0 gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all',
                    dockOpen && dockTab === 'files' ? 'bg-blue-600 text-white shadow-2xs hover:bg-blue-700' : 'text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs dark:text-muted-foreground',
                  )}
                  onClick={() => {
                    if (dockOpen && dockTab === 'files') setDockOpen(false)
                    else openDockTab('files')
                  }}
                  title="Files & code viewer"
                >
                  <Folder className="size-3.5" />
                  <span className="hidden lg:inline @max-[900px]/agentchat:!hidden">Files</span>
                  {files.length > 0 ? <Badge variant="secondary" className="h-4 px-1 text-[9.5px]">{files.length}</Badge> : null}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        size="xs"
                        variant={dockOpen && dockTab !== 'files' ? 'secondary' : 'ghost'}
                        data-testid="agent-panels-menu-btn"
                        aria-label="Panels"
                        className="h-7 shrink-0 gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs dark:text-muted-foreground"
                        title="Workspace panels, Meetings & Connections"
                      />
                    }
                  >
                    <LayoutPanelLeft className="size-3.5" />
                    <span className="hidden sm:inline @max-[900px]/agentchat:!hidden">Panels</span>
                    {connectedCount !== null && connectedCount > 0 ? (
                      <Badge variant="secondary" className="h-4 rounded-full bg-blue-50 px-1.5 text-[10px] font-semibold text-blue-700">{connectedCount}</Badge>
                    ) : null}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-[11px]">Workspace panels</DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'files'} onCheckedChange={() => openDockTab('files')}>
                      <Folder className="mr-1.5 size-3.5 text-blue-600" /> Files &amp; Code
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'activity'} onCheckedChange={() => openDockTab('activity')}>
                      <Activity className="mr-1.5 size-3.5 text-blue-600" /> Activity
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'changes'} onCheckedChange={() => openDockTab('changes')}>
                      <GitCompare className="mr-1.5 size-3.5 text-blue-600" /> Changes / Diff
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'preview'} onCheckedChange={() => openDockTab('preview')}>
                      <Globe className="mr-1.5 size-3.5 text-blue-600" /> Live Preview
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'work'} onCheckedChange={() => openDockTab('work')}>
                      <ListTodo className="mr-1.5 size-3.5 text-blue-600" /> Tasks &amp; Plan
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={dockOpen && dockTab === 'screen'} onCheckedChange={() => openDockTab('screen')}>
                      <Monitor className="mr-1.5 size-3.5 text-blue-600" /> Live Screen
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem checked={terminalOpen} onCheckedChange={(c) => { setTerminalOpen(Boolean(c)); setTerminalMinimized(false) }}>
                      <Terminal className="mr-1.5 size-3.5 text-blue-600" /> Terminal
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-[11px]">Agent</DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuItem data-testid="agent-panels-call" onClick={() => setVoiceCallOpen(true)}>
                      <Phone className="mr-1.5 size-3.5 text-blue-600" /> Voice call
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-meetings" onClick={() => setMeetingsOpen(true)}>
                      <Video className="mr-1.5 size-3.5 text-blue-600" /> Meetings
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-group" onClick={() => setGroupDialogOpen(true)}>
                      <Users className="mr-1.5 size-3.5 text-blue-600" /> Group chat
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-connections" onClick={() => { setSettingsTab('connections'); setSettingsOpen(true) }}>
                      <Plug className="mr-1.5 size-3.5 text-blue-600" /> Connections
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-settings" onClick={() => { setSettingsTab('soul'); setSettingsOpen(true) }}>
                      <Settings2 className="mr-1.5 size-3.5" /> Settings
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-import-memory" onClick={() => { setSettingsTab('import-memory'); setSettingsOpen(true) }}>
                      <FileText className="mr-1.5 size-3.5 text-blue-600" /> Import memory
                    </DropdownMenuItem>
                    <DropdownMenuItem data-testid="agent-panels-usage" onClick={() => { setSettingsTab('usage'); setSettingsOpen(true) }}>
                      <Activity className="mr-1.5 size-3.5 text-blue-600" /> Usage
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {!dockOpen ? (
                <Button
                  size="xs"
                  variant="outline"
                  data-testid="agent-dock-reopen-btn"
                  aria-label="Open workspace panel"
                  title="Open workspace panel"
                  className="h-8 shrink-0 gap-1.5 rounded-lg border-slate-200/90 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 dark:border-border dark:bg-card dark:text-foreground"
                  onClick={() => setDockOpen(true)}
                >
                  <PanelRightOpen className="size-3.5" />
                  <span className="hidden lg:inline @max-[900px]/agentchat:!hidden">Workspace</span>
                </Button>
              ) : null}
              <Button
                size="icon-sm"
                variant="outline"
                data-testid="agent-settings-btn"
                aria-label="Settings"
                title="Agent settings"
                className="size-8 shrink-0 rounded-lg border-slate-200/90 bg-white text-slate-600 shadow-2xs hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 dark:border-border dark:bg-card dark:text-foreground"
                onClick={() => {
                  setSettingsTab('soul')
                  setSettingsOpen(true)
                }}
              >
                <Settings2 className="size-3.5" />
              </Button>
              <Button
                size="sm"
                variant="default"
                data-testid="agent-voice-call-btn"
                aria-label="Voice call"
                className="h-8 shrink-0 gap-1.5 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#2563eb] px-3 text-xs font-semibold text-white shadow-[0_2px_10px_-2px_rgba(29,78,216,0.5)] hover:from-[#1e40af] hover:to-[#1d4ed8]"
                onClick={() => setVoiceCallOpen(true)}
                title="Live voice call"
              >
                <Phone className="size-3.5" />
                <span className="hidden sm:inline @max-[900px]/agentchat:!hidden">Call</span>
              </Button>
            </div>
          </div>
          {activeGroupId ? (
            <AgentGroupRoomView
              key={activeGroupId}
              room={activeGroupRoom ?? { id: activeGroupId, name: 'Group chat', agentIds: [], agentNames: [], createdAt: '' }}
              agents={agents}
              onBack={() => setActiveGroupId(null)}
              onDeleted={(deletedId) => {
                setGroupRooms((prev) => {
                  const next = prev.filter((g) => g.id !== deletedId)
                  try { window.localStorage.setItem('transovo:agent-group-rooms', JSON.stringify(next)) } catch { /* storage unavailable */ }
                  return next
                })
                setActiveGroupId(null)
              }}
            />
          ) : null}
          <div className={activeGroupId ? 'hidden' : 'contents'} inert={Boolean(activeGroupId)}>
          <WorkingOnCard conversationId={activeId} />
          <JobsStrip jobs={jobs} />
          {activeId ? <HandoffStrip items={handoffs} conversationId={activeId} agents={agents} /> : null}
          <div
            ref={scrollRef}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 sm:px-6"
            data-testid="chat-scroll"
            onTouchMove={() => { lastUserScroll.current = Date.now() }}
            onWheel={() => { lastUserScroll.current = Date.now() }}
            onScroll={(e) => {
              const el = e.currentTarget
              const y = el.scrollTop
              const dy = y - lastScrollY.current
              lastScrollY.current = y
              if (dy < 0 && y < 180 && hasMore && !loadingOlderRef.current) void loadOlder()
              const bottom = el.scrollHeight - y - el.clientHeight < 120
              setAtBottom((v) => (v === bottom ? v : bottom))
              if (!isMobile) return
              if (y < 24 || bottom) setBarHidden(false)
              else if (Date.now() - lastUserScroll.current < 700) {
                if (dy > 8) setBarHidden(true)
                else if (dy < -8) setBarHidden(false)
              }
            }}
          >
            <div data-harbor="messages" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 py-4 sm:py-6">
              {items.length === 0 ? (
                (activeId && loadedHistoryId !== activeId) || (!activeId && !agentsQ.data && !freshThread) ? (
                  <div className="m-auto flex w-full max-w-2xl flex-col gap-3 px-2 py-8" aria-label="Loading conversation">
                    <div className="flex items-start gap-3">
                      <HarborShimmer className="size-8 shrink-0 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <HarborShimmer className="h-4 w-40 rounded-lg" />
                        <HarborShimmer className="h-16 w-full max-w-lg rounded-2xl" />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <HarborShimmer className="h-11 w-64 rounded-2xl" />
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto my-auto flex w-full max-w-2xl flex-col items-center px-3 pt-4 pb-5 text-center sm:px-4 sm:pt-8 sm:pb-10">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-3 py-1 text-xs font-medium text-slate-700 shadow-2xs sm:mb-5 sm:px-3.5 sm:py-1.5 dark:border-blue-500/30 dark:bg-card dark:text-foreground">
                      <span className="inline-flex size-4 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-sky-500 text-white">
                        <Sparkles className="size-2.5" />
                      </span>
                      Autonomous Assistant
                    </div>
                    <GradientIcon icon={MessageSquare} size="lg" className="mb-3 shadow-sm sm:mb-5" />
                    <h1 className="mb-2 text-[26px] font-semibold tracking-tight text-slate-950 sm:mb-2.5 sm:text-4xl sm:leading-[1.15] dark:text-foreground">
                      {freshThread && currentAgent ? `New thread with ${currentAgent.name}` : currentAgent ? `How can ${currentAgent.name} help?` : 'How can I help today?'}
                    </h1>
                    <p className="max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-muted-foreground">
                      {freshThread && currentAgent
                        ? `A fresh lane for one topic. ${currentAgent.name} remembers everything from your other conversations.`
                        : currentAgent
                          ? `Direct chat with ${currentAgent.name}${currentAgent.role ? ` — ${currentAgent.role.replace(/\.$/, '')}` : ''}. Research, operate your browser, manage connected apps, or collaborate with your team.`
                          : 'Ask for anything — research, browser work, files, or connected apps.'}
                    </p>
                    <div className="mt-4 grid w-full max-w-xl grid-cols-2 gap-2 sm:mt-7 sm:grid-cols-3 sm:gap-2.5" data-testid="agent-empty-action-cards">
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => {
                          setSettingsTab('connections')
                          setSettingsOpen(true)
                        }}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Plug className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">
                          {connectedCount && connectedCount > 0 ? `${connectedCount} apps` : 'Connect apps'}
                        </span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Email, calendar &amp; tools</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => setVoiceCallOpen(true)}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Phone className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">Voice call</span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Talk live with your agent</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => openDockTab('files')}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Folder className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">Files &amp; Code</span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Inspect docs &amp; source</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => {
                          setTerminalOpen(true)
                          setTerminalMinimized(false)
                        }}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Terminal className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">Terminal</span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Interactive shell dock</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => setMeetingsOpen(true)}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Video className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">Meetings</span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Join &amp; take notes</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group flex h-auto flex-col items-start gap-1.5 rounded-xl border border-slate-200/85 bg-white/95 p-3 text-left shadow-[0_4px_16px_-10px_rgba(15,23,42,0.16),0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:border-blue-300/80 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(29,78,216,0.24)] dark:border-border dark:bg-card"
                        onClick={() => openDockTab('screen')}
                      >
                        <span className="inline-flex size-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 transition-colors group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                          <Monitor className="size-3.5" />
                        </span>
                        <span className="w-full truncate text-[12.5px] font-semibold text-slate-900 dark:text-foreground">Live computer</span>
                        <span className="w-full truncate text-[11px] font-normal text-slate-500">Watch &amp; steer browser</span>
                      </Button>
                    </div>
                    {respChips.length ? (
                      <div className="mt-6 flex w-full flex-col items-center gap-2.5">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-muted-foreground">
                          <Sparkles className="size-3.5 text-blue-600" /> Start with work {agentName} owns
                        </p>
                        <div className="grid w-full gap-2 sm:grid-cols-2">
                          {respChips.map((c) => (
                            <Button variant="ghost"
                              key={c.id}
                              type="button"
                              disabled={sending}
                              onClick={() => send(c.ask)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-800 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-50 dark:border-border dark:bg-card dark:text-foreground"
                            >
                              <span className="truncate">{c.label}</span>
                              <ChevronRight className="size-3.5 shrink-0 text-slate-400" />
                            </Button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              ) : (
                <>
                  {hasMore || loadingOlder ? (
                    <div className="flex justify-center py-1" data-testid="load-older">
                      {loadingOlder ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" />
                          Loading older messages…
                        </span>
                      ) : (
                        <Button variant="ghost"
                          type="button"
                          onClick={() => void loadOlder()}
                          className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground transition hover:border-primary/30 hover:text-foreground"
                        >
                          Load older messages
                        </Button>
                      )}
                    </div>
                  ) : null}
                  <ChatFilesContext.Provider value={chatFiles}>
                  <ChatAgentContext.Provider value={{ agent: currentAgent, agents }}>
                  {showDetail ? <ChatThread items={detailItems} live={running} /> : <CustomerThread items={items} live={running} endedBadly={!running && ['stopped', 'cancelled', 'canceled', 'failed', 'error'].includes(status)} onMakeReusable={makeReusable} />}
                  </ChatAgentContext.Provider>
                  </ChatFilesContext.Provider>
                </>
              )}
              {running && streamText.trim() ? (
                <div className="ml-9 flex w-fit min-w-0 max-w-[85%] flex-col items-start sm:max-w-[78%] max-md:ml-8" aria-live="polite" data-role="agent" data-draft="true"><div className="agent-bubble-agent w-fit min-w-0 max-w-full break-words rounded-2xl rounded-bl-md border border-slate-200/80 bg-[#F3F5F9] px-4 py-3 text-[15px] leading-relaxed text-foreground shadow-[0_1px_2px_rgba(11,31,51,0.04)] md:text-sm md:leading-normal dark:border-slate-700/70 dark:bg-slate-800/85">
                  <ChatFilesContext.Provider value={chatFiles}><AgentMarkdown text={streamText} /></ChatFilesContext.Provider>
                  </div>
                </div>
              ) : null}
              {activeId ? approvals.filter((a) => a.chat === activeId).map((a) => <ApprovalCard key={a.key} chatId={activeId} pending={a} />) : null}
              {activeId ? asks.filter((a) => a.chat === activeId).map((a) => <AgentQuestionCard key={a.key} chat={activeId} pending={a} />) : null}
              {handoffWaiting ? (
                <NeedsYouCard
                  agentName={agentName}
                  need={desk.status?.message || 'Please finish the step on the live screen.'}
                  meanwhile={meanwhileLine}
                  onOpenScreen={() => setShowScreen(true)}
                  onDone={async () => {
                    await api('/api/agent-lab/desktop/done', { method: 'POST', body: '{}' }).catch((e) => setError(String(e)))
                    await desk.reload()
                  }}
                />
              ) : null}
              {takeoverToken ? (
                <NeedsYouCard
                  agentName={agentName}
                  need={takeover.info?.reason || 'Please finish the step (sign-in, code or security check) in the live browser.'}
                  meanwhile={meanwhileLine}
                  onOpenScreen={() => setShowTakeover(true)}
                  onDone={finishTakeover}
                />
              ) : null}
              <div ref={endRef} />
            </div>
            {!atBottom && items.length ? (
              <div className="pointer-events-none sticky bottom-3 z-10 flex justify-center">
                <Button variant="ghost"
                  type="button"
                  aria-label="Jump to latest"
                  onClick={() => { const pane = scrollRef.current; if (pane) pane.scrollTop = pane.scrollHeight }}
                  className="pointer-events-auto inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-card/95 px-4 text-xs font-medium shadow-lg backdrop-blur transition active:scale-95"
                  data-testid="jump-latest"
                >
                  <ArrowDown className="size-4" /> Latest
                </Button>
              </div>
            ) : null}
          </div>
          {showTakeover && takeoverToken ? (
            <TakeoverViewer token={takeoverToken} reason={takeover.info?.reason} agentName={agentName} onClose={() => setShowTakeover(false)} onDone={finishTakeover} />
          ) : null}
          {voiceHandoffBanner ? (
            <div
              data-testid="voice-worker-complete-banner"
              role="status"
              aria-live="polite"
              className="mx-auto mb-1.5 flex w-full max-w-3xl items-start justify-between gap-2.5 rounded-xl border border-blue-200/90 bg-blue-50/75 px-3 py-2 text-xs text-slate-800 shadow-2xs dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-foreground"
            >
              <div className="flex min-w-0 items-start gap-2">
                <AudioLines className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
                <div className="min-w-0">
                  <p className="font-semibold text-blue-900 dark:text-blue-200">Voice update</p>
                  <p className="mt-0.5 leading-relaxed text-slate-700 dark:text-foreground/90">
                    {voiceHandoffBanner.summary}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label="Dismiss voice update"
                className="size-6 shrink-0 text-slate-500 hover:bg-blue-100/70 hover:text-slate-900"
                onClick={() => setVoiceHandoffBanner(null)}
              >
                <X className="size-3.5" />
              </Button>
            </div>
          ) : null}
          <ProgressDock
            items={items}
            live={running || sending}
            backgroundActive={backgroundActive}
            needsYou={handoffWaiting || !!takeoverToken}
            need={handoffWaiting ? (desk.status?.message ?? null) : takeoverToken ? (takeover.info?.reason || 'Finish the step in the live browser') : null}
            stats={showDetail}
            freshSince={sentAt}
            agent={currentAgent}
            workerLine={workerStatus.line}
            workerStartedAt={workerStatus.startedAt}
          />
          {attachments.length ? (
            <div className="flex shrink-0 flex-wrap gap-1.5 border-t border-border px-3 pt-2">
              {attachments.map((f, i) => (
                <span key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                  <Paperclip className="size-3" />
                  <span className="max-w-48 truncate">{f.name}</span>
                  <span className="text-muted-foreground">{fmtSize(f.size)}</span>
                  <Button variant="ghost" type="button" aria-label={`Remove ${f.name}`} onClick={() => setAttachments((a) => a.filter((_, j) => j !== i))}>
                    <X className="size-3" />
                  </Button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="shrink-0 bg-gradient-to-t from-[#f6f9ff] via-[#f6f9ff]/90 to-transparent px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5 dark:from-background dark:via-background dark:to-background/0">
          <div className="mx-auto flex w-full max-w-3xl flex-col rounded-2xl border border-slate-200/90 bg-white px-2.5 pt-2 pb-1.5 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.16),0_2px_6px_-1px_rgba(29,78,216,0.08)] ring-1 ring-white transition-[box-shadow,border-color] duration-200 focus-within:border-blue-400/80 focus-within:shadow-[0_14px_36px_-12px_rgba(29,78,216,0.24)] focus-within:ring-4 focus-within:ring-blue-100/70 dark:border-border dark:bg-card dark:ring-0 dark:focus-within:ring-blue-500/20" data-testid="agent-composer-card">
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? [])
                if (picked.length) setAttachments((a) => [...a, ...picked].slice(0, 20))
                e.target.value = ''
              }}
            />
            <Textarea
              onPaste={(e) => {
                const pasted = Array.from(e.clipboardData.files ?? [])
                if (pasted.length) setAttachments((a) => [...a, ...pasted].slice(0, 20))
              }}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              ref={composerRef}
              placeholder={primaryBgWorker ? (isMobile ? 'Chat while task runs…' : `Message ${agentName} while background task runs…`) : isMobile ? (running ? 'Steer it while it works…' : 'Message…') : running ? "Steer it while it works (e.g. “skip the intro”, “wrap it up”). It reads your message before its next step." : `Message ${agentName}…`}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              rows={1}
              className={cn(
                'w-full resize-none border-0 bg-transparent px-2 py-1.5 text-[14.5px] leading-relaxed text-slate-900 shadow-none placeholder:text-slate-400 focus-visible:ring-0 dark:bg-transparent dark:text-foreground',
                composerFocused ? 'max-h-36 min-h-10 md:max-h-60 md:min-h-16' : draft ? 'max-h-36 min-h-10 md:max-h-44' : 'h-9 min-h-9 overflow-hidden',
              )}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  if (e.repeat || sending) return
                  send()
                }
              }}
            />
            <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-100/90 pt-1.5 dark:border-border/60">
              <div className="flex items-center gap-1">
                <Button size="xs" variant="ghost" className="h-7 gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-muted-foreground dark:hover:bg-muted" onClick={() => fileInput.current?.click()} aria-label="Attach files" title="Attach files or images">
                  <Paperclip className="size-3.5" />
                  <span className="hidden sm:inline">Attach</span>
                </Button>
                <Button size="xs" variant="ghost" className="hidden h-7 gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 sm:inline-flex dark:text-muted-foreground dark:hover:bg-muted" onClick={() => { setTerminalOpen((v) => { const next = !v; if (next) setDockOpen(true); return next }); setTerminalMinimized(false) }} aria-label="Toggle terminal">
                  <Terminal className="size-3.5 text-blue-600" />
                  <span>Terminal</span>
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <VoiceButton disabled={sending || transcribing} busy={transcribing} liveTranscribe onLiveStart={handleLiveVoiceStart} onLiveTranscript={handleLiveVoiceTranscript} onLiveFinal={handleLiveVoiceFinal} onFinalizingChange={setTranscribing} onRecorded={(f) => void sendRecording(f)} onRecordingChange={setRecording} stopRef={stopRecordingRef} />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="size-8 shrink-0 rounded-lg text-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-500/10"
                  onClick={() => setVoiceCallOpen(true)}
                  aria-label="Start live voice call"
                  title="Live voice call"
                  data-testid="composer-voice-call-btn"
                >
                  <Phone className="size-4" />
                </Button>
                {(running || backgroundActive) && !draft.trim() && !attachments.length && !recording ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={stoppingRun}
                    onClick={() => void stopRun()}
                    aria-label="Stop run"
                    title="Stop current run"
                    className="h-8 shrink-0 gap-1.5 rounded-lg border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300"
                  >
                    {stoppingRun ? <Loader2 className="size-3.5 animate-spin" /> : <Square className="size-3 fill-current" />}
                    <span>Stop</span>
                  </Button>
                ) : (
                  <Button
                    size="icon-sm"
                    className="size-8 shrink-0 rounded-lg bg-gradient-to-r from-[#1d4ed8] to-[#2563eb] text-white shadow-[0_3px_10px_-2px_rgba(29,78,216,0.55)] hover:from-[#1e40af] hover:to-[#1d4ed8] disabled:opacity-45"
                    onClick={() => (recording ? stopRecordingRef.current?.() : send())}
                    disabled={!recording && !draft.trim() && !attachments.length}
                    aria-label={recording ? "Stop and send" : "Send"}
                    title={recording ? "Stop and send what you said" : "Send"}
                  >
                    {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
                  </Button>
                )}
              </div>
            </div>
          </div>
          </div>
          </div>
          {terminalOpen ? (
            <div
              data-testid="agent-terminal-dock"
              className={cn(
                'shrink-0 border-t border-slate-200/90 bg-[#fafcff] transition-[height] md:hidden dark:border-border dark:bg-card',
                terminalMinimized ? 'h-14' : 'h-56',
              )}
            >
              {terminalChatId ? (
                <CodeTerminal
                  projectId={terminalChatId}
                  activityKey={activeId || 'main'}
                  minimized={terminalMinimized}
                  onToggleMinimize={() => setTerminalMinimized((m) => !m)}
                  onClose={() => setTerminalOpen(false)}
                />
              ) : (
                <div className="flex h-full min-h-0 flex-col" data-testid="agent-terminal-empty">
                  <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 px-3 dark:border-border">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-foreground">
                      <Terminal className="size-3.5 text-blue-600" /> Terminal
                    </span>
                    <Button type="button" variant="ghost" size="icon-xs" onClick={() => setTerminalOpen(false)} aria-label="Close terminal" className="text-slate-500 hover:text-slate-900">
                      <X className="size-3.5" />
                    </Button>
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-4 text-center">
                    <p className="text-xs font-medium text-slate-700 dark:text-foreground">The terminal opens once this chat starts</p>
                    <p className="max-w-sm text-[11px] leading-relaxed text-slate-500">Send a message to begin the conversation, and the interactive shell will connect here.</p>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>

        {dockOpen || showScreen || filesOpen ? (
          <div className="hidden h-full shrink-0 md:flex">
            <AgentWorkspaceDock
              activeTab={dockOpen ? dockTab : showScreen ? 'screen' : 'files'}
              onTabChange={(tab) => {
                setDockTab(tab)
                setDockOpen(true)
                setShowScreen(tab === 'screen')
                setFilesOpen(tab === 'files')
              }}
              onClose={() => {
                setDockOpen(false)
                setShowScreen(false)
                filesUserClosed.current = true
                setFilesOpen(false)
              }}
              agentName={agentName}
              agentId={currentAgent?.id}
              files={files}
              selectedFile={preview}
              onSelectFile={setPreview}
              onRefreshFiles={() => void loadFiles()}
              fileUrl={fileUrl}
              renderNonCodePreview={(file) => (
                <div className="rounded-lg border border-border bg-white p-2 dark:bg-background">
                  {VIDEO.test(file.name) ? (
                    <VideoPlayer key={file.path} url={fileUrl(file.path)} downloadUrl={fileUrl(file.path, true)} title={file.name} className="max-h-56 w-full rounded bg-black" inline />
                  ) : IMAGE.test(file.name) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(file.path)} alt={file.name} className="w-full rounded" />
                  ) : AUDIO.test(file.name) ? (
                    <audio key={file.path} src={fileUrl(file.path)} controls className="w-full" />
                  ) : docPreviewKind(file.name) ? (
                    <DocPreview url={fileUrl(file.path)} name={file.name} size="panel" />
                  ) : (
                    <p className="rounded bg-muted px-2 py-5 text-center text-xs text-muted-foreground">No preview for this file type. Use Download to open it.</p>
                  )}
                </div>
              )}
              activityEntries={dockActivityEntries}
              changes={[]}
              tasks={dockTasks}
              goalText={latestGoalText}
              reasoningSummary={reasoningSummary}
              workingStatus={headerSubtitle}
              isCoding={isCodingNow}
              computerActive={showScreen}
              renderLiveScreen={() => <LiveScreen running={running} onClose={() => { setShowScreen(false); setDockTab('work') }} />}
              terminalOpen={terminalOpen}
              onToggleTerminal={(next) => { setTerminalOpen(next); setTerminalMinimized(false) }}
              terminalMinimized={terminalMinimized}
              onToggleTerminalMinimize={() => setTerminalMinimized((m) => !m)}
              terminalHasOutput={terminalHasOutput}
              renderTerminal={() =>
                terminalChatId ? (
                  <CodeTerminal
                    projectId={terminalChatId}
                    activityKey={activeId || 'main'}
                    minimized={terminalMinimized}
                  />
                ) : (
                  <div className="flex h-full min-h-0 flex-col items-center justify-center gap-1 px-4 text-center" data-testid="agent-terminal-empty">
                    <p className="text-xs font-medium text-slate-700 dark:text-foreground">The terminal opens once this chat starts</p>
                    <p className="max-w-xs text-[11px] leading-relaxed text-slate-500">Send a message to begin, and the workspace shell will connect here.</p>
                  </div>
                )
              }
              onOpenScheduleSettings={() => {
                setSettingsTab('schedule')
                setSettingsOpen(true)
              }}
            />
          </div>
        ) : null}

        {/* Pinned result pane (desktop only): the newest presented file stays beside the chat while the
            conversation continues; a newer presentation swaps it, Close dismisses that file. */}
        {pinned ? (
          <aside className="hidden h-full w-[24rem] shrink-0 flex-col border-l border-border bg-card lg:flex" data-testid="pinned-result">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{pinned.title || displayName(pinned.name) || pinned.name}</span>
              <a className="shrink-0 text-xs underline" href={pinned.downloadUrl}>
                Download
              </a>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Close result"
                onClick={() => {
                  dismissedPin.current = pinned.url
                  setPinned(null)
                }}
              >
                <X />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {pinned.kind === 'video' ? (
                <VideoPlayer key={pinned.url} url={pinned.url} downloadUrl={pinned.downloadUrl} title={pinned.title || pinned.name} className="max-h-[70vh] w-full rounded bg-black" inline />
              ) : pinned.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pinned.url} alt={pinned.title || pinned.name} className="w-full rounded" />
              ) : pinned.kind === 'audio' ? (
                <audio key={pinned.url} src={pinned.url} controls className="w-full" />
              ) : docPreviewKind(pinned.name) ? (
                <DocPreview key={pinned.url} url={pinned.url} name={pinned.name} title={pinned.title || pinned.name} size="pane" />
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-border px-3 py-8 text-center">
                  <FileText className="size-6 text-muted-foreground" />
                  <p className="text-xs text-muted-foreground">No preview for this file type here.</p>
                  <div className="flex gap-2">
                    <a className="rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-muted/60" href={pinned.url} target="_blank" rel="noopener">
                      Open
                    </a>
                    <a className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground" href={pinned.downloadUrl}>
                      Download
                    </a>
                  </div>
                </div>
              )}
              {pinned.description ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{pinned.description}</p> : null}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  )
}


/** One row of a phone action sheet: a 52 px tap target with an icon, a label and an optional count/state on the right. */
function SheetRow({ icon: Icon, label, detail, onClick, href, disabled }: { icon: typeof Folder; label: string; detail?: string; onClick?: () => void; href?: string; disabled?: boolean }) {
  const cls = 'flex min-h-[52px] w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors active:bg-muted disabled:opacity-50'
  const body = (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground/80">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {detail ? <span className="shrink-0 text-sm text-muted-foreground">{detail}</span> : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
    </>
  )
  if (href) return <Link href={href} className={cls} onClick={onClick}>{body}</Link>
  return <Button type="button" variant="ghost" className={cn(cls, 'h-auto justify-start font-normal')} onClick={onClick} disabled={disabled}>{body}</Button>
}
