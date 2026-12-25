'use client'

import { useEffect, useState } from 'react'
import { Check, Code2, Copy, Download, FileCode, FileText, FolderOpen, RefreshCw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

export type AgentWorkspaceFile = {
  name: string
  path: string
  size: number
  mtime?: string
  /** Optional inline code sample for local preview when backend file server is offline */
  sampleContent?: string
}

const CODE_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs',
  'py', 'rs', 'go', 'java', 'kt', 'swift',
  'c', 'h', 'cpp', 'hpp', 'cs', 'rb', 'php',
  'html', 'htm', 'css', 'scss', 'less',
  'json', 'jsonc', 'yaml', 'yml', 'toml', 'xml',
  'sql', 'graphql', 'gql', 'sh', 'bash', 'zsh',
  'md', 'mdx', 'env', 'dockerfile', 'makefile',
])

export function isCodeFile(nameOrPath: string): boolean {
  const base = nameOrPath.split('/').pop() ?? nameOrPath
  const lower = base.toLowerCase()
  if (lower === 'dockerfile' || lower === 'makefile') return true
  const dot = lower.lastIndexOf('.')
  if (dot < 0) return false
  return CODE_EXTENSIONS.has(lower.slice(dot + 1))
}

export function codeLanguageLabel(nameOrPath: string): string {
  const dot = nameOrPath.lastIndexOf('.')
  if (dot < 0) return 'TEXT'
  return nameOrPath.slice(dot + 1).toUpperCase()
}

export function formatWorkspacePath(rawPath: string, agentId?: string | null): string {
  if (!rawPath) return ''
  if (rawPath.startsWith('/') || rawPath.startsWith('~/')) return rawPath
  const root = agentId ? `/workspace/agents/${agentId}` : '/workspace/agent'
  return `${root}/${rawPath.replace(/^\.?\//, '')}`
}

function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function AgentFileCodeViewer({
  files,
  agentId,
  selectedFile,
  onSelectFile,
  onRefresh,
  onClose,
  fileUrl,
  renderNonCodePreview,
}: {
  files: AgentWorkspaceFile[]
  agentId?: string | null
  selectedFile: AgentWorkspaceFile | null
  onSelectFile: (file: AgentWorkspaceFile | null) => void
  onRefresh: () => void
  onClose: () => void
  fileUrl: (path: string, download?: boolean) => string
  renderNonCodePreview: (file: AgentWorkspaceFile) => React.ReactNode
}) {
  const [codeText, setCodeText] = useState<string | null>(null)
  const [loadingCode, setLoadingCode] = useState(false)
  const [codeError, setCodeError] = useState<string | null>(null)
  const [copiedPath, setCopiedPath] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  const selectedIsCode = selectedFile ? isCodeFile(selectedFile.name || selectedFile.path) : false

  useEffect(() => {
    if (!selectedFile || !selectedIsCode) {
      setCodeText(null)
      setCodeError(null)
      setLoadingCode(false)
      return
    }
    if (typeof selectedFile.sampleContent === 'string') {
      setCodeText(selectedFile.sampleContent)
      setCodeError(null)
      setLoadingCode(false)
      return
    }
    let cancelled = false
    setLoadingCode(true)
    setCodeError(null)
    fetch(fileUrl(selectedFile.path), { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Could not load file (${res.status})`)
        const text = await res.text()
        if (!cancelled) setCodeText(text)
      })
      .catch((err) => {
        if (!cancelled) {
          setCodeText(null)
          setCodeError(err instanceof Error ? err.message : 'Unable to read code file.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCode(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedFile, selectedIsCode, fileUrl])

  const copyPath = (fullPath: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(fullPath)
      setCopiedPath(fullPath)
      window.setTimeout(() => setCopiedPath((prev) => (prev === fullPath ? null : prev)), 1800)
    }
  }

  const copyCode = () => {
    if (!codeText || typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(codeText)
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1800)
  }

  const fullSelectedPath = selectedFile ? formatWorkspacePath(selectedFile.path, agentId) : ''
  const codeLines = codeText !== null ? codeText.split('\n') : []

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-card" data-testid="agent-files-panel">
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FolderOpen className="size-4 shrink-0 text-blue-600" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">Files &amp; Workspace</p>
            <p className="truncate font-mono text-[10.5px] text-muted-foreground">
              {agentId ? `/workspace/agents/${agentId}` : '/workspace/agent'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button size="icon-xs" variant="ghost" onClick={onRefresh} aria-label="Refresh files">
            <RefreshCw className="size-3.5" />
          </Button>
          <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="Close files">
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      {selectedFile ? (
        <div className="border-b border-border/80 bg-[#f8fafc] p-2.5 dark:bg-muted/30" data-testid="agent-file-preview">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {selectedIsCode ? (
                <Code2 className="size-3.5 shrink-0 text-blue-600" />
              ) : (
                <FileText className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate text-xs font-semibold text-foreground">{selectedFile.name}</span>
              {selectedIsCode ? (
                <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[9.5px]">
                  {codeLanguageLabel(selectedFile.name)}
                </Badge>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {selectedIsCode && codeText !== null ? (
                <Button size="icon-xs" variant="ghost" onClick={copyCode} aria-label="Copy code" title="Copy code">
                  {copiedCode ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                </Button>
              ) : null}
              <Button
                size="icon-xs"
                variant="ghost"
                render={<a href={fileUrl(selectedFile.path, true)} download={selectedFile.name} />}
                aria-label="Download file"
                title="Download"
              >
                <Download className="size-3" />
              </Button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-md border border-border/70 bg-white px-2 py-1 dark:bg-background" data-testid="agent-file-path-bar">
            <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-slate-600 dark:text-muted-foreground" title={fullSelectedPath}>
              {fullSelectedPath}
            </span>
            <Button
              size="icon-xs"
              variant="ghost"
              className="size-5 shrink-0"
              onClick={() => copyPath(fullSelectedPath)}
              aria-label="Copy file path"
              title="Copy full path"
            >
              {copiedPath === fullSelectedPath ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
            </Button>
          </div>

          <div className="mt-2">
            {selectedIsCode ? (
              <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-[#fbfcfe] dark:border-border dark:bg-background" data-testid="agent-code-viewer">
                {loadingCode ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">Loading source code…</p>
                ) : codeError ? (
                  <p className="px-3 py-4 text-center text-xs text-destructive">{codeError}</p>
                ) : (
                  <ScrollArea className="max-h-72">
                    <div className="overflow-x-auto py-2 font-mono text-[11px] leading-5">
                      {codeLines.map((line, idx) => (
                        <div key={idx} className="flex px-2 hover:bg-blue-50/50 dark:hover:bg-muted/50">
                          <span className="w-8 shrink-0 select-none pr-2.5 text-right text-[10px] text-slate-400">
                            {idx + 1}
                          </span>
                          <pre className="m-0 flex-1 whitespace-pre text-[#0b1f33] dark:text-foreground">
                            {line || ' '}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </div>
            ) : (
              renderNonCodePreview(selectedFile)
            )}
          </div>
        </div>
      ) : null}

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-1 p-2">
          {files.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
              <FolderOpen className="mx-auto mb-2 size-5 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">No files in this thread yet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Files your agent creates or reads appear here with their workspace path. Coding files open with inline code view.
              </p>
            </div>
          ) : (
            files.map((f) => {
              const code = isCodeFile(f.name || f.path)
              const fullPath = formatWorkspacePath(f.path, agentId)
              const active = selectedFile?.path === f.path
              return (
                <Button
                  key={f.path}
                  type="button"
                  variant="ghost"
                  onClick={() => onSelectFile(f)}
                  title={fullPath}
                  data-testid={`agent-file-row-${f.name}`}
                  className={cn(
                    'h-auto w-full flex-col items-start gap-0.5 rounded-lg px-2.5 py-2 text-left',
                    active ? 'bg-blue-50/80 text-foreground ring-1 ring-blue-200/80 dark:bg-muted' : 'hover:bg-muted/70',
                  )}
                >
                  <div className="flex w-full items-center gap-2">
                    {code ? (
                      <FileCode className="size-3.5 shrink-0 text-blue-600" />
                    ) : (
                      <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{f.name}</span>
                    {code ? (
                      <Badge variant="outline" className="h-4 shrink-0 px-1 font-mono text-[9px] text-blue-700 border-blue-200 bg-blue-50/60">
                        Code
                      </Badge>
                    ) : null}
                    <span className="shrink-0 text-[10.5px] text-muted-foreground">{fmtSize(f.size)}</span>
                  </div>
                  <span className="w-full truncate pl-5.5 font-mono text-[10px] text-muted-foreground" data-testid="agent-file-row-path">
                    {fullPath}
                  </span>
                </Button>
              )
            })
          )}
        </div>
      </ScrollArea>

      <Separator />
      <div className="flex items-center justify-between px-3 py-2 text-[11px] text-muted-foreground">
        <span>{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        <span>Code view enabled for code files</span>
      </div>
    </div>
  )
}
