'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Play, Square } from 'lucide-react'
import { rtApi } from '@/lib/agent-lab/receptionist-api'

/**
 * GPT Live voice previews (John, Dec 9): each voice plays one short static sample file. The receptionist service
 * serves it from its voices folder at /v1/voices/<id>/preview and reports has_preview per voice, so a voice whose
 * sample has not been generated yet shows "No preview yet" instead of a button that cannot play. Nothing is
 * generated from here.
 *
 * One shared player for the whole page, so starting one voice stops the one that was playing.
 */
export type GptVoice = { id: string; label: string; gender?: string | null; accent?: string | null; has_preview?: boolean; preview_version?: string | null }

let player: HTMLAudioElement | null = null
let playingId: string | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function stopPreview() {
  if (player) { player.pause(); player.onended = null; player.onerror = null }
  player = null
  playingId = null
  notify()
}

// The service tags each sample with its file version (preview_version); sending it as ?v= means a re-recorded sample
// is fetched fresh instead of replaying a copy the browser kept.
export function previewUrl(id: string, version?: string | null) {
  const v = version ? `?v=${encodeURIComponent(version)}` : ""
  return `/api/agent-lab/receptionist/voices/${encodeURIComponent(id)}/preview${v}`
}

// Voices list load time: every visit (Settings, Greeting, the setup wizard) fetched /voices again (~0.5 s through the
// proxy) and showed "Loading voices…" each time, and the three pages each kept their own copy. One shared list is
// kept for the session and shown at once; it is refreshed in the background so a newly added sample shows up
// (has_preview) without a spinner. Concurrent callers share one request.
let cachedVoices: GptVoice[] | null = null
let inflight: Promise<GptVoice[]> | null = null
function fetchVoices(): Promise<GptVoice[]> {
  if (!inflight) {
    inflight = rtApi<{ items: GptVoice[] }>('voices')
      .then((r) => { cachedVoices = r.items ?? []; return cachedVoices })
      .finally(() => { inflight = null })
  }
  return inflight
}

export function useGptVoices() {
  const [voices, setVoices] = useState<GptVoice[] | null>(cachedVoices)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    fetchVoices()
      .then((v) => { if (live) { setVoices(v); setFailed(false) } })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])
  return { voices, failed }
}

export function PreviewButton({ id, enabled, label, version }: { id: string; enabled: boolean; label?: string; version?: string | null }) {
  const [, setTick] = useState(0)
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    const l = () => setTick((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
      if (playingId === id) stopPreview()
    }
  }, [id])
  if (!enabled) return <span className="text-sm text-muted-foreground" title="The sample for this voice has not been made yet">No preview yet</span>
  const on = playingId === id
  const name = label ?? id
  return (
    <button
      type="button"
      className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-foreground"
      aria-label={on ? `Stop ${name}` : `Play ${name} preview`}
      data-testid="voice-preview"
      onClick={async () => {
        if (on) { stopPreview(); return }
        stopPreview()
        const a = new Audio(previewUrl(id, version))
        player = a
        playingId = id
        a.onended = () => { if (player === a) stopPreview() }
        a.onerror = () => { if (player === a) { stopPreview(); toast.error('Could not play this preview') } }
        setStarting(true)
        notify()
        try {
          await a.play()
        } catch {
          if (player === a) { stopPreview(); toast.error('Could not play this preview') }
        } finally {
          setStarting(false)
        }
      }}
    >
      {on && starting ? <Loader2 className="size-3.5 animate-spin" /> : on ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
    </button>
  )
}
