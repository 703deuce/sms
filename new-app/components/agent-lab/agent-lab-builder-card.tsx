'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CircleAlert, ExternalLink, Hammer, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Agent <-> Builder hand-off (Tony, Dec 14 2026). The regular agent plans a website / app / store in chat and hands the build to the
 * Builder (`builder start` -> a Builder project). Two surfaces here, both driven by plain text so the chat needs no new event type:
 *  1. BuilderCards: a link to /app/agent-lab/builder?p=<project> in an agent reply becomes a "Building in Builder" card with a live
 *     state (Building / Ready / Stopped) and an Open button that lands in the Builder, where the preview shows live while it builds.
 *  2. BuilderUpdateRow: the message the Builder hands back when its turn ends ("[Builder update · <project> · done|stopped]", queued into
 *     this chat by transovo-builder-handoff). It is agent-to-agent traffic, so it shows as one slim row that opens on click.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const LINK = new RegExp('(?:https?://[^\\s)"\'<>]*?)?/app/agent-lab/builder\\?p=(' + UUID + ')', 'g')
const UPDATE_HEAD = new RegExp('^\\[Builder (update|question) · (' + UUID + ') · (done|stopped|round \\d+)\\]\\s*\\n?')
/** "Building in Builder → <link>" / "Answered the Builder → <link>": the line the agent puts above the link picks the card's wording. */
const ANSWERED = new RegExp('Answered the Builder\\s*(?:→|->)\\s*(?:https?://[^\\s)"\'<>]*?)?/app/agent-lab/builder\\?p=(' + UUID + ')', 'g')

export function answeredProjectIds(text: string): Set<string> {
  return new Set([...text.matchAll(ANSWERED)].map((m) => m[1]))
}

export function builderProjectIds(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(LINK)) if (!out.includes(m[1])) out.push(m[1])
  return out.slice(0, 3)
}

type Project = { id: string; title: string; status: string }
type Preview = { key?: string; name?: string; url?: string | null; status?: string; saved?: number | null }

const builderHref = (id: string) => '/app/agent-lab/builder?p=' + id

function useProject(id: string) {
  const [project, setProject] = useState<Project | null | undefined>(undefined)
  const [previews, setPreviews] = useState<Preview[]>([])
  useEffect(() => {
    let live = true
    let es: EventSource | null = null

    const loadPreviews = async () => {
      try {
        const pr = await fetch('/api/agent-lab/builder/previews?chat=' + encodeURIComponent(id), { cache: 'no-store' })
        const pj = pr.ok ? ((await pr.json()) as { previews?: Preview[] }) : null
        if (live && pj?.previews) setPreviews(pj.previews)
      } catch {
        /* non-fatal */
      }
    }

    const subscribeSse = () => {
      if (!live || typeof EventSource === 'undefined') return
      es?.close()
      const stream = new EventSource('/api/agent-lab/conversations/' + encodeURIComponent(id) + '/live')
      es = stream
      stream.addEventListener('builder', (ev) => {
        if (!live) return
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { kind?: string; previews?: Preview[] }
          if (data.kind === 'previews' && Array.isArray(data.previews)) {
            setPreviews(data.previews)
          }
        } catch {
          /* ignore malformed frame */
        }
      })
      stream.addEventListener('status', (ev) => {
        if (!live) return
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { status?: string }
          const nextStatus = typeof data.status === 'string' ? data.status : ''
          if (nextStatus) {
            setProject((prev) => (prev ? { ...prev, status: nextStatus } : { id, title: 'Builder project', status: nextStatus }))
            if (nextStatus !== 'running' && nextStatus !== 'starting' && nextStatus !== 'queued') {
              void loadPreviews()
              stream.close()
              if (es === stream) es = null
            }
          }
        } catch {
          /* ignore malformed frame */
        }
      })
      stream.onerror = () => {
        if (stream.readyState === EventSource.CLOSED && es === stream) {
          es = null
        }
      }
    }

    const init = async () => {
      let status = ''
      try {
        const r = await fetch('/api/agent-lab/builder/projects', { cache: 'no-store' })
        const j = r.ok ? ((await r.json()) as { projects?: Project[] }) : null
        const p = j?.projects?.find((x) => x.id === id) ?? null
        if (live) setProject(p)
        status = p?.status ?? ''
        if (p && status !== 'running') {
          await loadPreviews()
        }
      } catch {
        if (live) setProject((p) => p ?? null)
      }
      if (live && (status === 'running' || status === '')) {
        subscribeSse()
      }
    }

    void init()
    return () => {
      live = false
      es?.close()
      es = null
    }
  }, [id])
  return { project, previews }
}

function BuilderCard({ id, answered }: { id: string; answered?: boolean }) {
  const { project, previews } = useProject(id)
  const running = project?.status === 'running' || project === undefined
  const stopped = project?.status === 'stopped' || project?.status === 'paused'
  const live = previews.find((p) => p.url)
  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground" data-builder-project={id}>
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Hammer className="size-4" />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <div className="truncate text-sm font-medium">{project?.title || 'Builder project'}</div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {running ? <Loader2 className="size-3 animate-spin" /> : stopped ? <CircleAlert className="size-3 text-warning" /> : <CheckCircle2 className="size-3 text-success" />}
            {answered && running ? 'Answered the Builder · building continues' : answered ? 'Answered the Builder' : running ? 'Building in Builder' : stopped ? 'Stopped in Builder' : 'Built in Builder'}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 max-sm:w-full">
          {live?.url ? (
            <a href={live.url} target="_blank" rel="noopener" className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-muted/60 max-sm:h-11 max-sm:flex-1 max-sm:justify-center max-sm:text-sm">
              Live preview <ExternalLink className="size-3" />
            </a>
          ) : null}
          <a href={builderHref(id)} className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 max-sm:h-11 max-sm:flex-1 max-sm:justify-center max-sm:text-sm">
            Open in Builder <ExternalLink className="size-3" />
          </a>
        </div>
      </div>
    </div>
  )
}

/** Cards for the Builder projects an agent reply links to. */
export function BuilderCards({ text }: { text: string }) {
  const ids = useMemo(() => builderProjectIds(text), [text])
  const answered = useMemo(() => answeredProjectIds(text), [text])
  if (!ids.length) return null
  return (
    <div className="mt-2 flex w-full max-w-full flex-col gap-2">
      {ids.map((id) => <BuilderCard key={id} id={id} answered={answered.has(id)} />)}
    </div>
  )
}

export type BuilderUpdate = { project: string; kind: 'update' | 'question'; state: 'done' | 'stopped' | 'asked'; round?: number; title: string; previews: { name: string; url: string }[]; summary: string }

/** Parses the hand-back message. The trailing "[For you, the agent ...]" note is for the agent, never shown. */
export function parseBuilderUpdate(text: string): BuilderUpdate | null {
  const m = UPDATE_HEAD.exec(text)
  if (!m) return null
  const body = text.slice(m[0].length).replace(/\n*\[For you, the agent[\s\S]*$/, '').trim()
  const title = /^Project: (.+)$/m.exec(body)?.[1]?.trim() || 'Builder project'
  const previews = [...body.matchAll(/^Live preview: (.+?)(?: \(version \d+\))? — (https?:\/\/\S+)$/gm)].map((p) => ({ name: p[1], url: p[2] }))
  const summary = /The Builder's own summary of what it built:\n([\s\S]*)$/.exec(body)?.[1]?.trim() ?? ''
  if (m[1] === 'question') {
    const q = /The Builder asks:\n([\s\S]*)$/.exec(body)?.[1]?.trim() ?? ''
    return { project: m[2], kind: 'question', state: 'asked', round: Number(/\d+/.exec(m[3])?.[0] ?? 1), title, previews: [], summary: q }
  }
  return { project: m[2], kind: 'update', state: m[3] as 'done' | 'stopped', title, previews, summary }
}

export function BuilderUpdateRow({ u, time }: { u: BuilderUpdate; time?: string }) {
  const done = u.state === 'done'
  const asked = u.kind === 'question'
  return (
    <div className="flex justify-center" data-role="handoff" data-builder-update={u.project} data-builder-kind={u.kind}>
      <details open={asked} className="group w-full max-w-[min(46rem,92%)] rounded-card border border-border bg-card/60 text-sm">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground [&::-webkit-details-marker]:hidden">
          <Hammer className="size-3.5 text-primary" />
          <span className="font-medium text-foreground">{asked ? 'The Builder asked a question' + (u.round && u.round > 1 ? ' (round ' + u.round + ')' : '') + ' · ' : done ? 'The Builder finished ' : 'The Builder stopped '}{u.title}</span>
          {asked ? <CircleAlert className="size-3.5 text-primary" /> : done ? <CheckCircle2 className="size-3.5 text-success" /> : <CircleAlert className="size-3.5 text-warning" />}
          <span className="ml-auto">{time ?? ''}</span>
          <span className="text-[10px] group-open:hidden">Show</span>
          <span className="hidden text-[10px] group-open:inline">Hide</span>
        </summary>
        <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
          {u.summary ? <p className={cn('text-xs whitespace-pre-wrap', asked ? 'text-foreground' : 'text-muted-foreground')}>{u.summary}</p> : null}
          {asked ? <p className="text-[11px] text-muted-foreground">Your agent answers this for you and the build carries on.</p> : null}
          <div className="flex flex-wrap gap-2">
            {u.previews.map((p) => (
              <a key={p.url} href={p.url} target="_blank" rel="noopener" className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-muted/60">
                Live preview{u.previews.length > 1 ? ': ' + p.name : ''} <ExternalLink className="size-3" />
              </a>
            ))}
            <a href={builderHref(u.project)} className={cn('flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90')}>
              Open in Builder <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </details>
    </div>
  )
}
