'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, MonitorOff, MonitorUp, Phone, PhoneOff, Sparkles, Video, VideoOff, Volume2 } from 'lucide-react'
import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type Participant,
  type RemoteTrack,
  type TranscriptionSegment,
} from 'livekit-client'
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
  const [cameraOn, setCameraOn] = useState(false)
  const [screenOn, setScreenOn] = useState(false)
  const [bgWorking, setBgWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])

  const roomRef = useRef<Room | null>(null)
  const audioHostRef = useRef<HTMLDivElement | null>(null)
  const videoHostRef = useRef<HTMLDivElement | null>(null)
  const recentContextRef = useRef(recentContext)
  recentContextRef.current = recentContext

  const clearVideoPreview = useCallback(() => {
    if (videoHostRef.current) videoHostRef.current.innerHTML = ''
  }, [])

  const attachLocalPreview = useCallback((pub: LocalTrackPublication) => {
    const track = pub.track
    if (!track || track.kind !== Track.Kind.Video || !videoHostRef.current) return
    videoHostRef.current.innerHTML = ''
    const el = track.attach() as HTMLVideoElement
    el.muted = true
    el.playsInline = true
    el.autoplay = true
    el.className = 'max-h-48 w-full rounded-lg border border-border bg-black object-contain'
    videoHostRef.current.appendChild(el)
  }, [])

  const cleanup = useCallback(() => {
    const room = roomRef.current
    roomRef.current = null
    if (room) {
      try { void room.disconnect() } catch { /* ignore */ }
    }
    if (audioHostRef.current) audioHostRef.current.innerHTML = ''
    clearVideoPreview()
  }, [clearVideoPreview])

  useEffect(() => {
    if (!open) {
      cleanup()
      setError(null)
      setMuted(false)
      setCameraOn(false)
      setScreenOn(false)
      setBgWorking(false)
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
            recentContext: recentContextRef.current.slice(-12),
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
          throw new Error(data.error || 'Could not start a live session right now.')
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

        room.on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => {
          if (pub.kind === Track.Kind.Video) {
            attachLocalPreview(pub)
            if (pub.source === Track.Source.Camera) setCameraOn(true)
            if (pub.source === Track.Source.ScreenShare) setScreenOn(true)
          }
        })

        room.on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
          if (pub.kind === Track.Kind.Video) {
            if (pub.source === Track.Source.Camera) setCameraOn(false)
            if (pub.source === Track.Source.ScreenShare) setScreenOn(false)
            pub.track?.detach().forEach((el) => el.remove())
            // If another video track is still active, show it; otherwise clear preview
            const remaining = Array.from(room.localParticipant.videoTrackPublications.values()).find((p) => p.track && p !== pub)
            if (remaining) attachLocalPreview(remaining)
            else clearVideoPreview()
          }
        })

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          if (cancelled) return
          const agentTalking = speakers.some((p) => !p.isLocal)
          setStatus(agentTalking ? 'speaking' : 'connected')
        })

        room.on(RoomEvent.DataReceived, (payload: Uint8Array, _participant?: Participant, _kind?: unknown, topic?: string) => {
          if (cancelled || topic !== 'agent-chat-status') return
          try {
            const msg = JSON.parse(new TextDecoder().decode(payload)) as { status?: string; error?: string }
            if (msg.status === 'working') setBgWorking(true)
            else if (msg.status === 'done' || msg.status === 'error') setBgWorking(false)
          } catch { /* ignore */ }
        })

        // Live captions only — back-and-forth stays fast in the live session; longer work delegates in the background to this chat.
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
        setError(e instanceof Error ? e.message : 'Live connection failed.')
        setStatus('error')
      }
    })()

    return () => {
      cancelled = true
      cleanup()
    }
  }, [open, agentName, conversationId, cleanup, attachLocalPreview, clearVideoPreview])

  const toggleMute = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !muted
    await room.localParticipant.setMicrophoneEnabled(!next).catch(() => {})
    setMuted(next)
  }, [muted])

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !cameraOn
    try {
      await room.localParticipant.setCameraEnabled(next)
      setCameraOn(next)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not toggle camera.')
    }
  }, [cameraOn])

  const toggleScreen = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !screenOn
    try {
      await room.localParticipant.setScreenShareEnabled(next)
      setScreenOn(next)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share screen.')
    }
  }, [screenOn])

  const controlsDisabled = status === 'connecting' || status === 'error'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone className="size-4 text-primary" />
            Live with {agentName}
          </DialogTitle>
          <DialogDescription>
            Talk naturally and share your camera or screen. Quick back-and-forth stays instant, while longer tasks run in this same chat.
          </DialogDescription>
        </DialogHeader>

        <div ref={audioHostRef} className="hidden" aria-hidden />

        <div className="flex flex-col items-center gap-4 py-2">
          <div ref={videoHostRef} className={cn('w-full', !(cameraOn || screenOn) && 'hidden')} />

          {!(cameraOn || screenOn) && (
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
          )}

          <div className="flex flex-col items-center gap-1.5">
            <p className="text-sm font-medium">
              {status === 'connecting' && `Connecting to ${agentName}…`}
              {status === 'connected' && (muted ? 'Microphone muted' : 'Live — go ahead and speak')}
              {status === 'speaking' && `${agentName} is speaking…`}
              {status === 'error' && 'Live session unavailable'}
            </p>
            {bgWorking && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                <Sparkles className="size-3 animate-pulse" />
                Working on that in this chat…
              </span>
            )}
          </div>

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

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              type="button"
              variant={muted ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => void toggleMute()}
              disabled={controlsDisabled}
            >
              {muted ? <MicOff className="mr-1.5 size-4" /> : <Mic className="mr-1.5 size-4" />}
              {muted ? 'Unmute' : 'Mute'}
            </Button>
            <Button
              type="button"
              variant={cameraOn ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => void toggleCamera()}
              disabled={controlsDisabled}
            >
              {cameraOn ? <VideoOff className="mr-1.5 size-4" /> : <Video className="mr-1.5 size-4" />}
              {cameraOn ? 'Camera off' : 'Camera'}
            </Button>
            <Button
              type="button"
              variant={screenOn ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => void toggleScreen()}
              disabled={controlsDisabled}
            >
              {screenOn ? <MonitorOff className="mr-1.5 size-4" /> : <MonitorUp className="mr-1.5 size-4" />}
              {screenOn ? 'Stop share' : 'Share screen'}
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={() => onOpenChange(false)}>
              <PhoneOff className="mr-1.5 size-4" />
              End
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
