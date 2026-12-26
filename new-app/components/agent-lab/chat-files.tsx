'use client'

import { useState } from 'react'
import { Download, ExternalLink, Paperclip } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DocPreview, docPreviewKind } from '@/components/agent-lab/agent-lab-doc-preview'
import { findWorkspaceFile, workspaceFileUrl } from '@/lib/agent-lab/file-url'
import { splitDisplayedAttachments } from '@/lib/agent-lab/repeat'

import { useChatFiles, type SentAttachment } from '@/components/agent-lab/chat-files-context'


function AttachmentChip({ name, attachment, pending }: { name: string; attachment: SentAttachment | null; pending: boolean }) {
  const [open, setOpen] = useState(false)
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!attachment}
        onClick={() => setOpen(true)}
        aria-label={'Open attachment ' + name}
        title={attachment ? 'Open ' + name : pending ? 'Uploading ' + name : name}
        data-testid="sent-attachment"
        className="mt-2 flex h-auto min-h-8 w-fit max-w-full justify-start gap-1.5 rounded-lg bg-background/80 px-2.5 py-1.5 text-left text-xs text-foreground shadow-none max-md:min-h-11"
      >
        <Paperclip className="size-3.5 shrink-0" />
        <span className="truncate">{name}</span>
      </Button>
      {attachment ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[85dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="truncate pr-8">{name}</DialogTitle>
              <DialogDescription>File attached to your message.</DialogDescription>
            </DialogHeader>
            {open ? (
              ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={attachment.url} alt={name} className="max-h-[60dvh] w-full rounded-lg object-contain" />
              ) : ['mp4', 'm4v', 'mov', 'webm'].includes(ext) ? (
                <video src={attachment.url} controls className="max-h-[60dvh] w-full rounded-lg" />
              ) : ['mp3', 'wav', 'm4a'].includes(ext) ? (
                <audio src={attachment.url} controls className="w-full" />
              ) : docPreviewKind(name) ? (
                <DocPreview url={attachment.url} name={name} size="panel" />
              ) : (
                <p className="rounded-lg bg-muted px-3 py-6 text-center text-sm text-muted-foreground">Download this file to open it.</p>
              )
            ) : null}
            <DialogFooter>
              <Button variant="outline" render={<a href={attachment.url} target="_blank" rel="noopener noreferrer" />} className="max-md:h-11">
                <ExternalLink className="size-3.5" /> Open in new tab
              </Button>
              <Button render={<a href={attachment.downloadUrl} download={name} />} className="max-md:h-11">
                <Download className="size-3.5" /> Download
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

export function UserMessageContent({ text, attachments, pending = false }: { text: string; attachments?: SentAttachment[]; pending?: boolean }) {
  const ctx = useChatFiles()
  const shown = splitDisplayedAttachments(text)
  const names = attachments?.length ? attachments.map((a) => a.name) : shown.files
  if (!names.length) return <>{text}</>
  const body = shown.files.length ? shown.body : text
  return (
    <>
      {body}
      <div className="flex flex-col items-start whitespace-normal">
        {names.map((name, i) => {
          let attachment = attachments?.[i] ?? null
          if (!attachment) {
            const f = findWorkspaceFile(ctx.files, name, true)
            if (f) attachment = { name, url: workspaceFileUrl(f), downloadUrl: workspaceFileUrl(f, true) }
            else if (ctx.conversation && !pending) {
              const q = new URLSearchParams({ conversation: ctx.conversation, file: 'inputs/' + name })
              const url = '/api/agent-lab/files/resolve?' + q.toString()
              attachment = { name, url, downloadUrl: url + '&download=1' }
            }
          }
          return <AttachmentChip key={i + ':' + name} name={name} attachment={attachment} pending={pending} />
        })}
      </div>
    </>
  )
}
