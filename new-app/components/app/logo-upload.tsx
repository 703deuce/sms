'use client'

import { ImagePlus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * The one logo control (elevation pass, cross-cutting #4): preview,
 * Upload/Replace, Remove — the Billing pattern, shared so no page asks
 * for a pasted URL again (audit W32/B-E4). Storage is the caller's job:
 * pass the current image URL plus upload/clear handlers wired to
 * whichever store owns it (the business profile, once migrated).
 */
export function LogoUpload({
  src,
  onUpload,
  onClear,
  busy,
  label = 'Logo',
}: {
  src?: string | null
  onUpload: (file: File) => void
  onClear?: () => void
  busy?: boolean
  label?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {src ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={src}
          alt={`Current ${label.toLowerCase()}`}
          className="h-12 max-w-40 rounded-md border border-border bg-muted/40 object-contain p-1"
        />
      ) : (
        <div className="flex h-12 w-24 items-center justify-center rounded-md border border-dashed border-border text-meta text-muted-foreground">
          No {label.toLowerCase()}
        </div>
      )}
      <label
        className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-transparent px-4 text-sm font-medium transition-colors hover:bg-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}
      >
        <ImagePlus className="size-4" aria-hidden /> {src ? 'Replace' : 'Upload'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/svg+xml"
          className="sr-only"
          aria-label={`Upload ${label.toLowerCase()}`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onUpload(f)
            e.target.value = ''
          }}
        />
      </label>
      {src && onClear ? (
        <Button variant="ghost" size="sm" className="h-11" onClick={onClear} disabled={busy}>
          <Trash2 className="size-4" aria-hidden /> Remove
        </Button>
      ) : null}
    </div>
  )
}
