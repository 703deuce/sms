'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react'
import { Room, RoomEvent, Track, type RemoteTrack, type TranscriptionSegment, type Participant } from 'livekit-client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

type CallStatus = 'connecting' | 'connected' | 'speaking' | 'error'

type TranscriptTurn = {
  id: string
  speaker: 'you' | 'agent'
  text: string
}

export function AgentVoiceCallDialog({
  open,
  onOpenChange,
  agentName,
  conversationId,
  recentContext = [],
  onSendToChat,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agentName: string
  conversationId?: string | null
  recentContext?: Array<{ role: string; text: string }>
  latestAgentReply?: string | null
  onSendToChat?: (transcript: string) => void | Promise<void>
}) {
  const [status, setStatus] = useState<CallStatus>('connecting')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])

  const roomRef = useRef<Room | null>(null)
  const audioHostRef = useRef<HTMLDivElement | null>(null)
  const seenSegmentsRef = useRef<Set<string>>(new Set())
  const onSendRef = useRef(onSendToChat)
  onSendRef.current = onSendToChat
  const recentContextRef = useRef(recentContext)
  recentContextRef.current = recentContext

  const cleanup = useCallback(() => {
    const room = roomRef.current
    roomRef.current = null
    if (room) {
      try { void room.disconnect() } catch { /* ignore */ }
    }
    if (audioHostRef.current) {
      audioHostRef.current.innerHTML = ''
    }
    seenSegmentsRef.current.clear()
  }, [])

  useEffect(() => {
    if (!open) {
      cleanup()
      setError(null)
      setMuted(false)
      setTurns([])
      setStatus('connecting')
      return
    }

    let cancelled = false
    setStatus('connecting')
    setError(null)

    void (async () => {
      try {
        const res = await fetch('/api/agent-lab/voice/live-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            agentName,
            recentContext: recentContextRef.current.slice(-8),
          }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean
          error?: string
          url?: string
          token?: string
          livekit?: { url?: string; token?: string; room?: string }
        }
        if (cancelled) return
        // The gateway on 6100 returns url and token at the top level. Accept the nested livekit shape too.
        const livekitUrl = data.livekit?.url || data.url
        const livekitToken = data.livekit?.token || data.token
        if (!res.ok || !data.ok || !livekitUrl || !livekitToken) {
          throw new Error(data.error || 'Could not start a live voice session right now.')
        }

        const room = new Room({ adaptiveStream: true, dynacast: true })
        roomRef.current = room

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Audio && audioHostRef.current) {
            const el = track.attach()
            el.autoplay = true
            audioHostRef.current.appendChild(el)
          }
        })

        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach().forEach((el) => el.remove())
        })

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          if (cancelled) return
          const agentTalking = speakers.some((p) => !p.isLocal)
          setStatus(agentTalking ? 'speaking' : 'connected')
        })

        room.on(RoomEvent.TranscriptionReceived, (segments: TranscriptionSegment[], participant?: Participant) => {
          if (cancelled) return
          const isYou = !!participant?.isLocal
          for (const seg of segments) {
            const text = seg.text?.trim()
            if (!text) continue
            const id = seg.id || `${isYou ? 'u' : 'a'}-${Date.now()}`
            setTurns((prev) => {
              const idx = prev.findIndex((t) => t.id === id)
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = { id, speaker: isYou ? 'you' : 'agent', text }
                return next
              }
              return [...prev, { id, speaker: isYou ? 'you' : 'agent', text }]
            })
            if (seg.final && isYou && !seenSegmentsRef.current.has(id)) {
              seenSegmentsRef.current.add(id)
              if (onSendRef.current) void onSendRef.current(text)
            }
          }
        })

        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) setStatus('error')
        })

        await room.connect(livekitUrl, livekitToken)
        if (cancelled) {
          void room.disconnect()
          return
        }
        await room.localParticipant.setMicrophoneEnabled(true)
        setStatus('connected')
      } catch (e) {
        if (cancelled) return
        setError(e instanceof Error ? e.message : 'Live voice connection failed.')
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
      cleanup()
    }
  }, [open, agentName, conversationId, cleanup])

  const toggleMute = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !muted
    await room.localParticipant.setMicrophoneEnabled(!next).catch(() => {})
    setMuted(next)
  }, [muted])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone className="size-4 text-primary" />
            Live voice with {agentName}
          </DialogTitle>
          <DialogDescription>
            Start talking as soon as it connects. Your chat context is loaded and your spoken requests continue in this chat.
          </DialogDescription>
        </DialogHeader>

        <div ref={audioHostRef} className="hidden" aria-hidden />

        <div className="flex flex-col items-center gap-4 py-3">
          <div
            className={cn(
              'grid size-20 place-items-center rounded-full border-2 transition-colors',
              status === 'speaking'
                ? 'border-primary bg-primary/15 text-primary'
                : status === 'connected'
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : status === 'error'
                    ? 'border-destructive/60 bg-destructive/10 text-destructive'
                    : 'border-border bg-muted text-muted-foreground',
            )}
          >
            {status === 'connecting' ? (
              <Loader2 className="size-7 animate-spin" />
            ) : status === 'speaking' ? (
              <Volume2 className="size-7 animate-pulse" />
            ) : (
              <Mic className="size-7" />
            )}
          </div>

          <p className="text-sm font-medium">
            {status === 'connecting' && `Connecting to ${agentName}…`}
            {status === 'connected' && (muted ? 'Microphone muted' : 'Live — go ahead and speak')}
            {status === 'speaking' && `${agentName} is speaking…`}
            {status === 'error' && 'Voice session unavailable'}
          </p>

          {error && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive">
              {error}
            </p>
          )}

          {turns.length > 0 && (
            <div className="max-h-44 w-full space-y-2 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-xs">
              {turns.map((t) => (
                <div key={t.id} className={t.speaker === 'you' ? 'text-right' : 'text-left'}>
                  <span className="font-medium text-muted-foreground">{t.speaker === 'you' ? 'You' : agentName}: </span>
                  <span className="text-foreground">{t.text}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <Button
              type="button"
              variant={muted ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => void toggleMute()}
              disabled={status === 'connecting' || status === 'error'}
            >
              {muted ? <MicOff className="mr-1.5 size-4" /> : <Mic className="mr-1.5 size-4" />}
              {muted ? 'Unmute' : 'Mute'}
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={() => onOpenChange(false)}>
              <PhoneOff className="mr-1.5 size-4" />
              End call
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
