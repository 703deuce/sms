'use client'

/** Builder Code mode client calls (Builder chats only): /api/agent-lab/builder/changes. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangesState, FileDiff } from '@/lib/agent-lab/builder-code'

async function json<T>(res: Response): Promise<T> {
  const d = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
  return d
}

export function codeAction<T = { ok?: boolean; error?: string }>(chat: string, op: string, body: Record<string, unknown> = {}): Promise<T> {
  return fetch('/api/agent-lab/builder/changes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, op, ...body }) }).then((r) => json<T>(r))
}

export function fileDiff(chat: string, seq: number, index: number): Promise<FileDiff> {
  return fetch(`/api/agent-lab/builder/changes?chat=${encodeURIComponent(chat)}&seq=${seq}&index=${index}`, { cache: 'no-store' }).then((r) => json<FileDiff>(r))
}

/** One file's change in a saved version (git commit). */
export function commitDiff(chat: string, app: string, commit: string, path: string): Promise<FileDiff> {
  const q = new URLSearchParams({ chat, app, commit, path })
  return fetch(`/api/agent-lab/builder/changes?${q}`, { cache: 'no-store' }).then((r) => json<FileDiff>(r))
}

/** Changed files per agent turn + keep/undo state; refreshed when a turn ends and after every action. */
export function useChanges(chat: string, running: boolean, enabled: boolean) {
  const [state, setState] = useState<ChangesState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  const refresh = useCallback(async () => {
    try {
      const d = await fetch(`/api/agent-lab/builder/changes?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' }).then((r) => json<ChangesState>(r))
      if (alive.current) {
        setState(d)
        setError(null)
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e))
    }
  }, [chat])
  useEffect(() => {
    alive.current = true
    if (enabled) void refresh()
    return () => {
      alive.current = false
    }
  }, [enabled, running, refresh])
  return { state, error, refresh }
}

/** Code mode is an advanced, opt-in setting (off by default), remembered per browser. */
export function useCodeModeSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    try {
      setOn(localStorage.getItem('agentlab.builder.codeMode') === '1')
    } catch {
      /* optional */
    }
  }, [])
  const set = useCallback((v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem('agentlab.builder.codeMode', v ? '1' : '0')
    } catch {
      /* optional */
    }
  }, [])
  return [on, set]
}
