'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronUp, EyeOff, Layers, Minus, Plus, Shield, Terminal as TerminalIcon, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

type TerminalSessionData = { session?: string; cwd?: string; error?: string }
type TerminalTab = {
  id: string
  label: string
  fresh: boolean
  creation?: { projectId: string; promise: Promise<TerminalSessionData> }
}

function CodeTerminalSession({
  projectId, tab, active, minimized, onInfo,
}: {
  projectId: string
  tab: TerminalTab
  active: boolean
  minimized: boolean
  onInfo: (id: string, status: string, cwd: string) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<XTerm | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionRef = useRef<string>('')
  const activeRef = useRef(active && !minimized)
  activeRef.current = active && !minimized
  const infoRef = useRef(onInfo)
  infoRef.current = onInfo
  const tabRef = useRef(tab)
  tabRef.current = tab

  useEffect(() => {
    let currentCwd = ''
    const setStatus = (value: string) => infoRef.current(tabRef.current.id, value, currentCwd)
    const setCwd = (value: string) => { currentCwd = value }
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
    fitRef.current = fit
    let closed = false
    let source: EventSource | null = null
    let lastCols = 0
    let lastRows = 0
    let resizeTimer: number | null = null
    let pendingInput = ''
    let flushing = false

    const syncSize = () => {
      if (closed || host.offsetWidth === 0 || host.offsetHeight === 0) return
      try {
        fit.fit()
      } catch {
        return
      }
      const session = sessionRef.current
      if (!session || term.cols <= 0 || term.rows <= 0) return
      if (term.cols === lastCols && term.rows === lastRows) return
      lastCols = term.cols
      lastRows = term.rows
      void fetch(
        `/api/agent-lab/code/terminal/${session}/resize?project=${encodeURIComponent(projectId)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cols: term.cols, rows: term.rows }),
        },
      ).catch(() => null)
    }

    const scheduleResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null
        syncSize()
      }, 50)
    }

    const observer = new ResizeObserver(() => scheduleResize())
    observer.observe(host)

    const flushInput = async () => {
      if (flushing || closed) return
      const session = sessionRef.current
      if (!session || !pendingInput) return
      flushing = true
      try {
        while (!closed && pendingInput) {
          const chunk = pendingInput
          pendingInput = ''
          await fetch(`/api/agent-lab/code/terminal/${session}/input?project=${encodeURIComponent(projectId)}`, {
            method: 'POST',
            headers: { 'content-type': 'application/octet-stream' },
            body: chunk,
          })
        }
      } catch {
        /* transient write error */
      } finally {
        flushing = false
      }
    }

    const onData = term.onData((data) => {
      pendingInput += data
      void flushInput()
    })

    async function start() {
      try {
        if (host.offsetWidth > 0 && host.offsetHeight > 0) fit.fit()
      } catch {
        /* first layout */
      }
      const initCols = term.cols || 100
      const initRows = term.rows || 30
      const current = tabRef.current
      const create = async (): Promise<TerminalSessionData> => {
        const res = await fetch('/api/agent-lab/code/terminal', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            project: projectId,
            cols: initCols,
            rows: initRows,
            ...(current.fresh ? { fresh: true } : {}),
          }),
        })
        const data = (await res.json().catch(() => ({}))) as TerminalSessionData
        if (!res.ok || !data.session) throw new Error('Could not start the terminal')
        return data
      }
      let data: TerminalSessionData
      if (current.fresh) {
        // React may replay mount effects; each tab must still create only one shell.
        if (!current.creation || current.creation.projectId !== projectId) {
          current.creation = { projectId, promise: create() }
        }
        data = await current.creation.promise
      } else {
        data = await create()
      }
      if (closed) return
      sessionRef.current = data.session ?? ''
      lastCols = initCols
      lastRows = initRows
      setCwd(data.cwd || '')
      setStatus('Connected')
      if (pendingInput) void flushInput()
      source = new EventSource(
        `/api/agent-lab/code/terminal/${data.session}/stream?project=${encodeURIComponent(projectId)}`,
      )
      source.onopen = () => {
        if (!closed) setStatus('Connected')
      }
      source.addEventListener('replay', (ev) => {
        const payload = (ev as MessageEvent).data
        if (typeof payload === 'string' && payload.length) {
          term.reset()
          term.write(decodeBase64(payload))
        }
      })
      source.addEventListener('out', (ev) => {
        const payload = (ev as MessageEvent).data
        if (typeof payload === 'string' && payload.length) term.write(decodeBase64(payload))
      })
      source.onerror = () => {
        if (!closed) setStatus('Reconnecting…')
      }
      if (activeRef.current) term.focus()
      syncSize()
    }

    void start().catch(() => {
      if (closed) return
      const message = 'Could not start the terminal. Please try opening a new tab.'
      setStatus(message)
      term.writeln(message)
    })
    return () => {
      closed = true
      if (resizeTimer !== null) window.clearTimeout(resizeTimer)
      observer.disconnect()
      onData.dispose()
      source?.close()
      term.dispose()
      termRef.current = null
      fitRef.current = null
      sessionRef.current = ''
    }
  }, [projectId])

  useEffect(() => {
    if (minimized || !active) return
    const timer = window.setTimeout(() => {
      try {
        fitRef.current?.fit()
      } catch {
        /* ignore */
      }
      termRef.current?.focus()
    }, 30)
    return () => window.clearTimeout(timer)
  }, [minimized, active])

  return (
    <div
      className={cn('min-h-0 flex-1 flex-col overflow-hidden px-3 py-2.5 md:px-4', active && !minimized && projectId ? 'flex' : 'hidden')}
      role="tabpanel"
      aria-label={tab.label}
      data-testid={tab.fresh ? 'code-terminal-screen-' + tab.id : 'code-terminal-screen'}
    >
      <div ref={hostRef} className="min-h-0 w-full flex-1 overflow-hidden" />
    </div>
  )
}

export function CodeTerminal({
  projectId,
  activityKey: _activityKey,
  onClose,
  minimized = false,
  onToggleMinimize,
}: {
  projectId: string
  activityKey: string
  onClose?: () => void
  minimized?: boolean
  onToggleMinimize?: () => void
}) {
  void _activityKey
  const [tabs, setTabs] = useState<TerminalTab[]>([{ id: 'shell-1', label: 'Shell 1', fresh: false }])
  const [activeTab, setActiveTab] = useState('shell-1')
  const [shellMode, setShellMode] = useState(false)
  const [sandboxEnabled, setSandboxEnabled] = useState(true)
  const [sandboxLoaded, setSandboxLoaded] = useState(false)
  const [sandboxSaving, setSandboxSaving] = useState(false)
  const [sandboxError, setSandboxError] = useState<string | null>(null)
  const [sandboxAttempt, setSandboxAttempt] = useState(0)
  const sandboxBusy = useRef(false)
  const [info, setInfo] = useState<Record<string, { status: string; cwd: string }>>({})
  const tabCounter = useRef(1)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/agent-lab/code/terminal/sandbox', { cache: 'no-store' })
        if (!res.ok) throw new Error('load failed')
        const data = (await res.json()) as { enabled?: boolean }
        if (typeof data.enabled !== 'boolean') throw new Error('load failed')
        if (alive) {
          setSandboxEnabled(data.enabled)
          setSandboxLoaded(true)
        }
      } catch {
        if (alive) setSandboxError('Could not load the sandbox setting. Please try again.')
      }
    })()
    return () => { alive = false }
  }, [sandboxAttempt])

  const changeSandbox = async (enabled: boolean) => {
    if (!sandboxLoaded || sandboxBusy.current) return
    const previous = sandboxEnabled
    sandboxBusy.current = true
    setSandboxSaving(true)
    setSandboxError(null)
    setSandboxEnabled(enabled)
    try {
      const res = await fetch('/api/agent-lab/code/terminal/sandbox', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled }),
      })
      if (!res.ok) throw new Error('save failed')
      const data = (await res.json()) as { enabled?: boolean }
      if (typeof data.enabled !== 'boolean') throw new Error('save failed')
      setSandboxEnabled(data.enabled)
    } catch {
      setSandboxEnabled(previous)
      setSandboxError('Could not save the sandbox setting. Your previous setting has been restored.')
    } finally {
      sandboxBusy.current = false
      setSandboxSaving(false)
    }
  }

  const onInfo = useCallback((id: string, status: string, cwd: string) => {
    setInfo((prev) => {
      if (prev[id]?.status === status && prev[id]?.cwd === cwd) return prev
      return { ...prev, [id]: { status, cwd } }
    })
  }, [])

  const addTab = () => {
    tabCounter.current += 1
    const num = tabCounter.current
    const id = 'shell-' + num
    setTabs((prev) => [...prev, { id, label: 'Shell ' + num, fresh: true }])
    setActiveTab(id)
  }
  const closeTab = (id: string) => {
    if (id === 'shell-1') return
    setTabs((prev) => prev.filter((t) => t.id !== id))
    if (activeTab === id) setActiveTab('shell-1')
  }
  const currentTab = tabs.find((t) => t.id === activeTab) ?? tabs[0]
  const cwd = info[currentTab.id]?.cwd || ''
  const status = info[currentTab.id]?.status || 'Connecting…'

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#fafcff] text-[#0b1f33] dark:bg-card dark:text-foreground" data-testid="code-terminal">
      <div className={cn("flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-blue-100/90 bg-gradient-to-r from-[#eef4ff] via-[#f6f9ff] to-[#edf4ff] px-3 py-1.5 text-xs text-[#0b1f33] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] md:px-4 dark:border-border dark:from-card dark:via-card dark:to-card", minimized && "flex-nowrap")}>
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-1.5 overflow-x-auto">
          <span className="mr-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#06B6D4] text-white shadow-[0_2px_8px_-2px_rgba(37,99,235,0.55)]">
            <TerminalIcon className="size-3" />
          </span>
          <span className="mr-1 hidden shrink-0 text-[11.5px] font-semibold tracking-tight text-[#0b1f33] sm:inline dark:text-foreground">Terminal</span>
          {tabs.map((t) => (
            <div key={t.id} className="inline-flex shrink-0 items-center">
              <Button
                type="button"
                size="xs"
                variant={activeTab === t.id ? 'secondary' : 'ghost'}
                className={activeTab === t.id
                  ? 'h-6 gap-1.5 rounded-lg border border-blue-200/80 bg-white px-2.5 text-[11px] font-semibold text-[#0b1f33] shadow-[0_1px_3px_rgba(37,99,235,0.12)] hover:bg-white'
                  : 'h-6 gap-1.5 rounded-lg px-2 text-[11px] text-slate-600 hover:bg-white/70 hover:text-[#0b1f33]'}
                onClick={() => setActiveTab(t.id)}
                aria-label={t.label}
                aria-pressed={activeTab === t.id}
              >
                {activeTab === t.id ? <span className="size-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.65)]" /> : null}
                <span>{t.label}</span>
                {t.fresh ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    nativeButton={false}
                    render={<span role="button" tabIndex={0} />}
                    aria-label={`Close ${t.label}`}
                    className="ml-0.5 size-4 rounded p-0 hover:bg-slate-200/70"
                    onClick={(e) => {
                      e.stopPropagation()
                      closeTab(t.id)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.stopPropagation()
                        closeTab(t.id)
                      }
                    }}
                  >
                    <X className="size-2.5" />
                  </Button>
                ) : null}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="size-6 shrink-0 text-slate-500 hover:text-blue-600"
            aria-label="New terminal tab"
            title="New terminal tab"
            onClick={addTab}
          >
            <Plus className="size-3" />
          </Button>
        </div>

        <span className="ml-auto flex min-w-0 max-w-full shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={shellMode ? 'secondary' : 'ghost'}
            className="hidden h-6 rounded-lg border border-blue-100/80 bg-white/80 px-2.5 text-[11px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-blue-200 hover:bg-white hover:text-blue-700 sm:inline-flex"
            onClick={() => setShellMode((v) => !v)}
            title="Toggle direct shell mode"
          >
            {shellMode ? 'Shell mode: On' : 'Shell mode'}
          </Button>
          <Popover>
            <PopoverTrigger
              render={
                <Button type="button" size="xs" variant="ghost" className="h-6 gap-1 rounded-lg border border-blue-100/80 bg-white/80 px-2.5 text-[11px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-blue-200 hover:bg-white hover:text-blue-700 inline-flex" />
              }
            >
              <Shield className="size-3 text-blue-600" /> Sandbox
            </PopoverTrigger>
            <PopoverContent align="end" side="top" className="w-72 space-y-3 p-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-[#0b1f33]">Terminal Sandbox</p>
                  <p className="text-[11px] text-slate-500">{sandboxEnabled ? 'Cloud container isolation is on.' : 'Cloud container isolation is off.'}</p>
                </div>
                <Switch checked={sandboxEnabled} disabled={!sandboxLoaded || sandboxSaving} onCheckedChange={(checked) => void changeSandbox(checked)} aria-label="Terminal sandbox" />
              </div>
              {sandboxError ? (
                <div role="alert" className="flex items-center justify-between gap-2 text-xs text-destructive">
                  <span>{sandboxError}</span>
                  {!sandboxLoaded ? <Button type="button" size="xs" variant="outline" onClick={() => { setSandboxError(null); setSandboxAttempt((n) => n + 1) }}>Retry</Button> : null}
                </div>
              ) : null}
              <div className="rounded-lg border border-[#e5edf5] bg-[#fbfcfe] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700"><Layers className="size-3.5 text-blue-600" /> Background commands</span>
                  <Badge variant="outline" className="h-4 text-[10px]">Rust pending</Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Long-running dev servers and background watchers will appear here once connected.</p>
              </div>
            </PopoverContent>
          </Popover>
          <span className="hidden max-w-[14rem] min-w-0 truncate font-mono text-[11px] text-slate-500 lg:inline" title={cwd || status} data-testid="code-terminal-cwd">
            {cwd || status}
          </span>
          {onToggleMinimize ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onToggleMinimize}
              aria-label={minimized ? 'Restore terminal' : 'Minimize terminal'}
              title={minimized ? 'Restore the terminal to its previous size' : 'Minimize terminal and keep this session running'}
              aria-expanded={!minimized}
              data-testid="code-terminal-minimize"
              className="text-slate-500 hover:text-[#0b1f33] max-md:size-11"
            >
              {minimized ? <ChevronUp className="size-3.5" /> : <Minus className="size-3.5" />}
            </Button>
          ) : null}
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={onClose}
              aria-label="Hide terminal"
              title="Hide terminal panel"
              data-testid="code-terminal-close"
              className="text-slate-500 hover:text-[#0b1f33] max-md:size-11"
            >
              <EyeOff className="size-3.5" />
            </Button>
          ) : null}
        </span>
      </div>
      {!minimized && cwd ? (
        <p className="hidden truncate border-b border-[#e5edf5] bg-white px-3 pb-1.5 font-mono text-[10px] leading-snug text-slate-500 sm:block md:hidden dark:border-border" title={cwd} data-testid="code-terminal-cwd-phone">{cwd}</p>
      ) : null}
      {!minimized && !projectId ? (
        <p className="p-3 font-mono text-xs text-slate-500">Open a project to use the terminal.</p>
      ) : null}
      {tabs.map((t) => (
        <CodeTerminalSession
          key={t.id}
          projectId={projectId}
          tab={t}
          active={currentTab.id === t.id}
          minimized={minimized}
          onInfo={onInfo}
        />
      ))}
    </div>
  )
}
