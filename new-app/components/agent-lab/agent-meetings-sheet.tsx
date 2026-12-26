'use client'

import { useEffect, useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Calendar, CheckCircle2, Info, Link2, Send, Sparkles, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { formatActivityTime } from '@/lib/agent-lab/activity-time'

type MeetingRow = { id: string; title: string; url: string; notes?: string; created_at: number }
const fromRow = (r: MeetingRow): QueuedMeeting => ({
  id: r.id,
  title: r.title,
  url: r.url,
  notes: r.notes || undefined,
  autoNotes: true,
  createdAt: formatActivityTime(r.created_at),
})
async function saveMeeting(m: QueuedMeeting): Promise<QueuedMeeting> {
  const r = await fetch('/api/agent-lab/gb14/meetings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: m.id, title: m.title, url: m.url, notes: m.notes || '' }),
  })
  if (!r.ok) throw new Error('Could not save meeting')
  const d = (await r.json()) as { item: MeetingRow }
  return fromRow(d.item)
}

export type QueuedMeeting = {
  id: string
  url: string
  title: string
  autoNotes: boolean
  createdAt: string
  notes?: string
}

const MEETINGS_KEY = 'transovo:agent-meeting-notes'

export function AgentMeetingsSheet({
  open,
  onOpenChange,
  agentName,
  onAskAgentInChat,
  onSendToChat,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentName: string
  onAskAgentInChat?: (text: string) => void
  onSendToChat?: (text: string) => void | Promise<void>
}) {
  const [meetingUrl, setMeetingUrl] = useState('')
  const [title, setTitle] = useState('')
  const [autoNotes, setAutoNotes] = useState(true)
  const [saved, setSaved] = useState<QueuedMeeting[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void (async () => {
      try {
        // Move notes saved by the earlier browser-only version to the server once.
        let legacy: QueuedMeeting[] = []
        try {
          const raw = JSON.parse(window.localStorage.getItem(MEETINGS_KEY) || '[]')
          if (Array.isArray(raw)) legacy = raw.filter((m) => m && typeof m.id === 'string' && typeof m.title === 'string' && typeof m.url === 'string')
        } catch { /* storage unavailable */ }
        for (const m of legacy) await saveMeeting(m)
        if (legacy.length) {
          try { window.localStorage.removeItem(MEETINGS_KEY) } catch { /* storage unavailable */ }
        }
        const r = await fetch('/api/agent-lab/gb14/meetings', { cache: 'no-store' })
        if (!r.ok) throw new Error('Could not load meetings')
        const d = (await r.json()) as { items?: MeetingRow[] }
        if (!cancelled) setSaved((d.items ?? []).map(fromRow))
      } catch {
        if (!cancelled) setError('Could not load your meeting notes. Close this panel and try again.')
      }
    })()
    return () => { cancelled = true }
  }, [open])

  const meetingText = (m: Pick<QueuedMeeting, 'title' | 'url' | 'notes' | 'autoNotes'>) =>
    [
      'Meeting: ' + m.title,
      m.url ? 'Link: ' + m.url : '',
      m.notes ? ['Notes:', m.notes].join(String.fromCharCode(10)) : '',
      m.autoNotes ? 'Please summarize these notes and list any action items.' : '',
    ].filter(Boolean).join(String.fromCharCode(10) + String.fromCharCode(10))

  const sendMeeting = async (id: string, m: Pick<QueuedMeeting, 'title' | 'url' | 'notes' | 'autoNotes'>) => {
    if (!onSendToChat || sendingId) return
    setSendingId(id)
    setError(null)
    try {
      await onSendToChat(meetingText(m))
      onOpenChange(false)
    } catch {
      setError('Could not send this meeting to chat. Please try again.')
    } finally {
      setSendingId(null)
    }
  }

  const prep = (m: { title: string; url: string; notes?: string }) => {
    const label = m.title.trim() || m.url.trim() || 'my upcoming meeting'
    onAskAgentInChat?.(
      'Help me prepare notes and an agenda for ' + label + (m.url.trim() ? ' (' + m.url.trim() + ')' : '') + '.' +
      (m.notes?.trim() ? ['', '', 'My notes:', m.notes.trim()].join(String.fromCharCode(10)) : ''),
    )
    onOpenChange(false)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const trimmed = meetingUrl.trim()
    if (!trimmed && !notes.trim()) {
      setError('Paste a Google Meet, Zoom, or Teams link, or write a meeting note first.')
      return
    }
    setError(null)
    const entry: QueuedMeeting = {
      id: `m-${Date.now()}`,
      url: trimmed,
      title: title.trim() || 'Upcoming meeting',
      autoNotes,
      notes: notes.trim() || undefined,
      createdAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    }
    setSaving(true)
    try {
      const stored = await saveMeeting(entry)
      setSaved((prev) => [stored, ...prev.filter((m) => m.id !== stored.id)])
      setMeetingUrl('')
      setTitle('')
      setNotes('')
    } catch {
      setError('Could not save this meeting note. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md" data-testid="agent-meetings-sheet">
        <SheetHeader className="border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-2 pr-6">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Video className="size-4 text-blue-600" />
              Meetings &amp; Note-Taker
            </SheetTitle>
            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10.5px] font-medium text-amber-800">
              Not connected yet
            </Badge>
          </div>
          <SheetDescription className="text-xs">
            Live meeting-bot joining is not wired up yet. You can save a meeting link here or ask {agentName} in chat to prepare an agenda or summarize a transcript you upload.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-border dark:bg-muted/30 dark:text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
            <p className="leading-relaxed">
              Your agent will not dial into a live call automatically yet. To summarize a meeting today, attach the audio or video recording in chat.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-3 border-b border-border px-5 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="meeting-url" className="text-xs font-medium">
                Meeting link
              </Label>
              <div className="relative">
                <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="meeting-url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/abc-defg-hij"
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meeting-title" className="text-xs font-medium">
                Meeting title <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="meeting-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekly client sync"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meeting-notes" className="text-xs font-medium">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="meeting-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key points, questions, or decisions…"
                className="min-h-16 text-xs"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/80 bg-[#f8fafc] px-3 py-2 dark:bg-muted/30">
              <div className="pr-3">
                <p className="text-xs font-medium text-foreground">Prepare notes &amp; action items</p>
                <p className="text-[11px] text-muted-foreground">Include a summary request if sent to chat</p>
              </div>
              <Switch checked={autoNotes} onCheckedChange={setAutoNotes} aria-label="Prepare notes" />
            </div>

            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" variant="outline" disabled={saving} className="h-9 flex-1 text-xs max-md:h-11">
                <Calendar className="mr-1.5 size-3.5" />
                {saving ? 'Saving…' : 'Save note'}
              </Button>
              {onAskAgentInChat ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-9 flex-1 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
                  onClick={() => prep({ title, url: meetingUrl, notes })}
                  data-testid="meeting-draft-prep-in-chat"
                >
                  <Sparkles className="mr-1.5 size-3.5" />
                  Prep in chat
                </Button>
              ) : null}
              {onSendToChat && (notes.trim() || meetingUrl.trim()) ? (
                <Button type="button" size="sm" variant="outline" className="h-9 w-full text-xs max-md:h-11" disabled={sendingId !== null}
                  onClick={() => void sendMeeting('draft', { title: title.trim() || 'Upcoming meeting', url: meetingUrl.trim(), notes: notes.trim(), autoNotes })}>
                  <Send className="mr-1.5 size-3.5" /> Send to chat
                </Button>
              ) : null}
            </div>
          </form>

          <ScrollArea className="min-h-24 flex-1 px-5 py-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Saved meeting notes</p>
              <span className="text-[11px] text-muted-foreground">{saved.length}</span>
            </div>
            {saved.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-[#fafcff] px-4 py-7 text-center dark:bg-muted/20">
                <Calendar className="mx-auto mb-2 size-5 text-muted-foreground/70" />
                <p className="text-xs font-medium text-foreground">No saved meeting links</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Save a link above or upload a recording in chat for {agentName} to transcribe and summarize.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {saved.map((m) => (
                  <div key={m.id} className="rounded-xl border border-border bg-white p-3 dark:bg-card">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-foreground">{m.title}</p>
                      <Badge variant="outline" className="text-[10px] text-slate-600">
                        <CheckCircle2 className="mr-1 size-2.5 text-emerald-600" />
                        Saved
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">{m.url}</p>
                    {m.notes ? <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-xs text-foreground">{m.notes}</p> : null}
                    <p className="mt-1.5 text-[10.5px] text-muted-foreground">Saved {m.createdAt}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {onAskAgentInChat ? (
                        <Button type="button" size="xs" variant="outline" className="max-md:h-11" onClick={() => prep(m)} data-testid="meeting-prep-in-chat">
                          <Sparkles className="size-3.5" /> Prep in chat
                        </Button>
                      ) : null}
                      {onSendToChat ? (
                        <Button type="button" size="xs" variant="ghost" className="max-md:h-11" disabled={sendingId !== null} onClick={() => void sendMeeting(m.id, m)} data-testid="meeting-send-to-chat">
                          <Send className="size-3.5" /> {sendingId === m.id ? 'Sending…' : 'Send to chat'}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      </SheetContent>
    </Sheet>
  )
}
