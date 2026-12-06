'use client'

import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

export type OrbState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking'

/**
 * The page's single signature motion and single Harbor gradient (DESIGN-RULES S2, S8).
 * Canvas sphere: 4s breath at idle, expands with mic RMS while listening, ripples with
 * agent audio while speaking, slow swirl while thinking. Reduced motion: still wash.
 */
export function VoiceOrb({
  state,
  level = 0,
  className,
}: {
  state: OrbState
  /** 0–1 combined level from mic and/or remote audio */
  level?: number
  className?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef(state)
  const levelRef = useRef(level)
  stateRef.current = state
  levelRef.current = Math.max(0, Math.min(1, level))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let running = true
    const start = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const size = canvas.clientWidth
      canvas.width = Math.round(size * dpr)
      canvas.height = Math.round(size * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = (now: number) => {
      if (!running) return
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      const t = (now - start) / 1000
      const st = stateRef.current
      const lvl = levelRef.current
      ctx.clearRect(0, 0, w, h)

      const breath = reduce ? 0 : Math.sin((t * Math.PI * 2) / 4) * 0.04
      const speak = st === 'speaking' ? 0.08 + lvl * 0.22 : 0
      const listen = st === 'listening' ? 0.05 + lvl * 0.28 : 0
      const think = st === 'thinking' ? 0.03 : 0
      const connect = st === 'connecting' ? 0.02 + (0.5 + 0.5 * Math.sin(t * 3)) * 0.04 : 0
      const scale = 1 + breath + speak + listen + think + connect
      const cx = w / 2
      const cy = h / 2
      const r = (Math.min(w, h) * 0.36) * scale

      // Soft bloom
      const bloom = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.85)
      bloom.addColorStop(0, 'rgba(45, 212, 191, 0.28)')
      bloom.addColorStop(0.35, 'rgba(56, 189, 248, 0.16)')
      bloom.addColorStop(0.7, 'rgba(37, 99, 235, 0.07)')
      bloom.addColorStop(1, 'rgba(30, 58, 138, 0)')
      ctx.fillStyle = bloom
      ctx.beginPath()
      ctx.arc(cx, cy, r * 1.85, 0, Math.PI * 2)
      ctx.fill()

      // Harbor sphere
      const spin = reduce ? 0 : (st === 'thinking' ? t * 0.45 : t * 0.12)
      const gx = cx + Math.cos(spin) * r * 0.25
      const gy = cy - Math.sin(spin * 0.85) * r * 0.28
      const ball = ctx.createRadialGradient(gx, gy, r * 0.05, cx, cy, r)
      ball.addColorStop(0, '#a7f3d0')
      ball.addColorStop(0.18, '#2dd4bf')
      ball.addColorStop(0.42, '#38bdf8')
      ball.addColorStop(0.7, '#2563eb')
      ball.addColorStop(1, '#1e3a8a')
      ctx.fillStyle = ball
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()

      // Specular highlight
      const hi = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.32, 0, cx - r * 0.2, cy - r * 0.28, r * 0.7)
      hi.addColorStop(0, 'rgba(255,255,255,0.85)')
      hi.addColorStop(0.25, 'rgba(167, 243, 208, 0.35)')
      hi.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = hi
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()

      if (!reduce && (st === 'speaking' || st === 'listening')) {
        const rings = 3
        for (let i = 0; i < rings; i++) {
          const phase = (t * (st === 'speaking' ? 1.1 : 0.85) + i / rings) % 1
          const rr = r * (1.05 + phase * (0.45 + lvl * 0.35))
          const a = (1 - phase) * (0.18 + lvl * 0.25)
          ctx.strokeStyle = st === 'speaking' ? `rgba(45, 212, 191, ${a})` : `rgba(37, 99, 235, ${a})`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(cx, cy, rr, 0, Math.PI * 2)
          ctx.stroke()
        }
      }

      if (!reduce) raf = requestAnimationFrame(draw)
    }

    if (reduce) draw(start)
    else raf = requestAnimationFrame(draw)
    return () => {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const label: Record<OrbState, string> = {
    idle: 'Idle',
    connecting: 'Connecting',
    listening: 'Listening',
    thinking: 'Thinking',
    speaking: 'Speaking',
  }

  return (
    <div className={cn('relative mx-auto aspect-square w-[min(100%,22rem)]', className)}>
      <canvas ref={canvasRef} className="size-full" aria-hidden />
      <span className="sr-only">{label[state]}</span>
    </div>
  )
}
