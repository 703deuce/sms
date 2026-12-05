'use client'

/**
 * Item 7: what the agent remembers about this project (its own notes, kept with the memory tool, scope "project"; they reach every
 * turn of this chat). Read-only: the customer asks the agent to change or forget one. Refreshed on open and when a run ends.
 */
import { BookOpen } from 'lucide-react'
import { useEffect, useState } from 'react'

type Note = { id: string; text: string; at?: string | null }

export function ProjectMemory({ chat, running }: { chat: string; running: boolean }) {
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (running) return
    let alive = true
    fetch(`/api/agent-lab/builder/project-memory?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { notes?: Note[]; error?: string }
        if (!r.ok) throw new Error(d.error || `Project notes unavailable (${r.status})`)
        if (alive) { setNotes(d.notes ?? []); setErr(null) }
      })
      .catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [chat, running])
  if (err) return <p className="px-3 pt-3 text-xs text-destructive">{err}</p>
  if (!notes?.length) return null
  return (
    <details className="mx-3 mt-3 rounded-lg border border-border bg-background px-3 py-2 text-xs" data-builder="project-memory">
      <summary className="flex cursor-pointer items-center gap-1.5 font-medium"><BookOpen className="size-3.5" /> What the agent remembers about this project ({notes.length})</summary>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-muted-foreground">
        {notes.map((n) => <li key={n.id}>{n.text}</li>)}
      </ul>
      <p className="pt-1 text-[11px] text-muted-foreground">Ask the agent to change or forget any of these.</p>
    </details>
  )
}
