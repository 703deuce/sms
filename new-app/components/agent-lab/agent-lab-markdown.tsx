'use client'

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { cn } from '@/lib/utils'
import { InlineCitationLink, SourceEvidenceProvider } from '@/components/shared/source-evidence'
import { enforceStrictVerifiedCitations, type SourceEvidenceItem } from '@/lib/source-evidence'
import './agent-lab-markdown.css'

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
          rehypePlugins={[rehypeHighlight]}
          components={{
            a: ({ href, children }) => (
              <InlineCitationLink href={href} variant="agent">
                {children}
              </InlineCitationLink>
            ),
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
