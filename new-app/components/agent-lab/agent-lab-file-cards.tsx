'use client'

import { useState } from 'react'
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
        <a className="flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 font-medium text-primary-foreground" href={downloadUrl}>
          <Download className="size-3" /> Download
        </a>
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
      <div className="flex items-center gap-3 px-3 py-2.5">
        {f.kind === 'other' && !docPreviewKind(f.name) ? <FileText className="size-4 shrink-0 text-muted-foreground" /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{f.title}</div>
          {f.description ? <div className="truncate text-xs text-muted-foreground">{f.description}</div> : null}
        </div>
        {f.kind === 'other' ? (
          <a href={f.url} target="_blank" rel="noopener" className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-muted/60">
            Open <ExternalLink className="size-3" />
          </a>
        ) : null}
        <a href={f.downloadUrl} className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">
          <Download className="size-3" /> Download
        </a>
      </div>
    </div>
  )
}

export function FileCards({ files }: { files: DeliveredFile[] }) {
  if (!files.length) return null
  return (
    <div className="ml-9 flex max-w-[80%] flex-col gap-2">
      {files.map((f) => (
        <FileCard key={f.url} f={f} />
      ))}
    </div>
  )
}
