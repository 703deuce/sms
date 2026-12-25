'use client'

import { useState } from 'react'
import { Calendar, FileText, Link2, Sparkles, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'

type QueuedMeeting = {
  id: string
  title: string
  url: string
  autoNotes: boolean
  status: 'pending-backend'
  createdAt: string
}

export function AgentMeetingsSheet({
  open,
  onOpenChange,
  agentName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentName: string
}) {
  const [meetingUrl, setMeetingUrl] = useState('')
  const [meetingTitle, setMeetingTitle] = useState('')
  const [autoNotes, setAutoNotes] = useState(true)
  const [meetings, setMeetings] = useState<QueuedMeeting[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const handleQueueMeeting = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUrl = meetingUrl.trim()
    if (!cleanUrl) {
      setNotice('Paste a Zoom, Google Meet, or Teams link first.')
      return
    }
    const item: QueuedMeeting = {
      id: `mtg-${Date.now()}`,
      title: meetingTitle.trim() || 'Team meeting',
      url: cleanUrl,
      autoNotes,
      status: 'pending-backend',
      createdAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    }
    setMeetings((prev) => [item, ...prev])
    setMeetingUrl('')
    setMeetingTitle('')
    setNotice('Saved in UI only — Telnyx meeting bot backend is not connected yet.')
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col px-5 py-5 sm:max-w-md" data-testid="agent-meetings-sheet">
        <SheetHeader>
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-xs">
              <Video className="size-4" />
            </span>
            <SheetTitle className="text-base">Meetings &amp; Note-Taker</SheetTitle>
            <Badge variant="outline" className="border-blue-200 bg-blue-50/70 text-[10px] font-medium text-blue-700">
              Telnyx · UI Preview
            </Badge>
          </div>
          <SheetDescription className="text-xs">
            Send {agentName} into a meeting to join, record transcripts, and drop structured action items back into your chat.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleQueueMeeting} className="mt-4 space-y-3 rounded-xl border border-border bg-[#f8fafc] p-3.5 dark:bg-muted/30">
          <div className="space-y-1.5">
            <Label htmlFor="meeting-link" className="text-xs font-medium">Meeting link</Label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="meeting-link"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/... or zoom.us/j/..."
                className="h-8 bg-white pl-8 text-xs dark:bg-background"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="meeting-title" className="text-xs font-medium">Title (optional)</Label>
            <Input
              id="meeting-title"
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
              placeholder="Product sync, client kickoff…"
              className="h-8 bg-white text-xs dark:bg-background"
            />
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div>
              <p className="text-xs font-medium text-foreground">Auto-post notes to chat</p>
              <p className="text-[11px] text-muted-foreground">Summarize decisions and action items when the call ends.</p>
            </div>
            <Switch checked={autoNotes} onCheckedChange={setAutoNotes} />
          </div>
          <Button type="submit" size="sm" className="w-full gap-1.5 bg-blue-600 text-white hover:bg-blue-700">
            <Video className="size-3.5" /> Send {agentName} to meeting
          </Button>
          {notice ? (
            <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-400">{notice}</p>
          ) : null}
        </form>

        <Separator className="my-4" />

        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <FileText className="size-3.5 text-blue-600" />
              Meeting notes &amp; queue
            </span>
            <Badge variant="secondary" className="text-[10px]">{meetings.length}</Badge>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            {meetings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-5 text-center">
                <Calendar className="mx-auto mb-2 size-5 text-muted-foreground/70" />
                <p className="text-xs font-medium text-foreground">No meetings recorded yet</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Powered by Telnyx meeting bots once connected on the backend. Paste a link above to preview the workflow.
                </p>
              </div>
            ) : (
              <div className="space-y-2 pr-2">
                {meetings.map((m) => (
                  <div key={m.id} className="rounded-xl border border-border bg-white p-3 dark:bg-card">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-foreground">{m.title}</p>
                      <Badge variant="outline" className="shrink-0 text-[10px] text-amber-700 border-amber-200 bg-amber-50">
                        UI only
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">{m.url}</p>
                    <div className="mt-2 flex items-center justify-between text-[10.5px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="size-3 text-blue-600" />
                        {m.autoNotes ? 'Auto-notes on' : 'Transcript only'}
                      </span>
                      <span>Queued {m.createdAt}</span>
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
