import type { AspectRatioId, ImageStylePreset } from '@/lib/image-styles'
import type { StoredCreation } from '@/components/images-studio/images-studio-types'

export interface ImageGeneratePayloadInput {
  prompt: string
  style?: ImageStylePreset | null
  aspectRatio: AspectRatioId
  count: number
  transparent: boolean
  referenceImage?: string | null
  seed?: number
}

/**
 * Builds the POST /api/images/generate request body matching the backend contract.
 * DEF-IMG-01: Sends referenceImageBase64 (never legacy referenceImage) so image-to-image edits work.
 */
export function buildImageGeneratePayload(input: ImageGeneratePayloadInput) {
  return {
    prompt: input.prompt,
    styleId: input.style?.id ?? null,
    lora: input.style?.lora ?? null,
    loraScale: input.style?.loraScale ?? null,
    aspectRatio: input.aspectRatio,
    count: input.count,
    transparent: input.transparent,
    referenceImageBase64: input.referenceImage ?? undefined,
    seed: input.seed,
  }
}

/**
 * Accumulates streamed SSE image batches across `partialImages` and `done` frames without
 * dropping Batch 1 or duplicating images by ID (DEF-IMG-02).
 */
export function mergeStreamedImageBatch(
  accumulated: StoredCreation[],
  incoming: StoredCreation[],
  incremental: boolean,
): { all: StoredCreation[]; added: StoredCreation[] } {
  if (!incremental && accumulated.length === 0) {
    return { all: [...incoming], added: [...incoming] }
  }
  const seen = new Set(accumulated.map((img) => img.id))
  const added: StoredCreation[] = []
  for (const img of incoming) {
    if (!seen.has(img.id)) {
      seen.add(img.id)
      added.push(img)
    }
  }
  return {
    all: [...accumulated, ...added],
    added,
  }
}

export interface ResolvedStudioUrlParams {
  hasUrlParams: boolean
  prompt: string
  styleId: string | null
  aspectRatio?: AspectRatioId
  transparent?: boolean
  autorun: boolean
}

/**
 * Parses /images URL query parameters, resolving legacy style aliases and enabling
 * autoTransparent styles by default unless transparent=0/false is explicitly specified (DEF-IMG-06).
 */
export function resolveStudioUrlParams(
  search: string,
  lookupStyle: (id?: string | null) => ImageStylePreset | undefined,
  validRatios: readonly { id: AspectRatioId }[],
): ResolvedStudioUrlParams {
  const sp = new URLSearchParams(search)
  const qPrompt = sp.get('prompt')?.trim().slice(0, 1200) ?? ''
  const qStyle = sp.get('style')
  const qRatio = sp.get('ratio') as AspectRatioId | null
  const qTrans = sp.get('transparent')
  const qAutorun = sp.get('autorun') === '1'
  const hasUrlParams = Boolean(qPrompt || qStyle || qRatio || qTrans || qAutorun || sp.get('src') || sp.get('mode'))

  const resolvedStyle = qStyle ? lookupStyle(qStyle) : undefined
  const styleId = resolvedStyle ? resolvedStyle.id : null
  const aspectRatio = qRatio && validRatios.some((a) => a.id === qRatio) ? qRatio : undefined
  const explicitTransFalse = qTrans === '0' || qTrans === 'false'
  const transparent =
    qTrans === '1' || qTrans === 'true'
      ? true
      : !explicitTransFalse && Boolean(resolvedStyle?.autoTransparent)
        ? true
        : undefined

  return {
    hasUrlParams,
    prompt: qPrompt,
    styleId,
    aspectRatio,
    transparent,
    autorun: qAutorun,
  }
}
