'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Download, ExternalLink, FileText, Film } from 'lucide-react'
import { DocPreview, docPreviewKind } from '@/components/agent-lab/agent-lab-doc-preview'

/** One file the agent declared as a deliverable with the stock `present` tool (a `files` item from the harness's
 *  `deliverables/presented` event). The page never reads reply text to find files. */
export type DeliveredFile = { name: string; title: string; description?: string; url: string; downloadUrl: string; kind: 'video' | 'image' | 'audio' | 'other' }

/** In-chat videos are previews: at most 720p. A taller file (a 1080p render the customer asked to download) is never put in
 *  our player; it is offered as a download card instead (John, Dec 4). The player only reads the file's header to find out. */
const MAX_PREVIEW_HEIGHT = 720

export function VideoPlayer({ url, downloadUrl, title, className, inline }: { url: string; downloadUrl: string; title: string; className?: string; inline?: boolean }) {
  const [big, setBig] = useState(false)
  // `inline`: the owner's own viewing surfaces (the chat Files drawer, where the watch-this-task
  // recordings live) always play in place, whatever the capture size — that is what the drawer is
  // for (Deuce, Dec 6). The 720p preview cap above stays for presented deliverable cards.
  if (big && !inline) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-3 text-xs">
        <Film className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">Full-quality video. Download it to watch.</span>
        <Button render={<a href={downloadUrl} />} nativeButton={false} className="flex h-auto items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground shadow-none">
          <Download className="size-3" /> Download
        </Button>
      </div>
    )
  }
  return (
    <video
      src={url}
      title={title}
      controls
      playsInline
      preload="metadata"
      className={className ?? 'max-h-80 w-full rounded bg-black'}
      onLoadedMetadata={(e) => {
        if (e.currentTarget.videoHeight > MAX_PREVIEW_HEIGHT) setBig(true)
      }}
    />
  )
}

function FileCard({ f }: { f: DeliveredFile }) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground" data-file-card={f.name}>
      {f.kind === 'video' ? (
        <VideoPlayer url={f.url} downloadUrl={f.downloadUrl} title={f.title} />
      ) : f.kind === 'image' ? (
        <a href={f.url} target="_blank" rel="noopener">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={f.url} alt={f.title} loading="lazy" className="max-h-80 w-full bg-muted object-contain" />
        </a>
      ) : f.kind === 'audio' ? (
        <audio src={f.url} controls preload="metadata" className="w-full" />
      ) : docPreviewKind(f.name) ? (
        <div className="p-2 pb-0">
          <DocPreview url={f.url} name={f.name} title={f.title} size="chat" />
        </div>
      ) : null}
      {/* Phone: title and description on their own lines, then two full-width 44 px buttons. Desktop: one row. */}
      <div className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
          {f.kind === 'other' && !docPreviewKind(f.name) ? <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground sm:mt-0" /> : null}
          <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-sm font-medium sm:truncate">{f.title}</div>
            {f.description ? <div className="line-clamp-2 text-xs text-muted-foreground sm:truncate">{f.description}</div> : null}
          </div>
        </div>
        <div className="grid grid-flow-col auto-cols-fr gap-2 sm:flex sm:shrink-0">
          {f.kind === 'other' ? (
            <Button variant="outline" render={<a href={f.url} target="_blank" rel="noopener" />} nativeButton={false} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-transparent px-3 text-sm font-medium shadow-none hover:bg-muted/60 sm:h-8 sm:rounded-lg sm:px-2.5 sm:text-xs sm:font-normal">
              Open <ExternalLink className="size-3.5 sm:size-3" />
            </Button>
          ) : null}
          <Button render={<a href={f.downloadUrl} />} nativeButton={false} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground shadow-none sm:h-8 sm:rounded-lg sm:px-2.5 sm:text-xs">
            <Download className="size-3.5 sm:size-3" /> Download
          </Button>
        </div>
      </div>
    </div>
  )
}

export function FileCards({ files }: { files: DeliveredFile[] }) {
  if (!files.length) return null
  return (
    <div className="flex w-full max-w-full flex-col gap-2 md:ml-9 md:max-w-[80%]">
      {files.map((f) => (
        <FileCard key={f.url} f={f} />
      ))}
    </div>
  )
}
