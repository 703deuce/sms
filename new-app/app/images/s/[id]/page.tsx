import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Download, Sparkles, Wand2 } from 'lucide-react'
import { siteOrigin } from '@/components/marketing/links'
import {
  getImageShare,
  isValidShareId,
  shareImageExtension,
  shareImagePath,
  sharePath,
  shareRemixPath,
  type ImageShareRecord,
} from '@/lib/server/images/share-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

const CHECKERBOARD =
  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)'

async function loadShare(id: string): Promise<ImageShareRecord | null> {
  if (!isValidShareId(id)) return null
  try {
    return await getImageShare(id)
  } catch (err) {
    console.error('[images/s] read failed:', err instanceof Error ? err.message : err)
    return null
  }
}

function clip(text: string, max: number): string {
  const t = text.trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

function shareTitle(rec: ImageShareRecord): string {
  return rec.prompt ? clip(rec.prompt, 70) : 'Shared image'
}

function shareDescription(rec: ImageShareRecord): string {
  const style = rec.styleLabel ? ` · ${rec.styleLabel}` : ''
  return `Created free with Transovo Images${style}. Remix it free in Images Studio — no sign-up needed.`
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const rec = await loadShare(id)
  if (!rec) {
    return { title: 'Shared image not found', robots: { index: false, follow: true } }
  }
  const title = shareTitle(rec)
  const description = shareDescription(rec)
  const pageUrl = `${siteOrigin}${sharePath(rec.id)}`
  const imageUrl = `${siteOrigin}${shareImagePath(rec.id)}`
  const image = {
    url: imageUrl,
    width: rec.width || undefined,
    height: rec.height || undefined,
    type: rec.mime,
    alt: rec.prompt ? clip(rec.prompt, 140) : 'Image created with Transovo Images',
  }
  return {
    title,
    description,
    alternates: { canonical: pageUrl },
    openGraph: {
      title,
      description,
      url: pageUrl,
      type: 'website',
      siteName: 'Transovo',
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  }
}

export default async function SharedImagePage({ params }: Props) {
  const { id } = await params
  if (!isValidShareId(id)) notFound()
  const rec = await loadShare(id)
  if (!rec) notFound()

  const imageSrc = shareImagePath(rec.id)
  const remixHref = shareRemixPath(rec)
  const downloadName = `transovo-${rec.id}.${shareImageExtension(rec.mime)}`
  const created = rec.createdAt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

  return (
    <main
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10"
      data-testid="shared-image-page"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10">
        <section
          aria-label="Shared image"
          className="flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-5"
        >
          <div
            className="flex w-full items-center justify-center rounded-xl"
            style={
              rec.transparent
                ? { backgroundColor: '#f8fafc', backgroundImage: CHECKERBOARD, backgroundSize: '18px 18px', backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0px' }
                : undefined
            }
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageSrc}
              alt={rec.prompt ? clip(rec.prompt, 140) : 'Image created with Transovo Images'}
              width={rec.width || undefined}
              height={rec.height || undefined}
              className="h-auto max-h-[78vh] w-auto max-w-full rounded-lg object-contain"
              data-testid="shared-image"
            />
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-5" aria-label="Image details">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Made with Transovo Images
          </div>

          <div>
            <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Prompt</h1>
            <p
              className="mt-2 whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-3.5 text-sm leading-relaxed text-slate-700"
              data-testid="shared-image-prompt"
            >
              {rec.prompt || 'No prompt was saved with this image.'}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            {rec.styleLabel ? (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <dt className="text-xs text-slate-500">Style</dt>
                <dd className="mt-0.5 truncate font-medium text-slate-800" data-testid="shared-image-style">
                  {rec.styleLabel}
                </dd>
              </div>
            ) : null}
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <dt className="text-xs text-slate-500">Size</dt>
              <dd className="mt-0.5 font-medium text-slate-800">
                {rec.width && rec.height ? `${rec.width} × ${rec.height}` : rec.aspectRatio}
                {rec.transparent ? ' · Transparent PNG' : ''}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <dt className="text-xs text-slate-500">Shared</dt>
              <dd className="mt-0.5 font-medium text-slate-800">{created}</dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col xl:flex-row">
            <Link
              href={remixHref}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
              data-testid="shared-image-remix"
            >
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              Remix in Images Studio
            </Link>
            <a
              href={imageSrc}
              download={downloadName}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
              data-testid="shared-image-download"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download
            </a>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4">
            <p className="text-sm font-medium text-slate-800">Remix this free on Transovo →</p>
            <p className="mt-1 text-sm text-slate-600">
              Create logos, transparent PNGs, stickers, and 3D art in seconds. Free, no sign-up required.
            </p>
            <Link
              href="/images"
              className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-slate-900 underline-offset-4 hover:underline"
            >
              Open Images Studio
            </Link>
          </div>
        </section>
      </div>
    </main>
  )
}
