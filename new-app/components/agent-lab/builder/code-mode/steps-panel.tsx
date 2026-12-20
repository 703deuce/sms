'use client'
import { HarborPulseDot } from '../harbor-ui'

/**
 * Item 4 (Cursor/Lovable: revert to any step inside a run). Before every step of a run the harness plugin dsh-agentlab/builder-steps
 * checkpoints each app (private git ref, the app's own history untouched). This lists the recent runs' steps with the files each one
 * changed; "Restore to before this step" first asks the server what it would change (and which of those files hold the customer's
 * own hand edits, item 11), then restores on a second click as a NEW version (nothing is lost; History keeps the state before).
 * Refreshed when the page opens and when a run starts or ends (pushed `running`); no polling.
 */
import { AlertTriangle, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { RedoNote, useRedo } from './redo'

export type StepRow = { app: string; commit: string; at: number; turn: number; step: number; now?: boolean; files: { path: string; added: number | null; deleted: number | null }[] }
type Run = { key: string; app: string; turn: number; at: number; steps: StepRow[] }
type Preview = { label: string; files: string[]; handEdited: string[] }

/** Group checkpoints (newest first) into runs per app + turn, newest run first (pure, tested). */
export function groupRuns(steps: StepRow[]): Run[] {
  const runs = new Map<string, Run>()
  for (const s of steps) {
    const key = `${s.app}:${s.turn}`
    const r = runs.get(key) ?? { key, app: s.app, turn: s.turn, at: s.at, steps: [] }
    r.steps.push(s)
    r.at = Math.max(r.at, s.at)
    runs.set(key, r)
  }
  return [...runs.values()].sort((a, b) => b.at - a.at).map((r) => ({ ...r, steps: [...r.steps].sort((a, b) => a.step - b.step) }))
}

async function post<T>(chat: string, body: Record<string, unknown>): Promise<T> {
  const r = await fetch('/api/agent-lab/builder/changes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat, op: 'restore-step', ...body }) })
  const d = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new Error(d.error || `Restore failed (${r.status})`)
  return d
}

export function StepsPanel({ chat, running, onRestored }: { chat: string; running: boolean; onRestored: () => void }) {
  const [steps, setSteps] = useState<StepRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ step: StepRow; preview: Preview } | null>(null)
  const [busy, setBusy] = useState(false)
  const redo = useRedo(chat, onRestored)   // item 11: Redo after a step restore
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/steps?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      const d = (await r.json().catch(() => ({}))) as { steps?: StepRow[]; error?: string }
      if (!r.ok) throw new Error(d.error || `Could not load the steps (${r.status})`)
      setSteps(d.steps ?? [])
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setSteps((s) => s ?? [])
    }
  }, [chat])
  useEffect(() => {
    void load()
  }, [load, running])
  const runs = useMemo(() => groupRuns(steps ?? []), [steps])
  const ask = async (s: StepRow) => {
    setBusy(true)
    setErr(null)
    try {
      setConfirm({ step: s, preview: await post<Preview>(chat, { app: s.app, commit: s.commit, dryRun: true }) })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const restore = async () => {
    if (!confirm) return
    setBusy(true)
    setErr(null)
    try {
      const step = confirm.step
      const r = await redo.track(`Restored ${step.app} to before step ${step.step} of run ${step.turn}.`, [], () => post<{ ok: boolean; notRestored?: string[] }>(chat, { app: step.app, commit: step.commit }))
      if (!r.ok && r.notRestored?.length) setErr(`Restored, but these files still differ: ${r.notRestored.join(', ')}`)
      setConfirm(null)
      onRestored()
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  if (steps === null) return null
  if (!runs.length) return err ? <p className="px-3 pt-3 text-xs text-destructive">{err}</p> : null
  const apps = new Set(runs.map((r) => r.app))
  return (
    <section className="px-3 pt-3" data-builder="steps">
      <h3 className="pb-1 text-xs font-medium text-muted-foreground">Steps in recent runs</h3>
      {err ? <p className="pb-1 text-xs text-destructive">{err}</p> : null}
      <div className="mb-1.5 overflow-hidden rounded-md border-border empty:hidden"><RedoNote r={redo} /></div>
      <ol className="flex flex-col gap-1.5">
        {runs.slice(0, 8).map((r) => (
          <li key={r.key} className="rounded-lg border border-border bg-background">
            <Button variant="ghost" type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm h-auto whitespace-normal" onClick={() => setOpen(open === r.key ? null : r.key)} data-steps-run={r.turn}>
              {open === r.key ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              <span className="font-medium">Run {r.turn}</span>
              <span className="text-[11px] text-muted-foreground">{apps.size > 1 ? `${r.app} · ` : ''}{r.steps.length} step{r.steps.length === 1 ? '' : 's'} · {new Date(r.at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
            </Button>
            {open === r.key ? (
              <ol className="flex flex-col border-t border-border">
                {r.steps.map((s) => (
                  <li key={s.commit} className="flex items-start gap-2 px-3 py-1.5 text-xs" data-step={s.step}>
                    <div className="min-w-0 flex-1">
                      <div>Before step {s.step}</div>
                      <div className="truncate text-[11px] text-muted-foreground" title={s.files.map((f) => f.path).join('\n')}>
                        {s.files.length ? `${s.now ? 'changed since' : 'this step changed'}: ${s.files.slice(0, 4).map((f) => f.path).join(', ')}${s.files.length > 4 ? ` +${s.files.length - 4}` : ''}` : 'no file changes in this step'}
                      </div>
                    </div>
                    {s.files.length ? (
                      <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={busy || running} title={running ? 'Restore when the agent finishes' : 'Go back to how the files were before this step'} onClick={() => void ask(s)} data-restore-step={s.commit.slice(0, 8)}>
                        <RotateCcw className="size-3" /> Restore
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
          </li>
        ))}
      </ol>
      {confirm ? (
        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-50" data-builder="restore-step-confirm">
          <p className="font-medium">Restore {confirm.step.app} to before {confirm.preview.label}?</p>
          <p className="pt-1">{confirm.preview.files.length} file{confirm.preview.files.length === 1 ? '' : 's'} will change back. The current state is saved as a version first, so you can return to it from History.</p>
          {confirm.preview.handEdited.length ? (
            <p className="flex items-start gap-1 pt-1 font-medium" data-builder="restore-overwrites-hand-edits">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> This also undoes your own edits in: {confirm.preview.handEdited.join(', ')}
            </p>
          ) : null}
          <div className="flex gap-2 pt-2">
            <Button type="button" size="sm" className="h-7" disabled={busy || running} onClick={() => void restore()} data-restore-step-confirm>
              {busy ? <HarborPulseDot /> : <RotateCcw className="size-3.5" />} Restore
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setConfirm(null)}>Cancel</Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
