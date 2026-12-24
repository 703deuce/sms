'use client'

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Eye, History, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { restoreCommitMessage, type AppVersion } from '@/lib/agent-lab/builder'
import { codeAction } from './code-mode/api'
import { HarborConfirmModal, HarborShimmer } from './harbor-ui'

type SavedCommit = {
  app: string
  commit: string
  at: number
  message: string
}

function formatLocalTime(ms: number | string | null | undefined): string {
  if (!ms) return ''
  try {
    const d = typeof ms === 'number' ? new Date(ms > 1e12 ? ms : ms * 1000) : new Date(ms)
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/New_York',
      timeZoneName: 'short',
    }).format(d)
  } catch {
    return ''
  }
}

export function HistoryPane({
  id,
  versions,
  publishedVersion,
  rev = 0,
  running,
  onPreviewVersion,
  onRestore,
  onRestored,
}: {
  id: string
  versions: AppVersion[]
  publishedVersion?: number | null
  rev?: number
  running: boolean
  onPreviewVersion?: (v: { version: number; commit?: string; app?: string; summary: string }) => void
  onRestore: (msg: string) => void
  onRestored: () => void
}) {
  const [commits, setCommits] = useState<SavedCommit[] | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<{
    version: number
    commit?: SavedCommit
    fallback?: AppVersion
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/versions?chat=${encodeURIComponent(id)}`, {
        cache: 'no-store',
      })
      if (!r.ok) {
        setCommits([])
        return
      }
      const d = (await r.json().catch(() => ({}))) as { versions?: SavedCommit[] }
      setCommits(Array.isArray(d.versions) ? d.versions : [])
    } catch {
      setCommits([])
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load, rev])

  const confirmRestore = async () => {
    if (!restoreTarget) return
    setBusy(true)
    setError(null)
    try {
      if (restoreTarget.commit) {
        await codeAction(id, 'restore-commit', {
          app: restoreTarget.commit.app,
          commit: restoreTarget.commit.commit,
        })
        setNotice(`Restored Version ${restoreTarget.version} cleanly.`)
        setRestoreTarget(null)
        onRestored()
        void load()
      } else if (restoreTarget.fallback) {
        onRestore(
          restoreCommitMessage({
            app: restoreTarget.fallback.app || 'app',
            commit: restoreTarget.fallback.commit || '',
            at: Date.now(),
            message: restoreTarget.fallback.request || `Version ${restoreTarget.version}`,
          }),
        )
        setRestoreTarget(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore this version.')
    } finally {
      setBusy(false)
    }
  }

  const timeline =
    commits && commits.length > 0
      ? [...commits].reverse().map((c, idx, ordered) => ({
          key: c.commit,
          version: ordered.length - idx,
          summary: c.message || `Saved snapshot ${ordered.length - idx}`,
          at: formatLocalTime(c.at),
          isCurrent: idx === 0,
          isDeployed: publishedVersion === ordered.length - idx,
          commit: c,
          fallback: undefined as AppVersion | undefined,
        }))
      : [...versions].reverse().map((v, idx) => ({
          key: `v-${v.n}-${idx}`,
          version: v.n,
          summary: v.request || `Version ${v.n}`,
          at: formatLocalTime(v.ts),
          isCurrent: idx === 0,
          isDeployed: publishedVersion === v.n,
          commit: undefined as SavedCommit | undefined,
          fallback: v,
        }))

  return (
    <div data-testid="panel-history" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <History className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">Versions & Rollback</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Every build creates a safe checkpoint. Preview any earlier version or restore it in one click without losing your history.
            </p>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {commits === null ? (
          <div className="space-y-3">
            <HarborShimmer className="h-20 w-full rounded-2xl" />
            <HarborShimmer className="h-20 w-full rounded-2xl" />
            <HarborShimmer className="h-20 w-full rounded-2xl" />
          </div>
        ) : timeline.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            No saved versions yet. As soon as your first build completes, every milestone will appear here.
          </div>
        ) : (
          <div className="relative space-y-3 pl-5 before:absolute before:left-2 before:top-3 before:bottom-3 before:w-px before:bg-slate-200">
            {timeline.map((item) => (
              <div
                key={item.key}
                className={cn(
                  'relative rounded-2xl border bg-white p-4 shadow-2xs transition-colors',
                  item.isCurrent ? 'border-blue-200 ring-1 ring-blue-100' : 'border-slate-200/90',
                )}
              >
                <span
                  className={cn(
                    'absolute -left-[18px] top-5 size-3 rounded-full border-2 border-white shadow-xs',
                    item.isCurrent ? 'bg-blue-600' : item.isDeployed ? 'bg-emerald-500' : 'bg-slate-300',
                  )}
                  aria-hidden
                />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900">
                        Version {item.version}
                        {item.isCurrent ? ' · Current' : ''}
                      </span>
                      {item.isDeployed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <CheckCircle2 className="size-3" /> Live
                        </span>
                      )}
                      {item.at && <span className="text-[11px] text-slate-400">{item.at}</span>}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.summary}</p>
                  </div>

                  {!item.isCurrent && (
                    <div className="flex items-center gap-1.5">
                      {onPreviewVersion && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            onPreviewVersion({
                              version: item.version,
                              commit: item.commit?.commit,
                              app: item.commit?.app,
                              summary: item.summary,
                            })
                          }
                          className="h-8 gap-1 text-xs max-md:h-11"
                        >
                          <Eye className="size-3.5" />
                          Preview
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={running}
                        onClick={() =>
                          setRestoreTarget({
                            version: item.version,
                            commit: item.commit,
                            fallback: item.fallback,
                          })
                        }
                        className="h-8 gap-1 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
                      >
                        <RotateCcw className="size-3.5" />
                        Restore this version
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <HarborConfirmModal
        open={Boolean(restoreTarget)}
        title={`Restore Version ${restoreTarget?.version}?`}
        description={
          restoreTarget
            ? `This creates a fresh checkpoint with Version ${restoreTarget.version}'s files so you can always switch back to your latest work.`
            : 'This creates a fresh checkpoint so you can always switch back to your latest work.'
        }
        confirmLabel={`Restore Version ${restoreTarget?.version}`}
        busy={busy}
        onConfirm={() => void confirmRestore()}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  )
}
