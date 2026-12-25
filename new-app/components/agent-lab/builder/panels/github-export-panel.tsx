'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, CheckCircle2, Download, ExternalLink, GitBranch, GitCommit, Lock, Plus, RefreshCw, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { HarborShimmer } from '../harbor-ui'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

type GitHubCommit = {
  sha: string
  message: string
  at: string
  url?: string
}

type GitHubRepo = {
  fullName: string
  private: boolean
  defaultBranch?: string
  url?: string
}

type GitHubStatus = {
  connected: boolean
  username?: string | null
  avatarUrl?: string | null
  linkedRepo?: {
    fullName: string
    branch: string
    url: string
    autoPushOnPublish?: boolean
  } | null
  commits?: GitHubCommit[]
}

function formatEstTime(ts: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/New_York',
      timeZoneName: 'short',
    }).format(new Date(ts))
  } catch {
    return ts
  }
}

export function GitHubExportPanel({
  chat,
  app,
  fileCount,
  projectTitle,
}: {
  chat: string
  app: string | null
  fileCount: number
  projectTitle: string
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null)
  const [repos, setRepos] = useState<GitHubRepo[]>([])
  const [patMode, setPatMode] = useState(false)
  const [pat, setPat] = useState('')
  const [newRepoName, setNewRepoName] = useState(
    projectTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'transovo-site',
  )
  const [isPrivate, setIsPrivate] = useState(true)
  const [selectedRepo, setSelectedRepo] = useState('')
  const [commitMsg, setCommitMsg] = useState('')
  const [autoPush, setAutoPush] = useState(false)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/github/status?chat=${encodeURIComponent(chat)}`, {
        cache: 'no-store',
      })
      if (!r.ok) {
        setStatus({ connected: false })
        return
      }
      const d = (await r.json().catch(() => ({}))) as Partial<GitHubStatus>
      setStatus({
        connected: Boolean(d.connected),
        username: d.username ?? null,
        avatarUrl: d.avatarUrl ?? null,
        linkedRepo: d.linkedRepo ?? null,
        commits: Array.isArray(d.commits) ? d.commits : [],
      })
      setAutoPush(Boolean(d.linkedRepo?.autoPushOnPublish))
      if (d.connected) {
        const rr = await fetch(`/api/agent-lab/builder/github/repos?chat=${encodeURIComponent(chat)}`, {
          cache: 'no-store',
        })
        if (rr.ok) {
          const rd = (await rr.json().catch(() => ({}))) as { repos?: GitHubRepo[] }
          if (Array.isArray(rd.repos)) setRepos(rd.repos)
        }
      }
    } catch {
      setStatus({ connected: false })
    }
  }, [chat])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const connectGitHub = async (withPat?: string) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/github/connect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, token: withPat || undefined }),
      })
      const d = (await r.json().catch(() => ({}))) as { authUrl?: string; connected?: boolean; error?: string }
      if (!r.ok) {
        if (!withPat) {
          setPatMode(true)
          setError(d.error || 'GitHub OAuth is not configured yet — paste a Personal Access Token below to connect.')
          return
        }
        throw new Error(d.error || 'Could not connect GitHub right now.')
      }
      if (d.authUrl) {
        window.location.href = d.authUrl
        return
      }
      setPat('')
      setPatMode(false)
      setNotice('GitHub connected securely.')
      await loadStatus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect GitHub.')
    } finally {
      setBusy(false)
    }
  }

  const createRepo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRepoName.trim()) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/github/repo/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat,
          name: newRepoName.trim(),
          private: isPrivate,
          branch: 'main',
        }),
      })
      const d = (await r.json().catch(() => ({}))) as { error?: string }
      if (!r.ok) throw new Error(d.error || 'Could not create repository.')
      setNotice(`Created and linked repository "${newRepoName.trim()}".`)
      await loadStatus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create repository.')
    } finally {
      setBusy(false)
    }
  }

  const pushChanges = async (repoOverride?: string) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/github/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat,
          app: app || undefined,
          repo: repoOverride || status?.linkedRepo?.fullName || selectedRepo || undefined,
          branch: status?.linkedRepo?.branch || 'main',
          message: commitMsg.trim() || 'Update from Transovo Builder',
          autoPushOnPublish: autoPush,
        }),
      })
      const d = (await r.json().catch(() => ({}))) as { sha?: string; error?: string }
      if (!r.ok) throw new Error(d.error || 'Could not push to GitHub.')
      setCommitMsg('')
      setNotice(`Pushed clean source code${d.sha ? ` (${d.sha.slice(0, 7)})` : ''} — secrets and node_modules excluded.`)
      await loadStatus()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not push to GitHub.')
    } finally {
      setBusy(false)
    }
  }

  const downloadZip = async () => {
    setDownloading(true)
    setError(null)
    try {
      const url = `/api/agent-lab/builder/export?chat=${encodeURIComponent(chat)}${app ? `&app=${encodeURIComponent(app)}` : ''}`
      const r = await fetch(url)
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(d.error || 'Could not prepare project ZIP.')
      }
      const blob = await r.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${newRepoName || 'transovo-project'}.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      setNotice('Project ZIP downloaded cleanly.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div data-testid="panel-github" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-slate-900 text-white">
                <GitBranch className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">GitHub & Export</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Own 100% of your code. Sync directly to a GitHub repository or download a clean standalone ZIP.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadStatus()}
            className="gap-1.5 text-xs max-md:h-11"
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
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

        {/* Card 1: GitHub Repository Sync */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">GitHub Repository Sync</h3>
              <p className="text-xs text-slate-500">
                Push clean commits directly from Builder — pre-push secret scanning protects your Vault keys.
              </p>
            </div>
            {status?.connected && status.username && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <Check className="size-3.5" /> @{status.username}
              </span>
            )}
          </div>

          {status === null ? (
            <HarborShimmer className="h-24 w-full rounded-xl" />
          ) : !status.connected ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void connectGitHub()}
                  className="gap-1.5 bg-slate-900 text-xs text-white hover:bg-slate-800 max-md:h-11"
                >
                  <GitBranch className="size-3.5" />
                  Connect GitHub
                </Button>
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => setPatMode((v) => !v)}
                  className="text-xs font-medium text-blue-600 hover:underline max-md:min-h-11"
                >
                  {patMode ? 'Hide token option' : 'Use Personal Access Token'}
                </Button>
              </div>

              {patMode && (
                <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <Input
                    type="password"
                    value={pat}
                    onChange={(e) => setPat(e.target.value)}
                    placeholder="ghp_... (repo scope, stored encrypted in Vault)"
                    autoComplete="new-password"
                    className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-blue-400 max-md:h-11"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !pat.trim()}
                    onClick={() => void connectGitHub(pat.trim())}
                    className="bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
                  >
                    Connect Token
                  </Button>
                </div>
              )}
            </div>
          ) : !status.linkedRepo ? (
            <div className="grid gap-4 md:grid-cols-2">
              <form onSubmit={createRepo} className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Plus className="size-3.5 text-blue-600" />
                  Create New Repository
                </div>
                <Input
                  type="text"
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                  placeholder="my-project"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs outline-none focus:border-blue-400 max-md:h-11"
                />
                <Label className="inline-flex cursor-pointer items-center gap-2 text-xs font-normal text-slate-600 max-md:min-h-11">
                  <Checkbox checked={isPrivate} onCheckedChange={(v) => setIsPrivate(Boolean(v))} className="border-slate-300 bg-white data-checked:border-blue-600 data-checked:bg-blue-600" />
                  <Lock className="size-3 text-slate-400" /> Private repository
                </Label>
                <Button type="submit" size="sm" disabled={busy || !newRepoName.trim()} className="w-full bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11">
                  Create & Link Repo
                </Button>
              </form>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="text-xs font-semibold text-slate-900">Link Existing Repository</div>
                <Select
                  value={selectedRepo || '__none__'}
                  onValueChange={(val) => setSelectedRepo(val === '__none__' || !val ? '' : val)}
                >
                  <SelectTrigger className="h-9 w-full text-xs text-slate-800 max-md:h-11">
                    <SelectValue placeholder="Choose a repository…">{selectedRepo || 'Choose a repository…'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Choose a repository…</SelectItem>
                    {repos.map((r) => (
                      <SelectItem key={r.fullName} value={r.fullName}>
                        {r.fullName} {r.private ? '(Private)' : '(Public)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !selectedRepo}
                  onClick={() => void pushChanges(selectedRepo)}
                  className="w-full text-xs max-md:h-11"
                >
                  Link & Push Code
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <GitBranch className="size-4 text-slate-700" />
                  <a
                    href={status.linkedRepo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono font-semibold text-blue-700 hover:underline"
                  >
                    {status.linkedRepo.fullName}
                    <ExternalLink className="size-3" />
                  </a>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                    {status.linkedRepo.branch || 'main'}
                  </span>
                </div>
                <Label className="inline-flex cursor-pointer items-center gap-2 text-xs font-normal text-slate-600 max-md:min-h-11">
                  <Checkbox checked={autoPush} onCheckedChange={(v) => setAutoPush(Boolean(v))} className="border-slate-300 bg-white data-checked:border-blue-600 data-checked:bg-blue-600" />
                  Auto-Push on Every Publish
                </Label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Input
                  type="text"
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                  placeholder="Optional commit message (e.g., Refine hero layout)"
                  className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs outline-none focus:border-blue-400 focus:bg-white max-md:h-11"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void pushChanges()}
                  className="gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
                >
                  <Upload className="size-3.5" />
                  {busy ? 'Pushing…' : 'Push Latest Changes'}
                </Button>
              </div>

              {status.commits && status.commits.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                  {status.commits.slice(0, 5).map((c) => (
                    <div key={c.sha} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <GitCommit className="size-3.5 shrink-0 text-slate-400" />
                        <span className="truncate text-slate-800">{c.message}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        {c.sha.slice(0, 7)} · {formatEstTime(c.at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 2: Download Standalone Source Code (.zip) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Download Standalone Source Code (.zip)</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Ready to run locally with <code className="font-mono">npm install && npm run dev</code> or deploy anywhere.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
              {fileCount > 0 ? `${fileCount} source files` : 'Full project'}
            </span>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {[
              'node_modules excluded',
              'Secrets / .env excluded',
              '.env.example & README.md included',
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs font-medium text-emerald-800"
              >
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                <span>{item}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={downloading}
              onClick={() => void downloadZip()}
              className={cn(
                'gap-1.5 bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11',
              )}
            >
              <Download className="size-3.5" />
              {downloading ? 'Preparing ZIP…' : 'Download Project ZIP'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
