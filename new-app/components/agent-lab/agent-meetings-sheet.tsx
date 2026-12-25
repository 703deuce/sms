'use client'

import { useState } from 'react'
import { Calendar, CheckCircle2, Info, Link2, Sparkles, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'

export type QueuedMeeting = {
  id: string
  url: string
  title: string
  autoNotes: boolean
  createdAt: string
}

export function AgentMeetingsSheet({
  open,
  onOpenChange,
  agentName,
  onAskAgentInChat,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentName: string
  onAskAgentInChat?: (text: string) => void
}) {
  const [meetingUrl, setMeetingUrl] = useState('')
  const [title, setTitle] = useState('')
  const [autoNotes, setAutoNotes] = useState(true)
  const [saved, setSaved] = useState<QueuedMeeting[]>([])
  const [error, setError] = useState<string | null>(null)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = meetingUrl.trim()
    if (!trimmed) {
      setError('Paste a Google Meet, Zoom, or Teams link first.')
      return
    }
    setError(null)
    const entry: QueuedMeeting = {
      id: `m-${Date.now()}`,
      url: trimmed,
      title: title.trim() || 'Upcoming meeting',
      autoNotes,
      createdAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    }
    setSaved((prev) => [entry, ...prev])
    setMeetingUrl('')
    setTitle('')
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

        <div className="flex min-h-0 flex-1 flex-col">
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

            <div className="flex items-center justify-between rounded-xl border border-border/80 bg-[#f8fafc] px-3 py-2 dark:bg-muted/30">
              <div className="pr-3">
                <p className="text-xs font-medium text-foreground">Prepare notes &amp; action items</p>
                <p className="text-[11px] text-muted-foreground">Include a summary request if sent to chat</p>
              </div>
              <Switch checked={autoNotes} onCheckedChange={setAutoNotes} aria-label="Prepare notes" />
            </div>

            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="outline" className="h-9 flex-1 text-xs">
                <Calendar className="mr-1.5 size-3.5" />
                Save note
              </Button>
              {onAskAgentInChat ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-9 flex-1 bg-blue-600 text-xs text-white hover:bg-blue-700"
                  onClick={() => {
                    const label = title.trim() || meetingUrl.trim() || 'my upcoming meeting'
                    onAskAgentInChat(`Help me prepare notes and an agenda for ${label}${meetingUrl.trim() ? ` (${meetingUrl.trim()})` : ''}.`)
                    onOpenChange(false)
                  }}
                >
                  <Sparkles className="mr-1.5 size-3.5" />
                  Prep in chat
                </Button>
              ) : null}
            </div>
          </form>

          <ScrollArea className="min-h-0 flex-1 px-5 py-4">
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
                    <p className="mt-1.5 text-[10.5px] text-muted-foreground">Saved {m.createdAt}</p>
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
