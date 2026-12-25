'use client'

import { useEffect, useRef, useState } from 'react'
import { AudioLines, Mic, MicOff, PhoneCall, PhoneOff, Send, Sparkles, Volume2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useGptVoices } from '@/components/agent-lab/receptionist/voice-preview'
import { cn } from '@/lib/utils'

type TranscriptTurn = {
  id: string
  speaker: 'you' | 'agent'
  text: string
  at: string
}

const DEFAULT_VOICES = [
  { id: 'alloy', label: 'Alloy' },
  { id: 'ash', label: 'Ash' },
  { id: 'coral', label: 'Coral' },
  { id: 'sage', label: 'Sage' },
  { id: 'verse', label: 'Verse' },
]

export function AgentVoiceCallDialog({
  open,
  onOpenChange,
  agentName,
  onInsertTranscript,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentName: string
  onInsertTranscript: (transcriptText: string) => void
}) {
  const { voices: gptVoices } = useGptVoices()
  const voiceOptions = gptVoices && gptVoices.length > 0 ? gptVoices : DEFAULT_VOICES

  const [selectedVoice, setSelectedVoice] = useState('coral')
  const [callState, setCallState] = useState<'idle' | 'connecting' | 'unavailable' | 'listening'>('idle')
  const [muted, setMuted] = useState(false)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!open) {
      if (timerRef.current) window.clearInterval(timerRef.current)
      timerRef.current = null
      setCallState('idle')
      setElapsedSec(0)
      setStatusMessage(null)
    }
  }, [open])

  const startCall = async () => {
    setCallState('connecting')
    setStatusMessage('Connecting to GPT Live browser voice session…')
    try {
      const res = await fetch('/api/agent-lab/voice/live-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voice: selectedVoice }),
      })
      if (!res.ok) {
        throw new Error(`GPT Live browser voice endpoint is not wired on this server yet (${res.status}).`)
      }
      setCallState('listening')
      setStatusMessage('Live voice connected.')
      setElapsedSec(0)
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000)
    } catch (err) {
      setCallState('unavailable')
      setStatusMessage(
        err instanceof Error
          ? err.message
          : 'GPT Live browser voice session is not wired yet. Backend WebRTC/WebSocket token route (Rust) is needed to connect live audio.',
      )
    }
  }

  const endCall = () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    setCallState('idle')
    setStatusMessage('Call ended.')
  }

  const handleInsertToChat = () => {
    if (!turns.length) return
    const formatted = turns
      .map((t) => `${t.speaker === 'you' ? 'You' : agentName}: ${t.text}`)
      .join('\n')
    onInsertTranscript(`[Voice call transcript]\n${formatted}`)
    onOpenChange(false)
  }

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0')
  const ss = String(elapsedSec % 60).padStart(2, '0')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="agent-voice-call-dialog">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base">
              <span className="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-xs">
                <AudioLines className="size-4" />
              </span>
              Call {agentName}
            </DialogTitle>
            <Badge variant="outline" className="border-blue-200 bg-blue-50/70 text-[10.5px] font-medium text-blue-700">
              GPT Live
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Browser voice session using the GPT Live voice stack. Your back-and-forth transcript drops straight into this chat.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center rounded-2xl border border-slate-200/80 bg-gradient-to-b from-[#f4f8ff] to-white px-4 py-6 text-center dark:border-border dark:from-muted/30 dark:to-card">
          <div
            className={cn(
              'grid size-20 place-items-center rounded-full bg-gradient-to-br from-blue-600 via-blue-500 to-sky-400 text-white shadow-[0_12px_30px_-10px_rgba(37,99,235,0.65)] transition-transform',
              callState === 'listening' && 'animate-pulse scale-105',
            )}
          >
            <Volume2 className="size-8" />
          </div>
          <p className="mt-3 text-sm font-semibold text-foreground">
            {callState === 'listening'
              ? `Connected · ${mm}:${ss}`
              : callState === 'connecting'
                ? 'Connecting…'
                : callState === 'unavailable'
                  ? 'Live voice backend not connected'
                  : `Ready to call ${agentName}`}
          </p>
          {statusMessage ? (
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground" data-testid="voice-call-status">
              {statusMessage}
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Uses the same GPT Live voices as your phone AI agent, in-browser without the phone network.
            </p>
          )}

          <div className="mt-4 flex w-full max-w-xs items-center gap-2">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">Voice</span>
            <Select value={selectedVoice} onValueChange={(v) => v && setSelectedVoice(v)}>
              <SelectTrigger className="h-8 flex-1 bg-white text-xs dark:bg-background">
                <SelectValue placeholder="Choose voice" />
              </SelectTrigger>
              <SelectContent>
                {voiceOptions.map((v) => (
                  <SelectItem key={v.id} value={v.id} className="text-xs">
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            {callState === 'listening' ? (
              <>
                <Button size="sm" variant="outline" className="gap-1.5 rounded-full" onClick={() => setMuted((m) => !m)}>
                  {muted ? <MicOff className="size-3.5 text-destructive" /> : <Mic className="size-3.5" />}
                  {muted ? 'Unmute' : 'Mute'}
                </Button>
                <Button size="sm" variant="destructive" className="gap-1.5 rounded-full px-4" onClick={endCall}>
                  <PhoneOff className="size-3.5" /> End call
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                className="gap-1.5 rounded-full bg-blue-600 px-5 text-white hover:bg-blue-700"
                disabled={callState === 'connecting'}
                onClick={() => void startCall()}
                data-testid="start-voice-call-btn"
              >
                <PhoneCall className="size-3.5" />
                {callState === 'connecting' ? 'Connecting…' : 'Start GPT Live call'}
              </Button>
            )}
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Sparkles className="size-3.5 text-blue-600" />
              Live transcript
            </span>
            <Button
              size="xs"
              variant="outline"
              disabled={turns.length === 0}
              onClick={handleInsertToChat}
              className="gap-1 text-[11px]"
            >
              <Send className="size-3" /> Send to chat
            </Button>
          </div>
          <ScrollArea className="h-28 rounded-xl border border-border/80 bg-muted/20 p-2.5">
            {turns.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Transcript lines will stream here during the call so you can review and drop them into your chat.
              </p>
            ) : (
              <div className="space-y-2">
                {turns.map((t) => (
                  <div key={t.id} className="text-xs">
                    <span className="font-semibold text-foreground">{t.speaker === 'you' ? 'You' : agentName}: </span>
                    <span className="text-muted-foreground">{t.text}</span>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  )
}
