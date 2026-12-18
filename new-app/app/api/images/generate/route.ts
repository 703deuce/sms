import { NextRequest, NextResponse } from 'next/server'
import {
  ASPECT_RATIOS,
  buildEffectivePrompt,
  getStyleById,
  type AspectRatioId,
} from '@/lib/image-styles'

export const runtime = 'nodejs'
export const maxDuration = 300

const DEFAULT_MING_ENDPOINT = 'https://qe40ds8nyz0yhh.api.runpod.ai'

interface GenerateBody {
  prompt?: string
  styleId?: string | null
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
}

export interface GeneratedImageItem {
  id: string
  dataUrl: string
  width: number
  height: number
  transparent: boolean
  seed: number
  styleId: string | null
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

async function callMingBatch(params: {
  endpoint: string
  apiKey: string
  effectivePrompt: string
  width: number
  height: number
  count: number
  transparent: boolean
  referenceImageBase64?: string | null
  seed?: number | null
  signal?: AbortSignal
}): Promise<{ images: MingImageRaw[]; elapsedMs: number }> {
  const isEdit = Boolean(params.referenceImageBase64)
  const route = isEdit ? '/edit' : '/generate'
  const url = `${params.endpoint.replace(/\/$/, '')}${route}`

  const payload: Record<string, unknown> = {
    prompt: params.effectivePrompt,
    count: Math.max(1, Math.min(4, params.count)),
    steps: 12,
    transparent: Boolean(params.transparent),
    format: 'png',
  }

  if (isEdit && params.referenceImageBase64) {
    payload.image_b64 = stripDataUrlPrefix(params.referenceImageBase64)
  } else {
    payload.width = params.width
    payload.height = params.height
  }

  if (typeof params.seed === 'number' && Number.isFinite(params.seed)) {
    payload.seed = Math.floor(params.seed)
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 180_000)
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

function mapImages(
  rawImages: MingImageRaw[],
  meta: {
    transparent: boolean
    styleId: string | null
    prompt: string
    elapsedMs: number
    isEdit: boolean
  },
): GeneratedImageItem[] {
  const now = new Date().toISOString()
  return rawImages.map((img, i) => ({
    id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
    dataUrl: `data:${img.mime || 'image/png'};base64,${img.b64}`,
    width: img.width,
    height: img.height,
    transparent: meta.transparent,
    seed: img.seed,
    styleId: meta.styleId,
    prompt: meta.prompt,
    elapsedMs: meta.elapsedMs,
    createdAt: now,
    isEdit: meta.isEdit,
  }))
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
  if (prompt.length > 2000) {
    return NextResponse.json({ error: 'Please keep your description under 2,000 characters.' }, { status: 400 })
  }

  const apiKey = process.env.RUNPOD_API_KEY_SERVERLESS || ''
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Image studio is currently offline for maintenance. Please try again shortly.' },
      { status: 503 },
    )
  }

  const endpoint = process.env.MING_ENDPOINT_URL || DEFAULT_MING_ENDPOINT
  const style = getStyleById(body.styleId)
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
          referenceImageBase64: body.referenceImageBase64,
          seed: baseSeed + b * 17,
          signal: req.signal,
        })
        totalElapsed += res.elapsedMs
        allImages.push(
          ...mapImages(res.images, {
            transparent,
            styleId: style?.id ?? null,
            prompt,
            elapsedMs: res.elapsedMs,
            isEdit,
          }),
        )
      }

      return NextResponse.json({
        images: allImages,
        elapsedMs: totalElapsed,
        transparent,
        styleId: style?.id ?? null,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create your image right now.'
      return NextResponse.json({ error: msg }, { status: 502 })
    }
  }

  // SSE streaming response with smooth plain-language progress narration
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          /* client disconnected */
        }
      }

      const startedAt = Date.now()
      const stages = isEdit
        ? [
            { progress: 15, message: 'Preparing your reference image…' },
            { progress: 42, message: 'Applying your creative edits…' },
            { progress: 74, message: transparent ? 'Refining crisp details & transparency…' : 'Refining crisp details & lighting…' },
            { progress: 90, message: 'Finishing touches…' },
          ]
        : requestedCount === 1
          ? [
              { progress: 14, message: 'Setting up your studio…' },
              { progress: 45, message: style ? `Composing your ${style.name} concept…` : 'Composing your concept…' },
              { progress: 76, message: transparent ? 'Refining crisp details & transparency…' : 'Refining crisp details & lighting…' },
              { progress: 90, message: 'Polishing your artwork…' },
            ]
          : [
              { progress: 12, message: 'Setting up your studio…' },
              { progress: 38, message: `Composing ${requestedCount} concepts…` },
              { progress: 68, message: transparent ? 'Refining crisp details & transparency…' : 'Refining lighting, color & crisp detail…' },
              { progress: 88, message: 'Preparing your gallery…' },
            ]

      let stageIdx = 0
      send('progress', { stage: 'setup', progress: stages[0].progress, message: stages[0].message })

      const ticker = setInterval(() => {
        stageIdx = Math.min(stageIdx + 1, stages.length - 1)
        const s = stages[stageIdx]
        send('progress', { stage: 'working', progress: s.progress, message: s.message })
      }, 6500)

      try {
        const batches = requestedCount === 8 ? [4, 4] : [requestedCount]
        const allImages: GeneratedImageItem[] = []

        for (let b = 0; b < batches.length; b++) {
          if (b === 1) {
            send('progress', {
              stage: 'batch2',
              progress: 58,
              message: 'First 4 ready — composing 4 more concepts…',
            })
          }

          const batchRes = await callMingBatch({
            endpoint,
            apiKey,
            effectivePrompt,
            width,
            height,
            count: batches[b],
            transparent,
            referenceImageBase64: body.referenceImageBase64,
            seed: baseSeed + b * 17,
            signal: req.signal,
          })

          const mapped = mapImages(batchRes.images, {
            transparent,
            styleId: style?.id ?? null,
            prompt,
            elapsedMs: batchRes.elapsedMs,
            isEdit,
          })
          allImages.push(...mapped)

          if (batches.length > 1 && b === 0) {
            send('partialImages', { images: mapped, completed: allImages.length, total: requestedCount })
          }
        }

        clearInterval(ticker)
        send('progress', { stage: 'saving', progress: 98, message: 'Saving to your gallery…' })
        send('done', {
          images: allImages,
          elapsedMs: Date.now() - startedAt,
          transparent,
          styleId: style?.id ?? null,
        })
      } catch (err) {
        clearInterval(ticker)
        const msg = err instanceof Error ? err.message : 'Unable to create your image right now.'
        send('error', { error: msg })
      } finally {
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
