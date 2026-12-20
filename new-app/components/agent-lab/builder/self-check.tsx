'use client'

/**
 * Item 12 (Cursor's visible browser check, optional): with Self-check on, each message tells the agent (hidden context note) to
 * click through the change in the customer's own live preview with its browser tools and save a screenshot of each check; the
 * screenshots show here under the reply. Refetched when the agent's turn ends (the stream's status) and on open, never on a timer.
 */
import { ScanEye } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type Shot = { path: string; name: string; at: number; bytes: number }

/** "03-phone-menu-open.png" -> "Phone menu open" (pure, tested). */
export function shotCaption(name: string): string {
  const base = name.replace(/\.[a-z]+$/i, '').replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim()
  return base ? base[0].toUpperCase() + base.slice(1) : 'Screenshot'
}

/** The shots of the latest check: taken after `since` (the customer's last message), oldest first by name. */
export function latestShots(shots: Shot[], since: number): Shot[] {
  return shots.filter((s) => s.at * 1000 >= since).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

export function useSelfCheckSetting(chat: string): [boolean, (on: boolean) => void] {
  const key = `agentlab.builder.selfcheck.${chat}`
  const [on, setOn] = useState(false)
  useEffect(() => {
    try {
      setOn(localStorage.getItem(key) === '1')
    } catch {
      /* optional */
    }
  }, [key])
  const set = useCallback((v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(key, v ? '1' : '0')
    } catch {
      /* optional */
    }
  }, [key])
  return [on, set]
}

export function SelfCheckToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      role="switch"
      aria-checked={on}
      aria-label="Self-check"
      title={on ? 'Self-check is on: the agent clicks through each change in your preview and shows you screenshots' : 'Turn on Self-check: watch the agent click through each change in your preview'}
      onClick={() => set(!on)}
      className={cn('max-md:size-11', on && 'bg-primary/10 text-primary')}
      data-builder-selfcheck={on ? 'on' : 'off'}
    >
      <ScanEye className="size-4" />
    </Button>
  )
}

export function SelfCheckShots({ chat, running, since }: { chat: string; running: boolean; since: number }) {
  const [shots, setShots] = useState<Shot[]>([])
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (running) return
    let live = true
    fetch(`/api/agent-lab/builder/selfcheck?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { shots?: Shot[]; error?: string }
        if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`)
        if (live) {
          setShots(d.shots ?? [])
          setErr(null)
        }
      })
      .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [chat, running])
  const list = latestShots(shots, since)
  if (err) return <p className="ml-9 text-xs text-destructive">Self-check screenshots: {err}</p>
  if (!list.length) return null
  return (
    <div className="ml-9 rounded-xl border border-border bg-background p-2" data-builder="selfcheck">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <ScanEye className="size-3.5" /> Self-check · {list.length} screenshot{list.length === 1 ? '' : 's'}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {list.map((s) => {
          const src = `/api/agent-lab/file?path=${encodeURIComponent(s.path)}`
          return (
            <a key={s.name} href={src} target="_blank" rel="noreferrer" className="w-40 shrink-0" data-selfcheck-shot={s.name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={shotCaption(s.name)} loading="lazy" className="h-28 w-40 rounded-md border border-border object-cover object-top" />
              <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{shotCaption(s.name)}</span>
            </a>
          )
        })}
      </div>
    </div>
  )
}
