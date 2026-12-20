'use client'

import { useMemo, useState } from 'react'
import { useDialogDismiss } from '@/components/free-chat/use-dialog-dismiss'
import ReactMarkdown from 'react-markdown'
import { MarkdownTableScroll } from '@/components/free-chat/markdown-table-scroll'
import remarkGfm from 'remark-gfm'
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Printer,
  X,
} from 'lucide-react'
import { parseDelimited } from '@/components/agent-lab/agent-lab-doc-preview'
import { InlineCitationLink, SourceEvidenceProvider } from '@/components/shared/source-evidence'
import type { SourceEvidenceItem } from '@/lib/source-evidence'
import type { CitationMap } from '@/lib/citation-binding'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

export type MessageSegment =
  | { type: 'markdown'; content: string }
  | { type: 'csv'; title: string; filename: string; content: string }
  | { type: 'report'; title: string; content: string }

function sanitizeFilename(raw: string, ext: string): string {
  const base = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  const name = base || 'transovo-export'
  return name.endsWith('.' + ext) ? name : name + '.' + ext
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.csv$/i, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function splitMessageArtifacts(markdown: string): MessageSegment[] {
  const segments: MessageSegment[] = []
  const fenceRegex = new RegExp('```(csv|report|markdown-report)([^\\n]*)\\n([\\s\\S]*?)(?:\\n```|$)', 'gi')
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const start = match.index
    if (start > lastIndex) {
      const before = markdown.slice(lastIndex, start).trim()
      if (before) segments.push({ type: 'markdown', content: before })
    }

    const lang = match[1].toLowerCase()
    const info = (match[2] ?? '').trim()
    let body = (match[3] ?? '').trim()

    if (lang === 'csv') {
      let filenameHint = info.replace(/^title=|filename=/i, '').replace(/^["']|["']$/g, '').trim()
      const lines = body.split(/\r?\n/)
      if (lines[0] && lines[0].trim().startsWith('#')) {
        const comment = lines[0].trim().replace(/^#+\s*/, '').trim()
        if (!filenameHint && comment) filenameHint = comment
        body = lines.slice(1).join('\n').trim()
      }
      const filename = sanitizeFilename(filenameHint || 'data-export', 'csv')
      const title = filenameHint
        ? filenameHint.endsWith('.csv')
          ? titleFromFilename(filenameHint)
          : filenameHint
        : 'CSV Data Export'
      if (body) {
        segments.push({ type: 'csv', title, filename, content: body })
      }
    } else {
      let title = info.replace(/^title=/i, '').replace(/^["']|["']$/g, '').trim()
      if (!title) {
        const headingMatch = body.match(/^#\s+(.{2,140})$/m)
        title = headingMatch ? headingMatch[1].trim() : 'Executive Report'
      }
      if (body) {
        segments.push({ type: 'report', title, content: body })
      }
    }

    lastIndex = fenceRegex.lastIndex
  }

  if (lastIndex < markdown.length) {
    const rest = markdown.slice(lastIndex).trim()
    if (rest) segments.push({ type: 'markdown', content: rest })
  }

  if (segments.length === 0 && markdown.trim()) {
    segments.push({ type: 'markdown', content: markdown })
  }

  return segments
}

export function CsvArtifactCard({
  title,
  filename,
  content,
}: {
  title: string
  filename: string
  content: string
}) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const rows = useMemo(() => parseDelimited(content.replace(/^\uFEFF/, ''), ','), [content])
  const head = rows[0] ?? []
  const body = rows.slice(1)
  const shown = body.slice(0, 100)

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleCopy = () => {
    const done = () => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
    const fallback = () => {
      try {
        const ta = document.createElement('textarea')
        ta.value = content
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
        done()
      } catch {
        // ignore
      }
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(content).then(done).catch(fallback)
    } else {
      fallback()
    }
  }

  return (
    <div
      data-testid="csv-artifact-card"
      className="my-4 overflow-hidden rounded-2xl border border-[#d6e0f0] bg-white shadow-[0_8px_28px_-16px_rgba(11,31,51,0.16)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f8fafd] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0e8a5f]">
            <FileSpreadsheet className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-[#0b1f33]">{title}</span>
              <span className="shrink-0 rounded-full border border-[#0e8a5f]/25 bg-[#e6f7f1] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#0e8a5f]">
                CSV
              </span>
            </div>
            <div className="mt-0.5 text-xs text-[#64748b]">
              {filename} · {body.length} {body.length === 1 ? 'row' : 'rows'} · {head.length}{' '}
              {head.length === 1 ? 'column' : 'columns'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm"
            type="button"
            data-testid="csv-preview-toggle"
            onClick={() => setPreviewOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#0b1f33] transition-colors hover:bg-[#f1f5f9]"
          >
            {previewOpen ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
            {previewOpen ? 'Hide table' : 'Preview table'}
          </Button>
          <Button variant="ghost" size="sm"
            type="button"
            data-testid="csv-download-btn"
            onClick={handleDownload}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1652f0] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#0f3fc4]"
          >
            <Download className="size-3.5" aria-hidden />
            Download .csv
          </Button>
          <Button variant="outline" size="sm"
            type="button"
            onClick={handleCopy}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0b1f33]"
          >
            {copied ? <Check className="size-3.5 text-[#0e8a5f]" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>

      {previewOpen && head.length > 0 && (
        <div className="border-t border-[#e2e8f0]" data-testid="csv-preview-table">
          <div className="max-h-[340px] w-full overflow-auto overscroll-contain">
            <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs leading-snug tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr>
                  {head.map((h, i) => (
                    <th
                      key={i}
                      className={cn(
                        'max-w-[16rem] truncate border-b border-[#e2e8f0] bg-[#f8fafd] px-3 py-2 font-semibold whitespace-nowrap text-[#0b1f33]',
                        i === 0 && 'sticky left-0 z-10 border-r border-[#e2e8f0]',
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, ri) => (
                  <tr key={ri} className="group">
                    {head.map((_, ci) => (
                      <td
                        key={ci}
                        title={r[ci] ?? ''}
                        className={cn(
                          'max-w-[18rem] truncate border-b border-[#edf2f7] px-3 py-1.5 whitespace-nowrap text-[#334155] group-odd:bg-[#f8fafd]/60',
                          ci === 0 && 'sticky left-0 border-r border-[#edf2f7] bg-white font-medium text-[#0b1f33] group-odd:bg-[#f8fafd]',
                        )}
                      >
                        {r[ci] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {body.length > shown.length && (
            <div className="border-t border-[#edf2f7] bg-[#f8fafd] px-3 py-1.5 text-[11px] text-[#64748b]">
              Showing first {shown.length} of {body.length} rows · Download .csv for the complete dataset
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function printReportAsPdf(title: string, containerEl: HTMLElement | null, fallbackMarkdown: string) {
  const win = window.open('', '_blank', 'width=900,height=720')
  if (!win) return
  const bodyHtml = containerEl ? containerEl.innerHTML : '<pre>' + escapeHtml(fallbackMarkdown) + '</pre>'
  const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  const html = [
    '<!doctype html><html><head><meta charset="utf-8" />',
    '<title>' + escapeHtml(title) + ' — Transovo Report</title>',
    '<style>',
    '@page { margin: 18mm 16mm; }',
    'body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif; color: #0b1f33; line-height: 1.65; max-width: 780px; margin: 0 auto; padding: 24px; }',
    '.hdr { border-bottom: 2px solid #1652f0; padding-bottom: 12px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: baseline; }',
    '.brand { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #1652f0; }',
    '.date { font-size: 12px; color: #64748b; }',
    'h1 { font-size: 24px; font-weight: 600; letter-spacing: -0.02em; margin: 0 0 12px; color: #0b1f33; }',
    'h2 { font-size: 17px; font-weight: 600; margin: 22px 0 8px; color: #0b1f33; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }',
    'h3 { font-size: 14px; font-weight: 600; margin: 16px 0 6px; color: #1e293b; }',
    'p { margin: 0 0 10px; font-size: 13.5px; }',
    'ul, ol { margin: 0 0 12px; padding-left: 20px; font-size: 13.5px; }',
    'li { margin-bottom: 4px; }',
    'table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12.5px; }',
    'th, td { border: 1px solid #d6e0f0; padding: 7px 10px; text-align: left; }',
    'th { background: #f8fafd; font-weight: 600; }',
    'a { color: #0f3fc4; text-decoration: none; }',
    'blockquote { border-left: 3px solid #1652f0; margin: 12px 0; padding: 4px 14px; color: #334155; background: #f8fafd; }',
    'code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: #f1f5f9; padding: 1px 4px; border-radius: 4px; }',
    '</style></head><body>',
    '<div class="hdr"><span class="brand">Transovo · Executive Report</span><span class="date">' + escapeHtml(dateStr) + '</span></div>',
    bodyHtml,
    '<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 200); };<\/script>',
    '</body></html>',
  ].join('')
  win.document.open()
  win.document.write(html)
  win.document.close()
}

export function ReportArtifactCard({
  title,
  content,
  sources,
  citations,
}: {
  title: string
  content: string
  sources?: SourceEvidenceItem[]
  citations?: CitationMap
}) {
  const [modalOpen, setModalOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null)
  const modalPanelRef = useDialogDismiss<HTMLDivElement>(modalOpen, () => setModalOpen(false))

  const wordCount = useMemo(() => content.trim().split(/\s+/).filter(Boolean).length, [content])
  const readMins = Math.max(1, Math.round(wordCount / 200))

  const handleCopy = () => {
    navigator.clipboard?.writeText(content).catch(() => {}).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    })
  }

  return (
    <>
      <div
        data-testid="report-artifact-card"
        className="my-4 overflow-hidden rounded-2xl border border-[#d6e0f0] bg-white shadow-[0_8px_28px_-16px_rgba(11,31,51,0.16)]"
      >
        <div
          className="h-1 w-full"
          style={{ background: 'linear-gradient(120deg, #1e3a8a 0%, #2563eb 45%, #38bdf8 80%, #2dd4bf 100%)' }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f8fafd] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#eaf1ff] text-[#1652f0]">
              <FileText className="size-4.5" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-[#0b1f33]">{title}</span>
                <span className="shrink-0 rounded-full border border-[#1652f0]/25 bg-[#eaf1ff] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#0f3fc4]">
                  Report
                </span>
              </div>
              <div className="mt-0.5 text-xs text-[#64748b]">
                {wordCount} words · {readMins} min read · Interactive citations included
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="ghost" size="sm"
              type="button"
              data-testid="report-preview-btn"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1652f0] px-3 text-xs font-medium text-white transition-colors hover:bg-[#0f3fc4]"
            >
              <Eye className="size-3.5" aria-hidden />
              Preview report
            </Button>
            <Button variant="outline" size="sm"
              type="button"
              data-testid="report-pdf-btn"
              onClick={() => {
                if (modalOpen && bodyEl) {
                  printReportAsPdf(title, bodyEl, content)
                } else {
                  setModalOpen(true)
                  setTimeout(() => {
                    const el = document.querySelector('[data-testid="report-modal-body"]') as HTMLElement | null
                    printReportAsPdf(title, el, content)
                  }, 120)
                }
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#0b1f33] transition-colors hover:bg-[#f1f5f9]"
            >
              <Printer className="size-3.5" aria-hidden />
              Download PDF
            </Button>
            <Button variant="outline" size="sm"
              type="button"
              onClick={handleCopy}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0b1f33]"
            >
              {copied ? <Check className="size-3.5 text-[#0e8a5f]" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </Button>
          </div>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-[#0b1f33]/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="report-preview-modal"
          onClick={() => setModalOpen(false)}
        >
          <div
            ref={modalPanelRef}
            tabIndex={-1}
            className="flex h-full w-full max-w-[780px] flex-col bg-white shadow-[-16px_0_48px_-12px_rgba(11,31,51,0.3)] focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="h-1.5 w-full shrink-0"
              style={{ background: 'linear-gradient(120deg, #1e3a8a 0%, #2563eb 40%, #38bdf8 75%, #2dd4bf 100%)' }}
            />
            <div className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] bg-[#f8fafd] px-5 py-3.5">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1652f0]">
                  Transovo · Executive Report
                </div>
                <h2 className="mt-0.5 truncate text-base font-semibold text-[#0b1f33]">{title}</h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => printReportAsPdf(title, bodyEl, content)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1652f0] px-3 text-xs font-medium text-white transition-colors hover:bg-[#0f3fc4]"
                >
                  <Printer className="size-3.5" aria-hidden />
                  Download PDF
                </Button>
                <Button variant="outline" size="sm"
                  type="button"
                  onClick={handleCopy}
                  className="hidden h-8 items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#f1f5f9] sm:inline-flex"
                >
                  {copied ? <Check className="size-3.5 text-[#0e8a5f]" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
                <Button variant="ghost" size="icon-sm"
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close report preview"
                  className="flex size-8 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e2e8f0]/70 hover:text-[#0b1f33]"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-7 sm:px-10">
              <div
                ref={setBodyEl}
                data-testid="report-modal-body"
                className="fc-md mx-auto max-w-[680px] text-[15px] leading-[1.72] text-[#0b1f33]"
              >
                <SourceEvidenceProvider sources={sources} citations={citations}>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      a: ({ href, children }) => (
                        <InlineCitationLink href={href} variant="free-chat">
                          {children}
                        </InlineCitationLink>
                      ),
                      table: ({ children }) => (
                        <MarkdownTableScroll>
                          <table>{children}</table>
                        </MarkdownTableScroll>
                      ),
                    }}
                  >
                    {content}
                  </ReactMarkdown>
                </SourceEvidenceProvider>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
