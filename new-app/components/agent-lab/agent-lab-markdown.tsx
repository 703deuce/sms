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
          }}
        >
          {text}
        </ReactMarkdown>
      </div>
    </SourceEvidenceProvider>
  )
}
