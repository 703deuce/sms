'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

type CallStatus = 'connecting' | 'listening' | 'processing' | 'speaking' | 'error'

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
  latestAgentReply,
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
  const [recording, setRecording] = useState(false)

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const livekitRoomRef = useRef<{ disconnect?: () => void } | null>(null)
  const lastSpokenRef = useRef<string | null>(latestAgentReply ?? null)
  const waitingReplyRef = useRef(false)

  const cleanup = useCallback(() => {
    waitingReplyRef.current = false
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop() } catch { /* ignore */ }
    }
    recorderRef.current = null
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (livekitRoomRef.current?.disconnect) {
      try { livekitRoomRef.current.disconnect() } catch { /* ignore */ }
      livekitRoomRef.current = null
    }
    setRecording(false)
  }, [])

  const speakText = useCallback(async (text: string) => {
    const clean = text.trim()
    if (!clean) return
    setStatus('speaking')
    try {
      const res = await fetch('/api/agent-lab/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean.slice(0, 2000), part: 0 }),
      })
      if (!res.ok) {
        setStatus('listening')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current = audio
      audio.onended = () => {
        URL.revokeObjectURL(url)
        setStatus('listening')
      }
      audio.onerror = () => {
        URL.revokeObjectURL(url)
        setStatus('listening')
      }
      await audio.play().catch(() => setStatus('listening'))
    } catch {
      setStatus('listening')
    }
  }, [])

  // When a new agent reply arrives in chat while the call is open, speak it aloud!
  useEffect(() => {
    if (!open || !latestAgentReply) return
    if (latestAgentReply === lastSpokenRef.current) return
    lastSpokenRef.current = latestAgentReply
    if (!waitingReplyRef.current) return
    waitingReplyRef.current = false
    setTurns((prev) => [...prev, { id: `a-${Date.now()}`, speaker: 'agent', text: latestAgentReply }])
    void speakText(latestAgentReply)
  }, [open, latestAgentReply, speakText])

  const startListeningSegment = useCallback(() => {
    const stream = streamRef.current
    if (!stream || muted) return
    chunksRef.current = []
    try {
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : ''
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      recorderRef.current = rec
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      rec.onstop = async () => {
        setRecording(false)
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' })
        chunksRef.current = []
        if (blob.size < 400) {
          setStatus('listening')
          return
        }
        setStatus('processing')
        try {
          const res = await fetch('/api/agent-lab/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': blob.type || 'audio/webm' },
            body: blob,
          })
          const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
          const spoken = (data.text || '').trim()
          if (!res.ok || !spoken) {
            setStatus('listening')
            return
          }
          setTurns((prev) => [...prev, { id: `u-${Date.now()}`, speaker: 'you', text: spoken }])
          waitingReplyRef.current = true
          if (onSendToChat) {
            await onSendToChat(spoken)
          }
        } catch {
          setStatus('listening')
        }
      }
      rec.start()
      setRecording(true)
      setStatus('listening')
    } catch {
      setError('Could not start microphone recording.')
      setStatus('error')
    }
  }, [muted, onSendToChat])

  const finishSpeakingTurn = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop()
    }
  }, [])

  // Auto-start immediately when opened — no extra start click, no voice picker!
  useEffect(() => {
    if (!open) {
      cleanup()
      setError(null)
      setTurns([])
      return
    }
    let cancelled = false
    lastSpokenRef.current = latestAgentReply ?? null
    setStatus('connecting')
    setError(null)

    ;(async () => {
      try {
        const res = await fetch('/api/agent-lab/voice/live-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId,
            agentName,
            recentContext: recentContext.slice(-8),
          }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean
          mode?: string
          livekit?: { url: string; token: string; room: string } | null
          error?: string
        }
        if (cancelled) return
        if (!res.ok) throw new Error(data.error || 'Could not start voice session')

        // Request microphone immediately so the user can start talking right away
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop())
            return
          }
          streamRef.current = stream
        }

        // If LiveKit credentials were issued by the voice backend, connect the room
        if (data.livekit?.url && data.livekit?.token) {
          try {
            const lk = await import('livekit-client')
            const room = new lk.Room()
            await room.connect(data.livekit.url, data.livekit.token)
            await room.localParticipant.setMicrophoneEnabled(true)
            livekitRoomRef.current = room
          } catch {
            /* fall back seamlessly to chat-bound voice capture */
          }
        }

        if (!cancelled) {
          setStatus('listening')
          if (streamRef.current) startListeningSegment()
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Microphone access is required for live voice.')
          setStatus('error')
        }
      }
    })()

    return () => {
      cancelled = true
      cleanup()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    streamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !next })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) cleanup(); onOpenChange(next) }}>
      <DialogContent className="sm:max-w-md" data-testid="agent-voice-call-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Phone className="size-4 text-blue-600" />
            Voice with {agentName}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Connected to this chat&apos;s context. Anything you ask continues right in the conversation.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200/80 bg-[#f8fafc] px-4 py-6 text-center dark:border-border dark:bg-muted/30">
            <div
              className={cn(
                'flex size-16 items-center justify-center rounded-full border transition-all',
                status === 'listening'
                  ? 'border-blue-300 bg-blue-600 text-white shadow-[0_0_0_8px_rgba(37,99,235,0.12)]'
                  : status === 'speaking'
                    ? 'border-emerald-300 bg-emerald-600 text-white shadow-[0_0_0_8px_rgba(16,185,129,0.14)]'
                    : 'border-slate-200 bg-white text-blue-600',
              )}
            >
              {status === 'connecting' || status === 'processing' ? (
                <Loader2 className="size-7 animate-spin" />
              ) : status === 'speaking' ? (
                <Volume2 className="size-7" />
              ) : (
                <Mic className="size-7" />
              )}
            </div>

            <div>
              <p className="text-sm font-semibold text-foreground">
                {status === 'connecting'
                  ? 'Connecting voice…'
                  : status === 'listening'
                    ? muted
                      ? 'Microphone muted'
                      : recording
                        ? 'Listening — speak now'
                        : 'Ready to listen'
                    : status === 'processing'
                      ? `Sending to ${agentName}…`
                      : status === 'speaking'
                        ? `${agentName} is speaking…`
                        : 'Voice unavailable'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {status === 'listening' && recording
                  ? 'Tap "Send turn" when you finish speaking.'
                  : status === 'speaking'
                    ? 'Reply is also posted in your chat thread.'
                    : 'Uses the messages already in this conversation.'}
              </p>
            </div>

            {error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">{error}</p>
            ) : null}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button size="sm" variant="outline" className="h-9 rounded-full px-3.5 text-xs" onClick={toggleMute} disabled={status === 'connecting'}>
                {muted ? <MicOff className="mr-1.5 size-3.5" /> : <Mic className="mr-1.5 size-3.5" />}
                {muted ? 'Unmute' : 'Mute'}
              </Button>
              {recording ? (
                <Button size="sm" className="h-9 rounded-full bg-blue-600 px-4 text-xs text-white hover:bg-blue-700" onClick={finishSpeakingTurn}>
                  Send turn
                </Button>
              ) : status === 'listening' ? (
                <Button size="sm" className="h-9 rounded-full bg-blue-600 px-4 text-xs text-white hover:bg-blue-700" onClick={startListeningSegment}>
                  <Mic className="mr-1.5 size-3.5" />
                  Speak
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="destructive"
                className="h-9 rounded-full px-4 text-xs"
                onClick={() => {
                  cleanup()
                  onOpenChange(false)
                }}
              >
                <PhoneOff className="mr-1.5 size-3.5" />
                End
              </Button>
            </div>
          </div>

          {turns.length > 0 ? (
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-border/70 bg-white p-2.5 text-xs dark:bg-card">
              {turns.map((t) => (
                <div key={t.id} className="leading-relaxed">
                  <span className="font-semibold text-foreground">{t.speaker === 'you' ? 'You' : agentName}: </span>
                  <span className="text-muted-foreground">{t.text}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
