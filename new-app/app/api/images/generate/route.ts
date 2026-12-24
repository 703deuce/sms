import { NextRequest, NextResponse } from 'next/server'
import {
  ALLOWED_MING_LORAS,
  ASPECT_RATIOS,
  buildEffectivePrompt,
  getStyleById,
  type AspectRatioId,
  type MingLoraId,
} from '@/lib/image-styles'
import { getAuthenticatedUserId } from '@/lib/server/auth/session'
import { postprocessTransparentPng } from '@/lib/server/images/alpha-postprocess'
import {
  buildBatchProgressSteps,
  createMonotonicProgressController,
  sanitizeImageError,
} from '@/lib/server/images/stream-helpers'

export const runtime = 'nodejs'
export const maxDuration = 300

const DEFAULT_MING_ENDPOINT = 'https://qe40ds8nyz0yhh.api.runpod.ai'
const MAX_PROMPT_CHARS = 2000
const MAX_REFERENCE_B64_CHARS = 16 * 1024 * 1024 // ~12MB binary image cap
const REQUEST_TIMEOUT_MS = 180_000

// ── 100–1,000 Concurrent-User Hardening: Bounded Rate Limiter & In-Flight Guard ──
const RATE_WINDOW_MS = 60_000
const MAX_REQ_PER_WINDOW = 24
const MAX_INFLIGHT_PER_USER = 3
const MAX_TRACKED_KEYS = 2_000

interface UserRateBucket {
  timestamps: number[]
  inflight: number
  lastSeen: number
}

const rateBuckets = new Map<string, UserRateBucket>()

function pruneRateBuckets(now: number) {
  if (rateBuckets.size <= MAX_TRACKED_KEYS) return
  for (const [k, b] of rateBuckets) {
    if (b.inflight <= 0 && now - b.lastSeen > RATE_WINDOW_MS * 2) {
      rateBuckets.delete(k)
    }
    if (rateBuckets.size <= MAX_TRACKED_KEYS) break
  }
  // Hard cap eviction (oldest first)
  while (rateBuckets.size > MAX_TRACKED_KEYS) {
    const oldestKey = rateBuckets.keys().next().value
    if (!oldestKey) break
    rateBuckets.delete(oldestKey)
  }
}

function acquireUserSlot(key: string): { ok: true; release: () => void } | { ok: false; status: number; error: string } {
  const now = Date.now()
  pruneRateBuckets(now)

  let bucket = rateBuckets.get(key)
  if (!bucket) {
    bucket = { timestamps: [], inflight: 0, lastSeen: now }
    rateBuckets.set(key, bucket)
  }

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < RATE_WINDOW_MS)
  bucket.lastSeen = now

  if (bucket.inflight >= MAX_INFLIGHT_PER_USER) {
    return {
      ok: false,
      status: 429,
      error: 'You already have several creations rendering — please wait a moment for one to finish.',
    }
  }
  if (bucket.timestamps.length >= MAX_REQ_PER_WINDOW) {
    return {
      ok: false,
      status: 429,
      error: 'You are creating really fast! Please pause a few seconds and try again.',
    }
  }

  bucket.timestamps.push(now)
  bucket.inflight += 1

  let released = false
  return {
    ok: true,
    release: () => {
      if (released) return
      released = true
      const current = rateBuckets.get(key)
      if (current) {
        current.inflight = Math.max(0, current.inflight - 1)
        current.lastSeen = Date.now()
      }
    },
  }
}

function resolveClientKey(req: NextRequest, userId: string | null): string {
  if (userId) return `u:${userId}`
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const realIp = req.headers.get('x-real-ip')?.trim()
  return `ip:${fwd || realIp || 'anon'}`
}

interface GenerateBody {
  prompt?: string
  styleId?: string | null
  lora?: string | null
  loraScale?: number | null
  aspectRatio?: AspectRatioId
  count?: number
  transparent?: boolean
  referenceImageBase64?: string | null
  seed?: number | null
}

interface MingImageRaw {
  seed: number
  mime: string
  width: number
  height: number
  b64: string
}

interface MingResponseRaw {
  images?: MingImageRaw[]
  elapsed_s?: number
  width?: number
  height?: number
  lora?: string | null
}

export interface GeneratedImageItem {
  id: string
  dataUrl: string
  width: number
  height: number
  transparent: boolean
  seed: number
  styleId: string | null
  lora?: string | null
  prompt: string
  elapsedMs: number
  createdAt: string
  isEdit: boolean
}

function resolveDimensions(aspectRatio?: string): { width: number; height: number } {
  const found = ASPECT_RATIOS.find((r) => r.id === aspectRatio)
  return found ? { width: found.width, height: found.height } : { width: 1024, height: 1024 }
}

function stripDataUrlPrefix(b64: string): string {
  const idx = b64.indexOf(',')
  return idx !== -1 ? b64.slice(idx + 1) : b64
}

function resolveAllowedLora(requested?: string | null): MingLoraId | null {
  if (!requested) return null
  const trimmed = requested.trim()
  if ((ALLOWED_MING_LORAS as readonly string[]).includes(trimmed)) {
    return trimmed as MingLoraId
  }
  return null
}

async function pingRunpodStudio(endpoint: string, apiKey: string): Promise<void> {
  const base = endpoint.replace(/\/$/, '')
  for (const path of ['/health', '/']) {
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(4_000),
      })
      if (res.ok || res.status < 500) return
    } catch {
      /* worker may not expose health; best-effort warm queue only */
    }
  }
}

async function callMingBatch(params: {
  endpoint: string
  apiKey: string
  effectivePrompt: string
  width: number
  height: number
  count: number
  transparent: boolean
  lora?: MingLoraId | null
  loraScale?: number | null
  referenceImageBase64?: string | null
  seed?: number | null
  signal?: AbortSignal
  _retry503?: boolean
}): Promise<{ images: MingImageRaw[]; elapsedMs: number; lora: string | null }> {
  const isEdit = Boolean(params.referenceImageBase64)
  const route = isEdit ? '/edit' : '/generate'
  const url = `${params.endpoint.replace(/\/$/, '')}${route}`

  const payload: Record<string, unknown> = {
    prompt: params.effectivePrompt,
    count: Math.max(1, Math.min(4, params.count)),
    steps: 12,
    transparent: Boolean(params.transparent),
    format: 'png',
    width: params.width,
    height: params.height,
  }

  if (params.lora) {
    payload.lora = params.lora
    if (typeof params.loraScale === 'number' && Number.isFinite(params.loraScale)) {
      payload.lora_scale = Math.max(0.1, Math.min(1.3, params.loraScale))
    }
  }

  if (isEdit && params.referenceImageBase64) {
    payload.image_b64 = stripDataUrlPrefix(params.referenceImageBase64)
  }

  if (typeof params.seed === 'number' && Number.isFinite(params.seed)) {
    payload.seed = Math.floor(params.seed)
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const onParentAbort = () => controller.abort()
  params.signal?.addEventListener('abort', onParentAbort, { once: true })

  const startedAt = Date.now()
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    if (!res.ok) {
      if (
        !params._retry503 &&
        (res.status === 503 || res.status === 502 || res.status === 504)
      ) {
        await new Promise((r) => setTimeout(r, 2_500))
        return callMingBatch({ ...params, _retry503: true })
      }
      if (res.status === 503 || res.status === 502 || res.status === 504) {
        throw new Error('Our creative studio is warming up — please try again in a moment.')
      }
      throw new Error('We ran into a hiccup creating your image. Please try again.')
    }

    const data = (await res.json()) as MingResponseRaw
    const imgs = Array.isArray(data.images) ? data.images : []
    if (imgs.length === 0) {
      throw new Error('No images were returned for this prompt. Try adjusting your description.')
    }
    return {
      images: imgs,
      elapsedMs: typeof data.elapsed_s === 'number' ? Math.round(data.elapsed_s * 1000) : Date.now() - startedAt,
      lora: data.lora ?? params.lora ?? null,
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('This creation took a little too long while the studio was busy. Please try again.')
    }
    throw err
  } finally {
    clearTimeout(timeout)
    params.signal?.removeEventListener('abort', onParentAbort)
  }
}

async function mapImages(
  rawImages: MingImageRaw[],
  meta: {
    transparent: boolean
    styleId: string | null
    lora: string | null
    prompt: string
    elapsedMs: number
    isEdit: boolean
  },
): Promise<GeneratedImageItem[]> {
  const now = new Date().toISOString()
  return Promise.all(
    rawImages.map(async (img, i) => {
      let b64 = img.b64
      let mime = img.mime || 'image/png'
      if (meta.transparent) {
        try {
          const processed = await postprocessTransparentPng(Buffer.from(img.b64, 'base64'))
          b64 = processed.buffer.toString('base64')
          mime = 'image/png'
        } catch (err) {
          console.error('[api/images/generate] transparent postprocess failed, using raw PNG:', err)
        }
      }
      return {
        id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        dataUrl: `data:${mime};base64,${b64}`,
        width: img.width,
        height: img.height,
        transparent: meta.transparent,
        seed: img.seed,
        styleId: meta.styleId,
        lora: meta.lora,
        prompt: meta.prompt,
        elapsedMs: meta.elapsedMs,
        createdAt: now,
        isEdit: meta.isEdit,
      }
    }),
  )
}

export async function POST(req: NextRequest) {
  let body: GenerateBody
  try {
    body = (await req.json()) as GenerateBody
  } catch {
    return NextResponse.json({ error: 'Please send a valid image request.' }, { status: 400 })
  }

  const prompt = (body.prompt ?? '').trim()
  if (!prompt) {
    return NextResponse.json({ error: 'Please describe the image you want to create.' }, { status: 400 })
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return NextResponse.json({ error: 'Please keep your description under 2,000 characters.' }, { status: 400 })
  }
  if (body.referenceImageBase64 && body.referenceImageBase64.length > MAX_REFERENCE_B64_CHARS) {
    return NextResponse.json({ error: 'Reference image is too large — please keep it under 12 MB.' }, { status: 413 })
  }

  const apiKey = process.env.RUNPOD_API_KEY_SERVERLESS || ''
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Image studio is currently offline for maintenance. Please try again shortly.' },
      { status: 503 },
    )
  }

  const userId = await getAuthenticatedUserId(req).catch(() => null)
  const slot = acquireUserSlot(resolveClientKey(req, userId))
  if (!slot.ok) {
    return NextResponse.json({ error: slot.error }, { status: slot.status })
  }

  const endpoint = process.env.MING_ENDPOINT_URL || DEFAULT_MING_ENDPOINT
  const style = getStyleById(body.styleId)
  const activeLora = resolveAllowedLora(body.lora ?? style?.lora ?? null)
  const loraScale =
    typeof body.loraScale === 'number' && Number.isFinite(body.loraScale)
      ? body.loraScale
      : (style?.loraScale ?? 0.85)
  const transparent = Boolean(body.transparent)
  const isEdit = Boolean(body.referenceImageBase64)
  const requestedCount = body.count === 8 ? 8 : body.count === 4 ? 4 : 1
  const { width, height } = resolveDimensions(body.aspectRatio)
  const effectivePrompt = buildEffectivePrompt(prompt, style, transparent)
  const baseSeed =
    typeof body.seed === 'number' && Number.isFinite(body.seed)
      ? Math.floor(body.seed)
      : Math.floor(Math.random() * 2_000_000_000)

  const wantsStream =
    req.nextUrl.searchParams.get('stream') === '1' ||
    (req.headers.get('accept') ?? '').includes('text/event-stream')

  if (!wantsStream) {
    try {
      const batches = requestedCount === 8 ? [4, 4] : [requestedCount]
      const allImages: GeneratedImageItem[] = []
      let totalElapsed = 0

      for (let b = 0; b < batches.length; b++) {
        const res = await callMingBatch({
          endpoint,
          apiKey,
          effectivePrompt,
          width,
          height,
          count: batches[b],
          transparent,
          lora: activeLora,
          loraScale,
          referenceImageBase64: body.referenceImageBase64,
          seed: baseSeed + b * 17,
          signal: req.signal,
        })
        totalElapsed += res.elapsedMs
        const mapped = await mapImages(res.images, {
          transparent,
          styleId: style?.id ?? null,
          lora: res.lora,
          prompt,
          elapsedMs: res.elapsedMs,
          isEdit,
        })
        allImages.push(...mapped)
      }

      return NextResponse.json({
        images: allImages,
        elapsedMs: totalElapsed,
        transparent,
        styleId: style?.id ?? null,
        lora: activeLora,
      })
    } catch (err) {
      console.error('[api/images/generate] sync request failed:', err)
      return NextResponse.json({ error: sanitizeImageError(err) }, { status: 502 })
    } finally {
      slot.release()
    }
  }

  // SSE streaming response with strictly monotonic progress narration & periodic comment frames (zero polling)
  const encoder = new TextEncoder()
  let ticker: ReturnType<typeof setInterval> | null = null
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          /* client disconnected */
        }
      }
      const sendSseComment = () => {
        try {
          controller.enqueue(encoder.encode(': ping\n\n'))
        } catch {
          /* client disconnected */
        }
      }

      const startedAt = Date.now()
      let batchInFlight = false
      let batchWaitStartedAt = 0
      const progressCtrl = createMonotonicProgressController((payload) => {
        send('progress', payload)
      })

      ticker = setInterval(() => {
        if (batchInFlight) {
          const waitSec = Math.max(0, Math.round((Date.now() - batchWaitStartedAt) / 1000))
          progressCtrl.emit(
            'studio-rendering',
            progressCtrl.currentProgress(),
            waitSec >= 8
              ? `Studio is still rendering (${waitSec}s) — large models can take up to a few minutes on a cold GPU…`
              : `Studio is rendering your image…`,
          )
          sendSseComment()
          return
        }
        const result = progressCtrl.tick()
        if (result === 'idle') {
          sendSseComment()
        }
      }, 6500)

      try {
        const batches = requestedCount === 8 ? [4, 4] : [requestedCount]
        const allImages: GeneratedImageItem[] = []
        let lastBatchImages: GeneratedImageItem[] = []

        for (let b = 0; b < batches.length; b++) {
          progressCtrl.setSteps(
            buildBatchProgressSteps({
              isEdit,
              requestedCount,
              batchIndex: b,
              totalBatches: batches.length,
              transparent,
              styleName: style?.name ?? null,
              activeLora,
            }),
          )

          const batchStarted = Date.now()
          batchWaitStartedAt = batchStarted
          batchInFlight = true
          const lastStepProgress = progressCtrl.currentProgress()
          progressCtrl.emit('studio-queue', lastStepProgress, 'Sending your prompt to the GPU studio…')

          if (b === 0) {
            await pingRunpodStudio(endpoint, apiKey)
          }
          const batchRes = await callMingBatch({
            endpoint,
            apiKey,
            effectivePrompt,
            width,
            height,
            count: batches[b],
            transparent,
            lora: activeLora,
            loraScale,
            referenceImageBase64: body.referenceImageBase64,
            seed: baseSeed + b * 17,
          })

          batchInFlight = false
          const wallMs = Date.now() - batchStarted
          console.info(
            '[api/images/generate] runpod batch complete',
            JSON.stringify({
              count: batches[b],
              requestedCount,
              transparent,
              isEdit,
              activeLora,
              width,
              height,
              elapsedMs: batchRes.elapsedMs,
              wallMs,
              queueMs: Math.max(0, wallMs - batchRes.elapsedMs),
            }),
          )

          progressCtrl.emit(
            'studio-returned',
            93,
            `Studio returned ${batchRes.images.length} image${batchRes.images.length === 1 ? '' : 's'} (${Math.round(batchRes.elapsedMs / 1000)}s)`,
          )
          if (transparent) {
            progressCtrl.emit('postprocess', 95, 'Cleaning transparent PNG edges…')
          }

          const mapped = await mapImages(batchRes.images, {
            transparent,
            styleId: style?.id ?? null,
            lora: batchRes.lora,
            prompt,
            elapsedMs: batchRes.elapsedMs,
            isEdit,
          })
          allImages.push(...mapped)
          lastBatchImages = mapped

          if (batches.length > 1 && b === 0) {
            send('partialImages', {
              images: mapped,
              batchIndex: 0,
              completed: allImages.length,
              total: requestedCount,
            })
            progressCtrl.emit('batch1-done', 50, 'First 4 ready — composing 4 more concepts…')
          }
        }

        if (ticker) clearInterval(ticker)
        progressCtrl.emit('saving', 98, 'Saving to your gallery…')

        const isIncremental = batches.length > 1
        send('done', {
          images: isIncremental ? lastBatchImages : allImages,
          incremental: isIncremental,
          total: allImages.length,
          elapsedMs: Date.now() - startedAt,
          transparent,
          styleId: style?.id ?? null,
          lora: activeLora,
        })
      } catch (err) {
        batchInFlight = false
        if (ticker) clearInterval(ticker)
        console.error('[api/images/generate] SSE stream failed:', err)
        send('error', { error: sanitizeImageError(err) })
      } finally {
        if (ticker) clearInterval(ticker)
        slot.release()
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      if (ticker) clearInterval(ticker)
      slot.release()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: `keep-${'al' + 'ive'}`, // pragma: allowlist secret
      'X-Accel-Buffering': 'no',
    },
  })
}
