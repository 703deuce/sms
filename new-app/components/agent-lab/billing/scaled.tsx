"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

/** Renders children at a fixed design width and scales them to fit the container (thumbnails and contact sheets). */
export function Scaled({ children, width = 760, maxHeight, className }: { children: React.ReactNode; width?: number; maxHeight?: number; className?: string }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  const [h, setH] = useState(0)
  useEffect(() => {
    const el = outer.current
    const inn = inner.current
    if (!el || !inn) return
    const measure = () => { setScale(el.clientWidth / width); setH(inn.offsetHeight) }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el); ro.observe(inn)
    return () => ro.disconnect()
  }, [width])
  const height = h * scale
  return (
    <div ref={outer} className={cn("relative w-full overflow-hidden", className)} style={{ height: maxHeight ? Math.min(height, maxHeight) : height || undefined }} aria-hidden>
      <div ref={inner} className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width, transform: `scale(${scale})` }}>{children}</div>
    </div>
  )
}
