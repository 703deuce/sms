'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

type AgentCommand = {
  id: string
  command: string
  output: string
  failed?: boolean
  hasOutput?: boolean
}

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function agentBlock(cmd: AgentCommand): string {
  const command = cmd.command.replace(/\r?\n/g, '\r\n')
  const output = (cmd.output || '').replace(/\r?\n/g, '\r\n')
  const head = `\x1b[90m── agent ──\x1b[0m\r\n\x1b[34m$ \x1b[0m${command}\r\n`
  if (!cmd.hasOutput) return head + '\x1b[90m(still running)\x1b[0m\r\n'
  if (!output.trim()) return head + '\x1b[90m(no output)\x1b[0m\r\n'
  return head + output + (output.endsWith('\n') ? '' : '\r\n')
}

export function CodeTerminal({ projectId, activityKey, onClose }: { projectId: string; activityKey: string; onClose?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<XTerm | null>(null)
  const sessionRef = useRef<string>('')
  const seenAgent = useRef<Set<string>>(new Set())
  const [status, setStatus] = useState('Connecting…')
  const [cwd, setCwd] = useState('')

  useEffect(() => {
    if (!projectId || !hostRef.current) {
      setStatus(projectId ? 'Connecting…' : 'Open a project to use the terminal.')
      return
    }
    const host = hostRef.current
    const term = new XTerm({
      cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 12,
      theme: {
        background: '#fbfcfe',
        foreground: '#0b1f33',
        cursor: '#1652f0',
        cursorAccent: '#ffffff',
        selectionBackground: '#d6e2fb',
        black: '#0b1f33',
        red: '#b42318',
        green: '#067647',
        yellow: '#b54708',
        blue: '#1652f0',
        magenta: '#6941c6',
        cyan: '#0e7090',
        white: '#475569',
        brightBlack: '#64748b',
        brightRed: '#d92d20',
        brightGreen: '#079455',
        brightYellow: '#dc6803',
        brightBlue: '#2970ff',
        brightMagenta: '#7a5af8',
        brightCyan: '#088ab2',
        brightWhite: '#0b1f33',
      },
      convertEol: false,
      scrollback: 5000,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    termRef.current = term
    seenAgent.current = new Set()
    let closed = false
    let source: EventSource | null = null
    let inputChain = Promise.resolve()

    const resize = () => {
      try {
        fit.fit()
      } catch {
        return
      }
      const session = sessionRef.current
      if (!session) return
      void fetch(
        `/api/agent-lab/code/terminal/${session}/resize?project=${encodeURIComponent(projectId)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cols: term.cols, rows: term.rows }),
        },
      ).catch(() => null)
    }

    const observer = new ResizeObserver(() => resize())
    observer.observe(host)

    const onData = term.onData((data) => {
      const session = sessionRef.current
      if (!session) return
      inputChain = inputChain
        .then(async () => {
          await fetch(`/api/agent-lab/code/terminal/${session}/input?project=${encodeURIComponent(projectId)}`, {
            method: 'POST',
            headers: { 'content-type': 'application/octet-stream' },
            body: data,
          })
        })
        .catch(() => null)
    })

    async function start() {
      try {
        fit.fit()
      } catch {
        /* first layout */
      }
      const res = await fetch('/api/agent-lab/code/terminal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ project: projectId, cols: term.cols, rows: term.rows }),
      })
      const data = (await res.json().catch(() => ({}))) as { session?: string; cwd?: string; error?: string }
      if (!res.ok || !data.session) {
        setStatus(data.error || 'Could not start the terminal')
        term.writeln(`\x1b[31m${data.error || 'Could not start the terminal'}\x1b[0m`)
        return
      }
      if (closed) return
      sessionRef.current = data.session
      setCwd(data.cwd || '')
      setStatus('Connected')
      source = new EventSource(
        `/api/agent-lab/code/terminal/${data.session}/stream?project=${encodeURIComponent(projectId)}`,
      )
      source.addEventListener('out', (ev) => {
        const payload = (ev as MessageEvent).data
        if (typeof payload === 'string' && payload.length) term.write(decodeBase64(payload))
      })
      source.onerror = () => {
        if (!closed) setStatus('Terminal connection lost')
      }
      term.focus()
      resize()
    }

    void start()
    return () => {
      closed = true
      observer.disconnect()
      onData.dispose()
      source?.close()
      term.dispose()
      termRef.current = null
      sessionRef.current = ''
    }
  }, [projectId])

  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    fetch(`/api/agent-lab/code/terminal/agent-log?project=${encodeURIComponent(projectId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { commands?: AgentCommand[] } | null) => {
        if (cancelled || !data || !Array.isArray(data.commands)) return
        const term = termRef.current
        if (!term) return
        for (const cmd of data.commands) {
          const key = `${cmd.id}:${cmd.hasOutput ? 'done' : 'run'}:${(cmd.output || '').length}`
          if (seenAgent.current.has(cmd.id) && seenAgent.current.has(key)) continue
          if (seenAgent.current.has(cmd.id) && !cmd.hasOutput) continue
          seenAgent.current.add(cmd.id)
          seenAgent.current.add(key)
          term.write(agentBlock(cmd))
        }
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [projectId, activityKey])

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#fbfcfe] text-[#0b1f33] dark:bg-card dark:text-foreground" data-testid="code-terminal">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5edf5] bg-white px-3 py-1.5 text-xs text-[#0b1f33] dark:border-border">
        <span className="font-medium">Terminal</span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-[11px] text-slate-500">{cwd || status}</span>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              aria-label="Close terminal"
              data-testid="code-terminal-close"
              className="text-slate-500 hover:text-[#0b1f33]"
            >
              <X className="size-3.5" />
            </Button>
          ) : null}
        </span>
      </div>
      {!projectId ? (
        <p className="p-3 font-mono text-xs text-slate-500">Open a project to use the terminal.</p>
      ) : (
        <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden p-1" data-testid="code-terminal-screen" />
      )}
    </div>
  )
}
