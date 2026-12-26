'use client'

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { ExternalLink, Play, Smartphone, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/** Live previews (Tony t2064u/t2065u): links to /api/agent-lab/preview/<id> in an agent reply become an Open / Try-it-here card.
 *  Since Dec 3 2026 every preview and hosted site also lives at its own https://<slug>.sites.transovo.ai (the gateway serves
 *  /__preview/status there with CORS for transovo.ai). */
const LINK = /(?:https?:\/\/[^\s)"'<>]*?)?\/api\/agent-lab\/preview\/(p[a-z2-7]{20})(?:\/[^\s)"'<>]*)?/g
const SITES_LINK = /https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.sites\.transovo\.ai(?![a-z0-9-]|\.[a-z0-9])/g
export const SITES_DOMAIN = 'sites.transovo.ai'
/** Where a card's links point: a preview id (old path) or a slug on the sites domain. */
export const previewBase = (key: string) => (/^p[a-z2-7]{20}$/.test(key) ? `/api/agent-lab/preview/${key}` : `https://${key}.${SITES_DOMAIN}`)

type Status = { title?: string; kind?: string; status?: string; phone?: string; expo_go?: string }

/**
 * Builder workspace (zero polling / zero redundant requests): the Builder page already knows every preview's kind and
 * status from GET /api/agent-lab/builder/previews and the live-stream `builder` frames, so it provides them here and the
 * cards render from that instead of each firing its own GET /api/agent-lab/preview-status. `null` = not inside the Builder,
 * so cards (Agent Lab chat replies) check readiness once on mount through the same-origin proxy as before.
 */
export type BuilderPreviewStatusMap = Record<string, Status>
export const BuilderPreviewStatusContext = createContext<BuilderPreviewStatusMap | null>(null)

const KIND: Record<string, string> = { server: 'Live app', expo: 'Phone app', static: 'Live site', viewer: 'Viewer' }

export function previewIds(text: string): string[] {
  const out: string[] = []
  const hits: { i: number; k: string }[] = []
  for (const m of text.matchAll(LINK)) hits.push({ i: m.index ?? 0, k: m[1] })
  for (const m of text.matchAll(SITES_LINK)) hits.push({ i: m.index ?? 0, k: m[1] })
  for (const h of hits.sort((a, b) => a.i - b.i)) if (!out.includes(h.k)) out.push(h.k)
  return out.slice(0, 4)
}

export function PreviewCards({ text }: { text: string }) {
  const ids = useMemo(() => previewIds(text), [text])
  if (!ids.length) return null
  return (
    <div className="mt-2 flex w-full max-w-full flex-col gap-2">
      {ids.map((id) => (
        <PreviewCard key={id} id={id} />
      ))}
    </div>
  )
}

function PreviewCard({ id }: { id: string }) {
  const base = previewBase(id)
  const [fetched, setSt] = useState<Status | null>(null)
  const [open, setOpen] = useState(false)
  const known = useContext(BuilderPreviewStatusContext)
  const st = known ? (known[id] ?? { status: 'live' }) : fetched
  useEffect(() => {
    if (known) return
    let live = true
    // Slug previews live on another origin (*.sites.transovo.ai): check readiness through our same-origin API so the
    // browser never makes a cross-origin request that fails CORS. Preview-id bases are already same-origin.
    const statusUrl = base.startsWith('https://')
      ? `/api/agent-lab/preview-status?slug=${encodeURIComponent(id)}`
      : `${base}/__preview/status`
    fetch(statusUrl, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live) setSt(j ?? { status: 'missing' }) })
      .catch(() => { if (live) setSt({ status: 'missing' }) })
    return () => { live = false }
  }, [base, known])
  const phone = st?.kind === 'expo'
  const frameSrc = phone ? `${base}/__preview/phone` : `${base}/`
  const asleep = st?.status === 'sleeping' || st?.status === 'crashed'
  const gone = st?.status === 'missing' || st?.status === 'expired'
  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground" data-preview-id={id}>
      <div className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          {phone ? <Smartphone className="size-4" /> : <Play className="size-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{st?.title || 'Live preview'}</div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={cn('inline-block size-1.5 rounded-full', gone ? 'bg-muted-foreground' : asleep ? 'bg-amber-400' : 'bg-emerald-400')} />
            {gone ? 'No longer live' : `${KIND[st?.kind ?? ''] ?? 'Live preview'}${asleep ? ' · wakes up when you open it' : ''}`}
          </div>
        </div>
        </div>
        {!gone ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <Button variant="custom" type="button" onClick={() => setOpen((o) => !o)} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted/60 sm:h-8 sm:rounded-lg sm:px-2.5 sm:text-xs sm:font-normal">
              {open ? <><X className="size-3.5" /> <span className="sm:sr-only">Close</span></> : 'Try it here'}
            </Button>
            <a href={phone ? `${base}/__preview/phone` : `${base}/`} target="_blank" rel="noopener" className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90 sm:h-8 sm:rounded-lg sm:px-2.5 sm:text-xs">
              Open <ExternalLink className="size-3.5 sm:size-3" />
            </a>
          </div>
        ) : null}
      </div>
      {open && !gone ? (
        <iframe
          src={frameSrc}
          title={st?.title || 'Live preview'}
          className={cn('block w-full border-0 border-t border-border bg-black', phone ? 'h-[min(900px,78dvh)]' : 'h-[min(560px,70dvh)]')}
          allow="fullscreen; autoplay; clipboard-write; gamepad; xr-spatial-tracking"
        />
      ) : null}
    </div>
  )
}
