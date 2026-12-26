'use client'

import { useRef, type ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import { CopyAction } from '@/components/agent-lab/copy-action'
import { useChatFiles } from '@/components/agent-lab/chat-files-context'
import { parseWorkspaceFileRef, resolveWorkspaceFileLink } from '@/lib/agent-lab/file-url'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { cn } from '@/lib/utils'
import { InlineCitationLink, SourceEvidenceProvider } from '@/components/shared/source-evidence'
import { enforceStrictVerifiedCitations, type SourceEvidenceItem } from '@/lib/source-evidence'
import './agent-lab-markdown.css'

function MarkdownCodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} className="group/code relative">
      <pre>{children}</pre>
      <CopyAction
        label="Copy code"
        text={() => { const t = ref.current?.querySelector('pre')?.textContent ?? ''; return t.endsWith('\n') ? t.slice(0, -1) : t }}
        className="absolute top-1.5 right-1.5 bg-slate-800/90 text-slate-100 hover:bg-slate-700 hover:text-white dark:hover:bg-slate-700"
      />
    </div>
  )
}

function MarkdownLink({ href, children }: { href?: string; children?: ReactNode }) {
  const files = useChatFiles()
  const resolved = resolveWorkspaceFileLink(href, { ...files, origin: typeof window !== 'undefined' ? window.location.origin : undefined })
  if (resolved) {
    return <a href={resolved} target="_blank" rel="noopener noreferrer" data-workspace-file="true">{children}</a>
  }
  return (
    <InlineCitationLink href={href} variant="agent">
      {children}
    </InlineCitationLink>
  )
}

export function AgentMarkdown({
  text,
  sources,
  className,
}: {
  text: string
  sources?: SourceEvidenceItem[]
  className?: string
}) {
  // Strict Citation Gate (Tony's #1 citation rule): an inline citation renders only when its citing
  // sentence has a verified verbatim match in that exact URL; unverified citation links are removed
  // and the remaining verified citations are numbered [1]..[k] by the sources list.
  const strict = sources ? enforceStrictVerifiedCitations(text, sources) : null
  const shownText = strict ? strict.text : text
  const shownSources = strict ? strict.sources : sources
  return (
    <SourceEvidenceProvider sources={shownSources}>
      <div className={cn('agent-md', className)}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          urlTransform={(url) => {
            // Workspace file schemes are resolved to authenticated file links by MarkdownLink.
            if ((url.startsWith('file:///workspace/jobs/') || url.startsWith('sandbox:/workspace/jobs/')) && parseWorkspaceFileRef(url)) return url
            return defaultUrlTransform(url)
          }}
          rehypePlugins={[rehypeHighlight]}
          components={{
            a: ({ href, children }) => <MarkdownLink href={href}>{children}</MarkdownLink>,
            pre: ({ children }) => <MarkdownCodeBlock>{children}</MarkdownCodeBlock>,
            img: ({ src, alt }) => {
              const s = typeof src === 'string' ? src.trim() : ''
              // Sandbox-local paths (e.g. /workspace/jobs/.../desktop-01.png) are not public web routes;
              // never fire a doomed 404 request in the browser.
              if (!s || s.startsWith('/workspace/') || s.startsWith('/opt/agent')) {
                return alt ? (
                  <span className="inline-flex items-center rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground">
                    {alt}
                  </span>
                ) : null
              }
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={s}
                  alt={alt || ''}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )
            },
          }}
        >
          {text}
        </ReactMarkdown>
      </div>
    </SourceEvidenceProvider>
  )
}
