'use client'

import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'
import { FileText, Loader2 } from 'lucide-react'
import { AgentMarkdown } from '@/components/agent-lab/agent-lab-markdown'

/**
 * Inline previews for files the agent presents (Dec 14 2026, Tony: a PDF report showed "No preview for this file type here").
 * The presented-file cards, the pinned result pane and the Files panel all used to know only video / image / audio, so every
 * document fell through to "no preview", although /api/agent-lab/file already serves PDFs inline as application/pdf.
 * One component decides the preview from the file name:
 *  - PDF: the browser's PDF viewer in an iframe (served inline, application/pdf).
 *  - DOCX/DOC/ODT/RTF, XLSX/XLS/ODS, PPTX/PPT/ODP: converted to PDF by the Rust preview service on the agent server
 *    (/api/agent-lab/file?...&preview=pdf) and shown the same way.
 *  - CSV/TSV: a table.
 *  - HTML: rendered in a sandboxed iframe (no scripts, opaque origin).
 *  - MD/TXT/JSON/SRT/VTT/LOG: plain text.
 */
export type DocPreviewKind = 'pdf' | 'office' | 'csv' | 'html' | 'text'

export function docPreviewKind(name: string): DocPreviewKind | null {
  const ext = (name.split('.').pop() ?? '').toLowerCase()
  if (ext === 'pdf') return 'pdf'
  if (['docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'pptx', 'ppt', 'odp'].includes(ext)) return 'office'
  if (ext === 'csv' || ext === 'tsv') return 'csv'
  if (ext === 'html' || ext === 'htm') return 'html'
  if (['md', 'txt', 'json', 'srt', 'vtt', 'log'].includes(ext)) return 'text'
  return null
}

/** The same file link, asking the server for a PDF rendition (Office documents). */
export function pdfRenditionUrl(url: string): string {
  return url + (url.includes('?') ? '&' : '?') + 'preview=pdf'
}

const MAX_TEXT_BYTES = 2 * 1024 * 1024
const MAX_TABLE_ROWS = 500

/** RFC 4180 style parser: quoted fields, doubled quotes, newlines inside quotes. */
export function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === delim) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''))
}

function useText(url: string, enabled: boolean) {
  const [state, setState] = useState<{ text?: string; error?: string }>({})
  useEffect(() => {
    if (!enabled) return
    let live = true
    setState({})
    fetch(url, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status))
        const buf = await r.arrayBuffer()
        return new TextDecoder().decode(buf.byteLength > MAX_TEXT_BYTES ? buf.slice(0, MAX_TEXT_BYTES) : buf)
      })
      .then((text) => { if (live) setState({ text }) })
      .catch(() => { if (live) setState({ error: 'Could not load this file for preview.' }) })
    return () => { live = false }
  }, [url, enabled])
  return state
}

function Loading() {
  return (
    <div className="flex items-center justify-center gap-2 rounded bg-muted px-3 py-8 text-xs text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" /> Loading preview…
    </div>
  )
}

function Fallback({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border px-3 py-8 text-center">
      <FileText className="size-6 text-muted-foreground" />
      <p className="text-xs text-muted-foreground">{text}</p>
    </div>
  )
}

function CsvTable({ url, name, height }: { url: string; name: string; height: string }) {
  const { text, error } = useText(url, true)
  if (error) return <Fallback text={error} />
  if (text === undefined) return <Loading />
  const rows = parseDelimited(text.replace(/^\uFEFF/, ''), /\.tsv$/i.test(name) ? '\t' : ',')
  if (!rows.length) return <Fallback text="This file is empty." />
  const [head, ...body] = rows
  const shown = body.slice(0, MAX_TABLE_ROWS)
  // Compact sheet look (Dec 14): the box fits the rows (capped at the preview height, no empty gap under a short file),
  // columns size to their content instead of stretching across, rows are one tight line, and the first column stays put.
  const maxH = height.replace(/^h-/, 'max-h-')
  return (
    <div className="w-full overflow-hidden rounded-lg border border-border bg-background" data-preview="csv">
      <div className={`${maxH} w-full overflow-auto overscroll-contain`}>
        <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs leading-tight tabular-nums">
          <thead className="sticky top-0 z-10">
            <tr>
              {head.map((h, i) => (
                <th key={i} className={cn('max-w-[16rem] truncate border-b border-border bg-muted px-2.5 py-1.5 font-semibold whitespace-nowrap', i === 0 && 'sticky left-0 z-10 border-r')}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i} className="group">
                {head.map((_, j) => (
                  <td key={j} title={r[j] ?? ''} className={cn('max-w-[16rem] truncate border-b border-border/50 px-2.5 py-[5px] whitespace-nowrap group-odd:bg-muted/25', j === 0 && 'sticky left-0 border-r bg-background font-medium group-odd:bg-muted')}>{r[j] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground">
        {body.length > shown.length ? `Showing the first ${shown.length} of ${body.length} rows · ${head.length} columns. Download the file for all of them.` : `${body.length} row${body.length === 1 ? '' : 's'} · ${head.length} column${head.length === 1 ? '' : 's'}`}
      </p>
    </div>
  )
}

function TextPreview({ url, name, height }: { url: string; name: string; height: string }) {
  const { text, error } = useText(url, true)
  if (error) return <Fallback text={error} />
  if (text === undefined) return <Loading />
  if (/\.md$/i.test(name)) {
    return (
      <div className={`${height} w-full overflow-auto rounded-lg border border-border bg-background p-4 text-sm`} data-preview="markdown">
        <AgentMarkdown text={text} />
      </div>
    )
  }
  return <pre className={`${height} w-full overflow-auto whitespace-pre-wrap rounded border border-border bg-background p-2 text-xs`} data-preview="text">{text}</pre>
}

function HtmlPreview({ url, title, height }: { url: string; title: string; height: string }) {
  const { text, error } = useText(url, true)
  if (error) return <Fallback text={error} />
  if (text === undefined) return <Loading />
  return <iframe srcDoc={text} sandbox="" title={title} className={`${height} w-full rounded border border-border bg-white`} data-preview="html" />
}

function PdfFrame({ url, title, height, office }: { url: string; title: string; height: string; office: boolean }) {
  const src = (office ? pdfRenditionUrl(url) : url) + '#view=FitH'
  const [state, setState] = useState<'loading' | 'ok' | 'error'>(office ? 'loading' : 'ok')
  useEffect(() => {
    if (!office) return
    let live = true
    setState('loading')
    // The first view of an Office file converts it (a few seconds); check it worked before showing the frame.
    fetch(pdfRenditionUrl(url), { cache: 'no-store' })
      .then((r) => { if (live) setState(r.ok && (r.headers.get('content-type') ?? '').includes('pdf') ? 'ok' : 'error') })
      .catch(() => { if (live) setState('error') })
    return () => { live = false }
  }, [url, office])
  if (state === 'loading') return <Loading />
  if (state === 'error') return <Fallback text="No preview is available for this file. Use Download to open it." />
  return <iframe src={src} title={title} className={`${height} w-full rounded border border-border bg-white`} data-preview={office ? 'office' : 'pdf'} />
}

export function DocPreview({ url, name, title, size = 'chat' }: { url: string; name: string; title?: string; size?: 'chat' | 'pane' | 'panel' }) {
  const kind = docPreviewKind(name)
  const height = size === 'pane' ? 'h-[72vh]' : size === 'panel' ? 'h-64' : 'h-[460px]'
  const t = title || name
  if (kind === 'pdf') return <PdfFrame url={url} title={t} height={height} office={false} />
  if (kind === 'office') return <PdfFrame url={url} title={t} height={height} office />
  if (kind === 'csv') return <CsvTable url={url} name={name} height={height} />
  if (kind === 'html') return <HtmlPreview url={url} title={t} height={height} />
  if (kind === 'text') return <TextPreview url={url} name={name} height={height} />
  return null
}
