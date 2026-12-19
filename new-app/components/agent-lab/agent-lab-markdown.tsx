'use client'

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { cn } from '@/lib/utils'
import { InlineCitationLink, SourceEvidenceProvider } from '@/components/shared/source-evidence'
import type { SourceEvidenceItem } from '@/lib/source-evidence'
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
  return (
    <SourceEvidenceProvider sources={sources}>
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
