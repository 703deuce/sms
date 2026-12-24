'use client'

import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Inbox,
  Rocket,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SITES_DOMAIN } from '@/components/agent-lab/agent-lab-preview-card'
import { copyText } from '@/lib/copy'
import { cn } from '@/lib/utils'
import {
  SLUG_OK,
  previewServingAddress,
  slugifyName,
  type BuilderPubPanelState,
  type PreviewEntry,
  type SeoReport,
} from '@/lib/agent-lab/builder'
import { buildFallbackQrSvg, type WorkspacePanel } from '@/lib/agent-lab/builder-ux'
import type { SecurityResult } from '@/lib/server/agent-lab-harness'
import { securitySummary } from './code-mode/security-panel'
import { formsTotal, type FormApp } from './forms-pane'
import { HarborConfirmModal, HarborPulseDot } from './harbor-ui'
import { Input } from '@/components/ui/input'

type OgPreview = {
  title?: string | null
  description?: string | null
  image?: string | null
}

export function PublishSheet({
  chat,
  app,
  entry,
  projectTitle,
  version,
  pubState,
  onClose,
  onAsk,
  onPublished,
  onUnpublished,
  goPane,
  inline = false,
}: {
  chat: string
  app: string | null
  entry: PreviewEntry | null
  projectTitle: string
  version: number
  pubState: { state: BuilderPubPanelState; slug: string | null; version: number | null }
  onClose: () => void
  onAsk: (text: string) => void
  onPublished: (rec: { version: number; at: number; slug: string }) => void
  onUnpublished: () => void
  goPane: (p: WorkspacePanel) => void
  inline?: boolean
}) {
  const serving = previewServingAddress(entry)
  const currentSlug = pubState.slug || entry?.published?.slug || serving?.slug || null
  const publicServeUrl = serving?.url ?? null
  const [slug, setSlug] = useState(() => currentSlug || slugifyName(app || projectTitle || 'my-site'))
  const [slugState, setSlugState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'unknown'>('idle')
  const [checks, setChecks] = useState<{
    seo: SeoReport | null
    seoDone: boolean
    security: SecurityResult[] | null
    secDone: boolean
    forms: FormApp[] | null
  }>({ seo: null, seoDone: false, security: null, secDone: false, forms: null })
  const [copied, setCopied] = useState(false)
  const [publishingNow, setPublishingNow] = useState(false)
  const [publishErr, setPublishErr] = useState<string | null>(null)
  const [unpublishOpen, setUnpublishOpen] = useState(false)
  const [unpublishing, setUnpublishing] = useState(false)
  const [celebration, setCelebration] = useState<{
    url: string
    slug: string
    version: number
    qrSvg: string
    ogPreview: OgPreview | null
  } | null>(null)

  useEffect(() => {
    let live = true
    void (async () => {
      const [seoRes, secRes, formRes] = await Promise.all([
        app
          ? fetch('/api/agent-lab/builder/seo', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ chat, app }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
        fetch(`/api/agent-lab/builder/security?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(`/api/agent-lab/builder/forms?chat=${encodeURIComponent(chat)}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ])
      if (!live) return
      setChecks({
        seo: seoRes ? (seoRes as SeoReport) : null,
        seoDone: true,
        security: Array.isArray((secRes as { apps?: SecurityResult[] } | null)?.apps)
          ? ((secRes as { apps: SecurityResult[] }).apps)
          : [],
        secDone: true,
        forms: Array.isArray((formRes as { apps?: FormApp[] } | null)?.apps)
          ? ((formRes as { apps: FormApp[] }).apps)
          : [],
      })
    })()
    return () => {
      live = false
    }
  }, [chat, app])

  useEffect(() => {
    if (currentSlug) setSlug(currentSlug)
  }, [currentSlug])

  // Debounced availability check (single on-input check, zero polling!)
  useEffect(() => {
    const s = slug.trim().toLowerCase()
    if (!s || !SLUG_OK.test(s)) {
      setSlugState('invalid')
      return
    }
    if (s === currentSlug) {
      setSlugState('available')
      return
    }
    setSlugState('checking')
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      // Same-origin slug check (POST action=check-slug). Truthful: "available" only on HTTP 200 + slugAvailable === true.
      fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, action: 'check-slug', slug: s }),
        signal: ctl.signal,
        cache: 'no-store',
      })
        .then(async (r) => (r.ok ? ((await r.json().catch(() => null)) as { ok?: boolean; slugAvailable?: boolean; reason?: string } | null) : null))
        .then((d) => {
          if (ctl.signal.aborted) return
          if (!d || d.ok === false || typeof d.slugAvailable !== 'boolean') setSlugState('unknown')
          else if (d.slugAvailable) setSlugState('available')
          else setSlugState(d.reason ? 'invalid' : 'taken')
        })
        .catch(() => {
          if (!ctl.signal.aborted) setSlugState('unknown')
        })
    }, 400)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [slug, currentSlug, chat])

  const findings = (checks.security ?? []).reduce((n, r) => n + (r.findings?.length ?? 0), 0)
  const secBlocked = checks.secDone && findings > 0
  const secAsk = (checks.security ?? []).map((r) => securitySummary(r)).find((s) => s.ask)?.ask ?? null
  const liveSlug = slug.trim().toLowerCase() || currentSlug || ''
  const liveUrl = liveSlug ? `https://${liveSlug}.${SITES_DOMAIN}/` : ''

  const doPublish = async () => {
    if (!app || !liveSlug || slugState === 'invalid' || slugState === 'taken' || secBlocked) return
    setPublishingNow(true)
    setPublishErr(null)
    try {
      const r = await fetch('/api/agent-lab/builder/previews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat, app, action: 'publish', slug: liveSlug }),
      })
      const data = (await r.json().catch(() => null)) as {
        ok?: boolean
        liveOk?: boolean
        error?: string
        qrSvg?: string | null
        ogPreview?: OgPreview | null
        preview?: { published?: { slug?: string | null; version?: number | null } | null }
      } | null
      if (!r.ok || !data?.ok || data.liveOk === false) {
        throw new Error(
          data?.error ||
            'Your site built, but live verification did not pass yet. Please try publishing again.',
        )
      }
      const finalSlug = data.preview?.published?.slug || liveSlug
      const finalVersion = data.preview?.published?.version ?? version
      const finalUrl = `https://${finalSlug}.${SITES_DOMAIN}/`
      onPublished({ version: finalVersion, at: Date.now(), slug: finalSlug })
      setCelebration({
        url: finalUrl,
        slug: finalSlug,
        version: finalVersion,
        qrSvg: data.qrSvg || buildFallbackQrSvg(finalUrl),
        ogPreview: data.ogPreview ?? {
          title: projectTitle || finalSlug,
          description: `Live website published on ${finalSlug}.${SITES_DOMAIN}`,
          image: null,
        },
      })
    } catch (e) {
      setPublishErr(e instanceof Error ? e.message : 'Could not publish right now.')
    } finally {
      setPublishingNow(false)
    }
  }

  const doUnpublish = async () => {
    if (!app) return
    setUnpublishing(true)
    setPublishErr(null)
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
      setCelebration(null)
      onUnpublished()
    } catch (e) {
      setPublishErr(e instanceof Error ? e.message : 'Could not unpublish site.')
    } finally {
      setUnpublishing(false)
    }
  }

  const copyLink = async (urlToCopy: string) => {
    await copyText(urlToCopy, { inlineFeedback: true })
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const content = (
    <div
      data-testid="builder-publish-sheet"
      className={cn(
        'w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xl',
        !inline && 'w-[380px] max-w-[calc(100vw-1.5rem)]',
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Rocket className="size-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {celebration ? 'Your site is live!' : 'Publish to Web'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {celebration ? `Version ${celebration.version} verified online` : `Version ${version} · Automatic HTTPS`}
            </p>
          </div>
        </div>
        {/* On mobile the panel sits inside the bottom sheet, whose header already has the one >=44px close button. */}
        {!inline && (
          <Button variant="ghost" size="icon-sm"
            type="button"
            onClick={onClose}
            aria-label="Close publish panel"
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 max-md:size-11"
          >
            <X className="size-4" />
          </Button>
        )}
      </div>

      {celebration ? (
        /* Post-Publish Celebration Card (BLD-UX-011 + BLD-UX-016) */
        <div data-testid="publish-celebration-card" className="space-y-3.5">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span className="truncate">{celebration.url}</span>
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => void copyLink(celebration.url)}
              className="ml-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white px-2 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50 max-md:h-11 max-md:min-w-11 max-md:px-3"
            >
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              {copied ? 'Copied!' : 'Copy'}
            </Button>
          </div>

          {/* QR Code + OG Social Preview */}
          <div className="grid grid-cols-[96px_1fr] gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-col items-center">
              <div
                className="size-24 overflow-hidden rounded-lg border border-slate-200 bg-white p-1"
                dangerouslySetInnerHTML={{ __html: celebration.qrSvg }}
              />
              <span className="mt-1 text-[10px] font-medium text-slate-500">Scan on phone</span>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Social Share Preview
              </div>
              <div className="mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white p-2.5">
                {celebration.ogPreview?.image && (
                  <img
                    src={celebration.ogPreview.image}
                    alt="Social preview"
                    className="mb-1.5 h-14 w-full rounded object-cover"
                  />
                )}
                <div className="truncate text-xs font-semibold text-slate-900">
                  {celebration.ogPreview?.title || projectTitle}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                  {celebration.ogPreview?.description || `Live on ${celebration.slug}.${SITES_DOMAIN}`}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={celebration.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 max-md:h-11"
            >
              Visit live site <ExternalLink className="size-3.5" />
            </a>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUnpublishOpen(true)}
              className="h-10 border-red-200 text-xs text-red-600 hover:bg-red-50 max-md:h-11"
            >
              Unpublish
            </Button>
          </div>

        </div>
      ) : (
        /* Pre-Publish Review & Clean Non-Truncating Slug Editor (BLD-UX-011) */
        <div className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Live web address</label>
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 focus-within:border-blue-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100">
              <Input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                title={slug}
                placeholder="my-business-site"
                className="h-10 min-w-0 flex-1 bg-transparent px-3 font-mono text-xs text-slate-900 outline-none max-md:h-11"
              />
              <span className="shrink-0 border-l border-slate-200 bg-slate-100/80 px-2.5 py-2 font-mono text-[11px] text-slate-500">
                .{SITES_DOMAIN}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px]">
              <span
                className={cn(
                  slugState === 'taken' || slugState === 'invalid'
                    ? 'font-medium text-red-600'
                    : slugState === 'available'
                      ? 'font-medium text-emerald-700'
                      : slugState === 'unknown'
                        ? 'font-medium text-amber-700'
                        : 'text-slate-500',
                )}
              >
                {slugState === 'checking'
                  ? 'Checking availability…'
                  : slugState === 'taken'
                    ? 'Address already taken — try another.'
                    : slugState === 'invalid'
                      ? 'Use lowercase letters, numbers, and hyphens.'
                      : slugState === 'unknown'
                        ? 'Could not check availability'
                        : slugState === 'available'
                          ? 'Address available'
                          : ''}
              </span>
              {liveUrl && (
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => void copyLink(liveUrl)}
                  className="-my-2 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 font-medium text-blue-600 hover:bg-blue-50 hover:underline max-md:min-h-11 max-md:min-w-11 max-md:justify-center"
                >
                  {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                  {copied ? 'Copied!' : 'Copy link'}
                </Button>
              )}
            </div>
          </div>

          {/* Pre-publish trust checklist (zero bare spinners) */}
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-slate-50/40">
            <CheckRow
              icon={ShieldCheck}
              label="Security scan"
              pill={
                !checks.secDone
                  ? 'Ready'
                  : findings === 0
                    ? 'Passed'
                    : `${findings} finding${findings === 1 ? '' : 's'}`
              }
              tone={!checks.secDone ? 'neutral' : findings === 0 ? 'green' : 'amber'}
              onClick={() => goPane('security')}
            />
            <CheckRow
              icon={Search}
              label="SEO & social preview"
              pill={
                !checks.seoDone
                  ? 'Ready'
                  : (checks.seo?.bad?.length ?? 0) === 0
                    ? 'Ready'
                    : `${checks.seo?.bad.length} to fix`
              }
              tone={!checks.seoDone ? 'neutral' : (checks.seo?.bad?.length ?? 0) === 0 ? 'green' : 'amber'}
              onClick={() => goPane('seo')}
            />
            <CheckRow
              icon={Inbox}
              label="Forms inbox"
              pill={`${formsTotal(checks.forms)} submissions`}
              tone="neutral"
              onClick={() => goPane('forms')}
            />
            <CheckRow
              icon={Globe}
              label="Custom domain & DNS"
              pill="Configure"
              tone="neutral"
              onClick={() => goPane('domains')}
            />
          </div>

          {secBlocked && secAsk && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="size-3.5 text-amber-600" />
                Resolve security findings before publishing
              </div>
              <Button variant="ghost"
                type="button"
                onClick={() => onAsk(secAsk)}
                className="mt-1.5 font-semibold text-blue-700 hover:underline h-auto"
              >
                Ask Builder to fix automatically →
              </Button>
            </div>
          )}

          {publishErr && <p className="text-xs font-medium text-red-600">{publishErr}</p>}

          {publicServeUrl || ((pubState.state === 'serving' || pubState.state === 'stale') &&
          (entry?.published?.slug || currentSlug)) ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs">
              <span className="font-medium text-emerald-800">Public URL</span>
              <code className="min-w-0 flex-1 truncate font-mono text-emerald-900">
                {publicServeUrl ?? `https://${entry?.published?.slug ?? currentSlug}.${SITES_DOMAIN}/`}
              </code>
              <a
                href={publicServeUrl ?? `https://${entry?.published?.slug ?? currentSlug}.${SITES_DOMAIN}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 font-semibold text-blue-600 hover:bg-blue-50"
              >
                Open <ExternalLink className="size-3" />
              </a>
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              disabled={publishingNow || !app || slugState === 'invalid' || slugState === 'taken' || secBlocked}
              onClick={() => void doPublish()}
              className="h-10 flex-1 gap-1.5 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 max-md:h-11"
            >
              {publishingNow ? <HarborPulseDot /> : <Rocket className="size-3.5" />}
              <span>
                {publishingNow
                  ? 'Publishing & verifying…'
                  : pubState.state === 'unpublished'
                    ? 'Publish Site'
                    : 'Publish Update'}
              </span>
            </Button>
            {(pubState.state === 'serving' || pubState.state === 'stale') && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setUnpublishOpen(true)}
                className="h-10 border-red-200 text-xs text-red-600 hover:bg-red-50 max-md:h-11"
              >
                Unpublish
              </Button>
            )}
          </div>
        </div>
      )}

      <HarborConfirmModal
        open={unpublishOpen}
        title="Unpublish live site?"
        description="Your public URL will go offline immediately while your workspace draft stays safe."
        confirmLabel="Unpublish"
        destructive
        busy={unpublishing}
        onConfirm={() => void doUnpublish()}
        onCancel={() => setUnpublishOpen(false)}
      />
    </div>
  )

  if (inline) return content
  return <div className="absolute right-0 top-full z-50 mt-2">{content}</div>
}

function CheckRow({
  icon: Icon,
  label,
  pill,
  tone,
  onClick,
}: {
  icon: typeof Search
  label: string
  pill: string
  tone: 'green' | 'amber' | 'neutral'
  onClick: () => void
}) {
  return (
    <Button variant="ghost" size="sm"
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-white max-md:min-h-11 whitespace-normal"
    >
      <span className="flex items-center gap-2 font-medium text-slate-700">
        <Icon className="size-3.5 text-slate-400" />
        {label}
      </span>
      <span
        className={cn(
          'rounded-full px-2 py-0.5 text-[11px] font-medium',
          tone === 'green'
            ? 'bg-emerald-50 text-emerald-700'
            : tone === 'amber'
              ? 'bg-amber-50 text-amber-800'
              : 'bg-slate-100 text-slate-600',
        )}
      >
        {pill}
      </span>
    </Button>
  )
}
