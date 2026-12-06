'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { durLong } from '@/lib/calltrack/format'

const SPEEDS = [1, 1.25, 1.5, 2]

export function CallPlayer({ src, duration }: { src: string; duration?: number | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [len, setLen] = useState(duration ?? 0)
  const [speed, setSpeed] = useState(1)
  const [err, setErr] = useState(false)
  useEffect(() => {
    setPlaying(false)
    setT(0)
    setErr(false)
    setLen(duration ?? 0)
  }, [src, duration])
  const toggle = () => {
    const a = ref.current
    if (!a) return
    if (a.paused) void a.play().catch(() => setErr(true))
    else a.pause()
  }
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <audio
        ref={ref}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setLen(e.currentTarget.duration)}
        onError={() => setErr(true)}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause recording' : 'Play recording'}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105 active:scale-95 md:size-9"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
        </button>
        <div className="min-w-0 flex-1">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(len))}
            step={1}
            value={Math.min(Math.round(t), Math.round(len) || 1)}
            aria-label="Seek"
            onChange={(e) => {
              const a = ref.current
              if (a) a.currentTime = Number(e.target.value)
              setT(Number(e.target.value))
            }}
            className="h-1.5 w-full cursor-pointer accent-primary"
          />
          <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular">
            <span>{durLong(Math.round(t))}</span>
            <span>{durLong(Math.round(len))}</span>
          </div>
        </div>
        <button
          type="button"
          aria-label="Back 10 seconds"
          onClick={() => ref.current && (ref.current.currentTime = Math.max(0, ref.current.currentTime - 10))}
          className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:size-8"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          aria-label={`Speed ${speed}x`}
          onClick={() => {
            const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
            setSpeed(n)
            if (ref.current) ref.current.playbackRate = n
          }}
          className="h-11 min-w-11 shrink-0 rounded-md px-2 text-xs font-medium text-muted-foreground tabular hover:bg-muted hover:text-foreground md:h-8"
        >
          {speed}x
        </button>
      </div>
      {err && <p className="mt-2 text-xs text-destructive">The recording could not be loaded.</p>}
    </div>
  )
}
