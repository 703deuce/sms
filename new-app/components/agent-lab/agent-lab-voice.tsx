'use client'

import { useSyncExternalStore } from 'react'
import { Loader2, Square, Volume2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/**
 * Read one chat bubble aloud (Kokoro, voice af_heart, on the agent server via /api/agent-lab/voice/speak).
 * One bubble plays at a time. Audio is fetched in parts (first part short, so it starts fast; the next part loads while one
 * plays) and kept for the page's lifetime, so pressing play again is instant. The server also caches each part.
 */

type Phase = 'idle' | 'loading' | 'playing' | 'error'
type SpeechState = { key: string | null; phase: Phase; error?: string }

let state: SpeechState = { key: null, phase: 'idle' }
const subs = new Set<() => void>()
function setState(next: SpeechState) {
  state = next
  for (const f of subs) f()
}
function subscribe(f: () => void) {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

type Part = { blob: Blob; parts: number }
const cache = new Map<string, Map<number, Promise<Part>>>()

function fetchPart(text: string, i: number): Promise<Part> {
  let parts = cache.get(text)
  if (!parts) {
    parts = new Map()
    cache.set(text, parts)
  }
  let p = parts.get(i)
  if (!p) {
    p = fetch('/api/agent-lab/voice/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, part: i }),
    }).then(async (res) => {
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? `Could not read this message aloud (${res.status})`)
      }
      return { blob: await res.blob(), parts: Number(res.headers.get('X-Parts')) || 1 }
    })
    const own = parts
    p.catch(() => own.delete(i))
    parts.set(i, p)
  }
  return p
}

let audio: HTMLAudioElement | null = null
let run = 0
let silentUrl: string | null = null

/** A tiny silent WAV, played inside the click so Safari lets the same element play the real audio after the fetch. */
function silent(): string {
  if (silentUrl) return silentUrl
  const rate = 8000
  const n = 400
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true)
  silentUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
  return silentUrl
}

function stop() {
  run += 1
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
  }
  setState({ key: null, phase: 'idle' })
}

async function play(key: string, text: string) {
  stop()
  const mine = run
  if (!audio) audio = new Audio()
  const el = audio
  el.src = silent()
  el.play().catch(() => {})
  setState({ key, phase: 'loading' })
  try {
    let parts = 1
    for (let i = 0; i < parts; i++) {
      const part = await fetchPart(text, i)
      if (mine !== run) return
      parts = part.parts
      if (i + 1 < parts) fetchPart(text, i + 1).catch(() => {})
      const url = URL.createObjectURL(part.blob)
      try {
        await new Promise<void>((resolve, reject) => {
          el.onended = () => resolve()
          el.onpause = () => {
            if (mine !== run) resolve()
          }
          el.onerror = () => (mine !== run ? resolve() : reject(new Error('This browser could not play the audio')))
          el.src = url
          setState({ key, phase: 'playing' })
          el.play().catch((e) => (mine !== run ? resolve() : reject(e instanceof Error ? e : new Error(String(e)))))
        })
      } finally {
        URL.revokeObjectURL(url)
      }
      if (mine !== run) return
    }
    setState({ key: null, phase: 'idle' })
  } catch (e) {
    if (mine === run) setState({ key, phase: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

/** The speaker button under a chat bubble. `text` is what the bubble shows; the server strips markdown, links and code. */
export function ReadAloudButton({ id, text, className }: { id: string; text: string; className?: string }) {
  const s = useSyncExternalStore(subscribe, () => state, () => state)
  if (!text.trim()) return null
  const mineNow = s.key === id
  const phase: Phase = mineNow ? s.phase : 'idle'
  const busy = phase === 'loading' || phase === 'playing'
  const label = busy ? 'Stop reading aloud' : 'Read aloud'
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Button
        variant="ghost"
        type="button"
        aria-label={label}
        title={phase === 'error' ? s.error : label}
        onClick={() => (busy ? stop() : void play(id, text))}
        className={cn("inline-flex size-11 items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground shadow-none transition hover:bg-muted hover:text-foreground md:size-6", !busy && "lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100")}
      >
        {phase === 'loading' ? <Loader2 className="size-5 animate-spin md:size-3" /> : phase === 'playing' ? <Square className="size-5 md:size-3" /> : <Volume2 className="size-5 md:size-3" />}
      </Button>
      {phase === 'error' ? <span className="text-[10px] text-destructive">{s.error}</span> : null}
    </span>
  )
}
