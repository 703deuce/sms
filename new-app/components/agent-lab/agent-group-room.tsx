'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUp, Loader2, Trash2, Users } from 'lucide-react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { AgentAvatar } from '@/components/agent-lab/team/agent-avatar'
import { groupCreations } from '@/lib/agent-lab/group-room-save'
import type { AgentGroupRoom } from '@/components/agent-lab/agent-group-chat-dialog'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'
import type { TeamAgent } from '@/lib/agent-lab/team'
import { cn } from '@/lib/utils'

type GroupMessage = {
  id: string
  room_id: string
  sender_id: string
  sender_name: string
  role: string
  text: string
  created_at: number | string
}
type GroupData = { id: string; name: string; member_ids: string[]; messages: GroupMessage[] }

function mergeMessages(previous: GroupMessage[], incoming: GroupMessage[], roomId: string): GroupMessage[] {
  const byId = new Map(previous.map((m) => [m.id, m]))
  for (const m of incoming) {
    if (m && (!m.room_id || m.room_id === roomId)) byId.set(m.id, m)
  }
  return [...byId.values()]
}

export function AgentGroupRoomView({
  room,
  agents,
  onBack,
  onDeleted,
}: {
  room: AgentGroupRoom
  agents: TeamAgent[]
  onBack: () => void
  onDeleted: (id: string) => void
}) {
  const [data, setData] = useState<GroupData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const sendingRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const channelRef = useRef<BroadcastChannel | null>(null)
  const url = '/api/agent-lab/gb14/groups/' + encodeURIComponent(room.id)

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    const load = async () => {
      try {
        await groupCreations.get(room.id)
        if (!alive) return
        const res = await fetch(url, { cache: 'no-store', signal: controller.signal })
        if (!res.ok) throw new Error(res.status === 404 ? 'missing' : 'load failed')
        const result = (await res.json()) as GroupData
        if (!result || result.id !== room.id || !Array.isArray(result.messages)) throw new Error('load failed')
        if (!alive) return
        setData((prev) => ({
          ...result,
          messages: mergeMessages(prev?.messages ?? [], result.messages, room.id),
        }))
        setLoadError(null)
      } catch (e) {
        if (!alive) return
        setLoadError(e instanceof Error && e.message === 'missing'
          ? 'This group chat is no longer available.'
          : 'Could not load this group chat. Please try again.')
      }
    }
    void load()
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('transovo-group-' + room.id) : null
    channelRef.current = channel
    if (channel) {
      channel.onmessage = () => { void load() }
    }
    return () => {
      alive = false
      controller.abort()
      channel?.close()
      channelRef.current = null
    }
  }, [room.id, url, attempt])

  const messages = data?.messages ?? []
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  const name = data?.name || room.name
  const memberIds = data && Array.isArray(data.member_ids) ? data.member_ids : room.agentIds
  const members = memberIds.map((id, index) => {
    const agent = agents.find((a) => a.id === id)
    const localIndex = room.agentIds.indexOf(id)
    return { id, agent, name: agent?.name || room.agentNames[localIndex >= 0 ? localIndex : index] || 'Agent' }
  })

  const send = async () => {
    const text = draft.trim()
    if (!text || sendingRef.current || !data || deleting) return
    sendingRef.current = true
    setSending(true)
    setSendError(null)
    try {
      const res = await fetch(url + '/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, sender_id: 'user', sender_name: 'You', role: 'user' }),
      })
      if (!res.ok) throw new Error('send failed')
      const result = (await res.json()) as { message?: GroupMessage }
      const message = result.message
      if (!message?.id || (message.room_id && message.room_id !== room.id)) throw new Error('send failed')
      setData((prev) => prev ? { ...prev, messages: mergeMessages(prev.messages, [message], room.id) } : prev)
      setDraft((current) => current.trim() === text ? '' : current)
      channelRef.current?.postMessage({ type: 'message' })
    } catch {
      setSendError('Could not send your message. Please try again.')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const remove = async () => {
    if (deleting) return
    setDeleting(true)
    setSendError(null)
    try {
      const res = await fetch(url, { method: 'DELETE' })
      if (!res.ok && res.status !== 404) throw new Error('delete failed')
      channelRef.current?.postMessage({ type: 'deleted' })
      onDeleted(room.id)
    } catch {
      setSendError('Could not delete this group chat. Please try again.')
      setDeleting(false)
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#f8faff] dark:bg-background" data-testid="agent-group-room" data-group-id={room.id}>
      <div className="shrink-0 border-b border-slate-200/85 bg-white/95 px-4 py-3 sm:px-6 dark:border-border dark:bg-background">
        <div className="mx-auto flex w-full max-w-3xl min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-sm">
            <Users className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">{name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Group members">
              <Badge variant="secondary" className="h-5 px-1.5 text-[10.5px]">You</Badge>
              {members.map((m) => (
                <Badge key={m.id} variant="outline" className="h-5 max-w-full gap-1 px-1.5 text-[10.5px] font-normal">
                  <AgentAvatar avatar={m.agent?.avatar} name={m.name} color={m.agent?.color} agentId={m.id} size="sm" className="size-3.5" />
                  <span className="truncate">{m.name}</span>
                </Badge>
              ))}
            </div>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={onBack} className="h-8 shrink-0 gap-1.5 px-2 text-xs" aria-label="Back to agent chat">
            <ArrowLeft className="size-3.5" />
            <span className="hidden sm:inline">Back to chat</span>
          </Button>
          <AlertDialog>
            <AlertDialogTrigger render={<Button type="button" size="icon-sm" variant="ghost" className="size-8 shrink-0 text-muted-foreground" aria-label="Delete group chat" disabled={deleting || sending} />}>
              <Trash2 className="size-3.5" />
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete group chat?</AlertDialogTitle>
                <AlertDialogDescription>This deletes {name} and its messages. Your agents and their individual chats will stay unchanged.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void remove()}>Delete group chat</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6" data-testid="group-chat-scroll">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-4 py-5" role="log" aria-label={name + ' messages'} aria-live="polite">
          {loadError ? (
            <div role="alert" className="m-auto flex flex-col items-center gap-3 text-center text-sm text-muted-foreground">
              <p>{loadError}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => { setLoadError(null); setAttempt((n) => n + 1) }}>Try again</Button>
            </div>
          ) : !data ? (
            <p role="status" className="m-auto text-sm text-muted-foreground">Loading group messages…</p>
          ) : messages.length === 0 ? (
            <div className="m-auto flex max-w-sm flex-col items-center px-3 text-center">
              <span className="mb-4 grid size-12 place-items-center rounded-2xl border border-blue-100 bg-white text-blue-600 shadow-sm dark:border-border dark:bg-card">
                <Users className="size-5" />
              </span>
              <h2 className="max-w-full break-words text-xl font-semibold tracking-tight text-foreground">{name}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">This is a separate conversation for your group. Send a message to get started.</p>
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.role === 'user'
              return (
                <div key={m.id} className={cn('flex min-w-0 flex-col gap-1', mine ? 'items-end' : 'items-start')} data-testid="group-message">
                  <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
                    <span className="font-medium text-foreground/80">{mine ? 'You' : m.sender_name || agents.find((a) => a.id === m.sender_id)?.name || 'Agent'}</span>
                    <time>{formatActivityTime(m.created_at)}</time>
                  </div>
                  <div className={cn('max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere]', mine ? 'rounded-br-md bg-blue-600 text-white' : 'rounded-bl-md border border-border bg-white text-foreground shadow-xs dark:bg-card')}>
                    {m.text}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      <div className="shrink-0 bg-gradient-to-t from-[#f6f9ff] via-[#f6f9ff]/90 to-transparent px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5 dark:from-background dark:via-background dark:to-background/0">
        <form className="mx-auto w-full max-w-3xl" onSubmit={(e) => { e.preventDefault(); void send() }}>
          {sendError ? <p role="alert" className="mb-2 text-xs text-destructive">{sendError}</p> : null}
          <div className="flex items-end gap-2 rounded-2xl border border-slate-200/90 bg-white p-2 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.16)] focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-500/10 dark:border-border dark:bg-card">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
              placeholder={'Message ' + name + '…'}
              aria-label={'Message ' + name}
              rows={1}
              maxLength={10000}
              disabled={!data || deleting}
              className="max-h-36 min-h-10 min-w-0 flex-1 resize-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <Button type="submit" size="icon" aria-label="Send group message" disabled={!draft.trim() || sending || !data || deleting} className="size-9 shrink-0 rounded-xl bg-blue-600 text-white hover:bg-blue-700 max-md:size-10">
              {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
