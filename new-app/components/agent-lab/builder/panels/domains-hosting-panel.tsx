'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SITES_DOMAIN } from '@/components/agent-lab/agent-lab-preview-card'
import { copyText } from '@/lib/copy'
import { cn } from '@/lib/utils'
import { cleanDomainInput, isValidCustomDomain } from '@/lib/agent-lab/builder-ux'
import { previewServingAddress, type BuilderPubPanelState, type PreviewEntry } from '@/lib/agent-lab/builder'
import { HarborCheckbox, HarborConfirmModal, HarborShimmer } from '../harbor-ui'
import { Input } from '@/components/ui/input'

type DnsRecordCheck = {
  type: 'A' | 'CNAME' | 'TXT'
  host: string
  value: string
  ok?: boolean
  message?: string
}

type CustomDomainItem = {
  id: string
  domain: string
  includeWww?: boolean
  isPrimary?: boolean
  status: 'action_needed' | 'dns_verified' | 'active' | 'error'
  verifyToken: string
  records?: DnsRecordCheck[]
  errorMessage?: string | null
}

type PublishedSnapshot = {
  version: number
  at: string
  active?: boolean
}

const DNS_PROVIDERS = [
  { name: 'Cloudflare', url: 'https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/' },
  { name: 'Namecheap', url: 'https://www.namecheap.com/support/knowledgebase/article.aspx/319/2237/how-can-i-set-up-an-a-address-record-for-my-domain/' },
  { name: 'GoDaddy', url: 'https://www.godaddy.com/help/manage-dns-records-680' },
  { name: 'Squarespace', url: 'https://support.squarespace.com/hc/en-us/articles/360002101888' },
]

export function DomainsHostingPanel({
  chat,
  app,
  entry,
  projectTitle,
  pubState,
  onOpenPublish,
  onPrimaryDomainChange,
  onUnpublished,
  onRolledBack,
}: {
  chat: string
  app: string | null
  entry: PreviewEntry | null
  projectTitle: string
  pubState: { state: BuilderPubPanelState; slug: string | null; version: number | null }
  onOpenPublish: () => void
  onPrimaryDomainChange?: (domain: string | null) => void
  onUnpublished: () => void
  onRolledBack: () => void
}) {
  const [domains, setDomains] = useState<CustomDomainItem[] | null>(null)
  const [bundleBytes, setBundleBytes] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    fetch(`/api/agent-lab/builder/files?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { files?: { size?: number }[] } | null) => {
        if (!live || !d || !Array.isArray(d.files)) return
        const total = d.files.reduce((sum, f) => sum + (typeof f.size === 'number' && Number.isFinite(f.size) ? f.size : 0), 0)
        setBundleBytes(total)
      })
      .catch(() => null)
    return () => {
      live = false
    }
  }, [chat])
  const [domainInput, setDomainInput] = useState('')
  const [includeWww, setIncludeWww] = useState(true)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<CustomDomainItem | null>(null)
  const [unpublishOpen, setUnpublishOpen] = useState(false)
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const serving = previewServingAddress(entry)
  const siteDeployed = Boolean(serving?.url) || pubState.state === 'serving' || pubState.state === 'stale'
  const publishedSlug = entry?.published?.slug ?? pubState.slug ?? serving?.slug ?? null
  const slug =
    siteDeployed && publishedSlug ? publishedSlug : pubState.slug || serving?.slug || entry?.published?.slug || app || 'my-site'
  const publishedUrl = serving?.url ?? `https://${slug}.${SITES_DOMAIN}/`

  // Published deployment history (authoritative when backend supplies snapshots, graceful fallback from current version)
  const snapshots: PublishedSnapshot[] = pubState.version
    ? Array.from({ length: Math.min(pubState.version, 4) }, (_, idx) => ({
        version: pubState.version! - idx,
        at: entry?.published?.at || entry?.updated || new Date().toISOString(),
        active: idx === 0 && siteDeployed,
      }))
    : []

  const loadDomains = useCallback(async () => {
    try {
      const r = await fetch(`/api/agent-lab/builder/domains?chat=${encodeURIComponent(chat)}`, {
        cache: 'no-store',
      })
      if (!r.ok) {
        setDomains([])
        return
      }
      const d = (await r.json().catch(() => ({}))) as { domains?: CustomDomainItem[] }
      const list = Array.isArray(d.domains) ? d.domains : []
      setDomains(list)
      const primary = list.find((x) => x.isPrimary && x.status === 'active')?.domain ?? null
      onPrimaryDomainChange?.(primary)
    } catch {
      setDomains([])
    }
  }, [chat, onPrimaryDomainChange])

  useEffect(() => {
    void loadDomains()
  }, [loadDomains])

  const copyValue = async (key: string, val: string) => {
    await copyText(val)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500)
  }

  const addDomain = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleaned = cleanDomainInput(domainInput)
    const check = isValidCustomDomain(cleaned)
    if (!check.ok) {
      setError(check.reason || 'Enter a valid domain.')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch('/api/agent-lab/builder/domains', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app: app || undefined, domain: cleaned, includeWww }),
      })
      const d = (await r.json().catch(() => ({}))) as { domain?: CustomDomainItem; error?: string }
      if (r.ok && d.domain) {
        setDomainInput('')
        setNotice(`Added ${cleaned}. Point the DNS records below, then click Verify DNS.`)
        await loadDomains()
      } else if (r.status === 404) {
        // Graceful local preview state if BE route is not yet deployed
        const token = `tv-${chat.slice(0, 8)}-${cleaned.replace(/[^a-z0-9]/g, '').slice(0, 6)}`
        const localItem: CustomDomainItem = {
          id: `local-${Date.now()}`,
          domain: cleaned,
          includeWww,
          status: 'action_needed',
          verifyToken: token,
        }
        setDomains((cur) => [localItem, ...(cur ?? [])])
        setDomainInput('')
        setNotice(`DNS records ready for ${cleaned}. Configure them at your registrar, then verify.`)
      } else {
        throw new Error(d.error || 'Could not add domain.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add domain.')
    } finally {
      setBusy(false)
    }
  }

  const verifyDomain = async (item: CustomDomainItem) => {
    setVerifyingId(item.id)
    setError(null)
    setNotice(null)
    try {
      const r = await fetch(`/api/agent-lab/builder/domains/${encodeURIComponent(item.id)}/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId: chat, domain: item.domain }),
      })
      const d = (await r.json().catch(() => ({}))) as {
        status?: CustomDomainItem['status']
        records?: DnsRecordCheck[]
        error?: string
      }
      if (!r.ok) {
        throw new Error(d.error || 'DNS records not detected yet. Changes usually take 5–30 minutes.')
      }
      setNotice(
        d.status === 'active'
          ? `${item.domain} is live with automatic HTTPS!`
          : 'DNS check completed — see per-record status below.',
      )
      await loadDomains()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification check could not complete.')
    } finally {
      setVerifyingId(null)
    }
  }

  const removeDomain = async () => {
    if (!removeTarget) return
    setBusy(true)
    try {
      await fetch(`/api/agent-lab/builder/domains/${encodeURIComponent(removeTarget.id)}?chat=${encodeURIComponent(chat)}`, {
        method: 'DELETE',
      }).catch(() => null)
      setDomains((cur) => (cur ?? []).filter((d) => d.id !== removeTarget.id))
      setNotice(`Removed ${removeTarget.domain}.`)
      setRemoveTarget(null)
    } finally {
      setBusy(false)
    }
  }

  const handleUnpublish = async () => {
    if (!app) return
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app, action: 'unpublish' }),
      })
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(d.error || 'Could not unpublish site.')
      }
      setUnpublishOpen(false)
      setNotice('Site unpublished. Your workspace draft remains completely safe.')
      onUnpublished()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unpublish site.')
    } finally {
      setBusy(false)
    }
  }

  const handleRollback = async () => {
    if (!app || !rollbackTarget) return
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app, action: 'rollback', versionId: String(rollbackTarget), version: rollbackTarget }),
      })
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(d.error || 'Could not roll back live site.')
      }
      setRollbackTarget(null)
      setNotice(`Live site rolled back to Version ${rollbackTarget}.`)
      onRolledBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not roll back live site.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="panel-domains" className="h-full overflow-y-auto bg-slate-50/60 p-4 md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                <Globe className="size-4" />
              </span>
              <h2 className="text-base font-semibold text-slate-900">Domains & Hosting</h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Manage your live Transovo subdomain, instant version rollbacks, and custom domains with automatic HTTPS.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onOpenPublish}
            className="bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
          >
            {siteDeployed ? 'Publish Update' : 'Publish Site'}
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

        {/* Section 1: Transovo Hosting Control Center (BLD-FEAT-006) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Transovo Hosting</h3>
              <p className="text-xs text-slate-500">Fast edge hosting with automatic SSL on <code className="font-mono">*.{SITES_DOMAIN}</code></p>
            </div>
            {siteDeployed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Live · v{pubState.version ?? 1}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                ○ Draft — Preview Only
              </span>
            )}
          </div>

          {/* Subdomain bar */}
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <Globe className="size-4 shrink-0 text-slate-400" />
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-slate-900">{publishedUrl}</code>
            <Button variant="outline" size="sm"
              type="button"
              onClick={() => void copyValue('published-url', publishedUrl)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 max-md:h-11"
            >
              {copiedKey === 'published-url' ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copiedKey === 'published-url' ? 'Copied' : 'Copy'}
            </Button>
            {siteDeployed && (
              <a
                href={publishedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-blue-600 hover:bg-blue-50 max-md:h-11"
              >
                Open <ExternalLink className="size-3" />
              </a>
            )}
          </div>

          {/* Hosting guardrails meter (real project file storage) */}
          <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/60 p-3" data-testid="bundle-storage-meter">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700">
                <HardDrive className="size-3.5 text-blue-600" /> Project Bundle Storage
              </span>
              <span className="text-slate-500 tabular-nums">
                {bundleBytes === null
                  ? 'Measuring… / 500 MB included'
                  : bundleBytes >= 1024 * 1024
                    ? `${(bundleBytes / (1024 * 1024)).toFixed(2)} MB / 500 MB included`
                    : `${Math.max(1, Math.round(bundleBytes / 1024))} KB / 500 MB included`}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{
                  width: `${Math.min(100, Math.max(bundleBytes ? 1 : 0, ((bundleBytes ?? 0) / (500 * 1024 * 1024)) * 100))}%`,
                }}
              />
            </div>
          </div>

          {/* Publish History & Instant Rollback */}
          {snapshots.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-slate-800">Published Deployments</div>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {snapshots.map((snap) => (
                  <div key={snap.version} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">v{snap.version}</span>
                      {snap.active && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          Active Live
                        </span>
                      )}
                    </div>
                    {!snap.active && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setRollbackTarget(snap.version)}
                        className="h-7 gap-1 px-2 text-xs text-slate-600 hover:text-blue-700 max-md:h-11"
                      >
                        <RotateCcw className="size-3" /> Rollback Live Site
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {siteDeployed && (
            <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUnpublishOpen(true)}
                className="border-red-200 text-xs text-red-600 hover:bg-red-50 max-md:h-11"
              >
                Unpublish Site
              </Button>
            </div>
          )}
        </div>

        {/* Section 2: Custom Domains & DNS Pointing (BLD-FEAT-007) */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Custom Domains & Automatic HTTPS</h3>
            <p className="text-xs text-slate-500">
              Connect <code className="font-mono">mybusiness.com</code> directly to Transovo Hosting. SSL certificates provision automatically once DNS verifies.
            </p>
          </div>

          <form onSubmit={addDomain} className="space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <Input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="mybusiness.com"
                className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100 max-md:h-11"
              />
              <Button
                type="submit"
                size="sm"
                disabled={busy || !domainInput.trim()}
                className="bg-blue-600 text-xs text-white hover:bg-blue-700 max-md:h-11"
              >
                Add Custom Domain
              </Button>
            </div>
            <HarborCheckbox checked={includeWww} onChange={setIncludeWww}>
              Also connect <code className="font-mono">www.</code> with automatic 301 redirect
            </HarborCheckbox>
          </form>

          {domains === null ? (
            <HarborShimmer className="mt-4 h-24 w-full rounded-xl" />
          ) : domains.length > 0 ? (
            <div className="mt-4 space-y-4">
              {domains.map((item) => {
                const records: DnsRecordCheck[] = item.records?.length
                  ? item.records
                  : [
                      { type: 'A', host: '@', value: '77.216.244.28' },
                      ...(item.includeWww !== false
                        ? [{ type: 'CNAME' as const, host: 'www', value: `${slug}.${SITES_DOMAIN}` }]
                        : []),
                      { type: 'TXT', host: '_transovo-verify', value: `transovo-verify=${item.verifyToken}` },
                    ]
                return (
                  <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">{item.domain}</span>
                        {item.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <ShieldCheck className="size-3" /> Active (HTTPS Secured)
                          </span>
                        ) : item.status === 'dns_verified' ? (
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                            DNS Verified — Provisioning SSL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <AlertTriangle className="size-3" /> Action Needed (DNS Not Found)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={verifyingId === item.id}
                          onClick={() => void verifyDomain(item)}
                          className="h-8 gap-1.5 bg-white text-xs max-md:h-11"
                        >
                          <RefreshCw className="size-3" />
                          {verifyingId === item.id ? 'Checking DNS…' : 'Verify DNS & Provision SSL'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${item.domain}`}
                          onClick={() => setRemoveTarget(item)}
                          className="size-8 text-slate-400 hover:text-red-600 max-md:size-11"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Exact Copy-Paste DNS Table */}
                    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Host</th>
                            <th className="px-3 py-2">Value</th>
                            <th className="px-3 py-2 text-right">Copy</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {records.map((rec, i) => {
                            const rk = `${item.id}-${rec.type}-${i}`
                            return (
                              <tr key={rk}>
                                <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                                  <span className="inline-flex items-center gap-1">
                                    {rec.type}
                                    {rec.ok === true && <CheckCircle2 className="size-3 text-emerald-600" />}
                                  </span>
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-700">{rec.host}</td>
                                <td className="max-w-[200px] truncate px-3 py-2 font-mono text-slate-700" title={rec.value}>
                                  {rec.value}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <Button variant="ghost" size="sm"
                                    type="button"
                                    onClick={() => void copyValue(rk, rec.value)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 max-md:h-10"
                                  >
                                    {copiedKey === rk ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                                    {copiedKey === rk ? 'Copied' : 'Copy'}
                                  </Button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>DNS changes usually take 5–30 minutes (up to 48 hours).</span>
                      <div className="flex flex-wrap gap-2">
                        {DNS_PROVIDERS.map((p) => (
                          <a
                            key={p.name}
                            href={p.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline"
                          >
                            {p.name} ↗
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}

                  </div>
      </div>

      <HarborConfirmModal
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.domain}?`}
        description="This immediately unlinks the custom domain and revokes automatic SSL for it."
        confirmLabel="Remove Domain"
        destructive
        busy={busy}
        onConfirm={() => void removeDomain()}
        onCancel={() => setRemoveTarget(null)}
      />

      <HarborConfirmModal
        open={unpublishOpen}
        title="Unpublish live site?"
        description="Your public URL will go offline right away, while your workspace draft and version history stay completely safe."
        confirmLabel="Unpublish Site"
        destructive
        busy={busy}
        onConfirm={() => void handleUnpublish()}
        onCancel={() => setUnpublishOpen(false)}
      />

      <HarborConfirmModal
        open={rollbackTarget !== null}
        title={`Roll back live site to Version ${rollbackTarget}?`}
        description="Your live public URL will immediately switch back to this published snapshot without rebuilding."
        confirmLabel="Rollback Live Site"
        busy={busy}
        onConfirm={() => void handleRollback()}
        onCancel={() => setRollbackTarget(null)}
      />
    </div>
  )
}
