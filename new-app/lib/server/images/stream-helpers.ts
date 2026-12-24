export interface ProgressEventPayload {
  stage: string
  progress: number
  message: string
}

export interface ProgressStep {
  progress: number
  message: string
}

export interface MonotonicProgressController {
  emit: (stage: string, progress: number, message: string) => boolean
  setSteps: (steps: ProgressStep[]) => void
  tick: () => 'progress' | 'idle'
  currentProgress: () => number
}

const SAFE_CUSTOMER_MESSAGES = [
  'Our creative studio is warming up',
  'We ran into a hiccup creating your image',
  'No images were returned for this prompt',
  'This creation took a little too long while the studio was busy',
  'Please send a valid image request',
  'Please describe the image you want to create',
  'Please keep your description under',
  'Reference image is too large',
  'Image studio is currently offline',
  'You already have several creations rendering',
  'You are creating really fast',
  'The connection to our image studio was interrupted',
  'Unable to create your image right now',
]

/**
 * Ensures raw Node/undici/provider error strings ("network error", "fetch failed",
 * "ECONNRESET", "terminated", stack traces, etc.) never leak to the client UI.
 */
export function sanitizeImageError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError') {
      return 'This creation took a little too long while the studio was busy. Please try again.'
    }
    const msg = err.message.trim()
    if (SAFE_CUSTOMER_MESSAGES.some((prefix) => msg.startsWith(prefix))) {
      return msg
    }
    const lower = msg.toLowerCase()
    if (
      lower.includes('network') ||
      lower.includes('fetch failed') ||
      lower.includes('econnreset') ||
      lower.includes('etimedout') ||
      lower.includes('socket') ||
      lower.includes('terminated') ||
      lower.includes('aborted')
    ) {
      return 'The connection to our image studio was interrupted. Please try again.'
    }
  }
  return 'Unable to create your image right now. Please try again.'
}

/**
 * Returns batch-scoped progress steps so multi-batch 8x streams never jump backwards
 * (e.g. batch 1 caps at 46%, batch 1 complete = 50%, batch 2 progresses 58% -> 92%).
 */
export function buildBatchProgressSteps(params: {
  isEdit: boolean
  requestedCount: number
  batchIndex: number
  totalBatches: number
  transparent: boolean
  styleName?: string | null
  activeLora?: string | null
}): ProgressStep[] {
  const { isEdit, requestedCount, batchIndex, totalBatches, transparent, styleName, activeLora } = params

  if (totalBatches > 1) {
    if (batchIndex === 0) {
      return [
        { progress: 10, message: activeLora ? `Loading ${styleName ?? 'custom'} style model…` : 'Setting up your studio…' },
        { progress: 22, message: 'Composing your first 4 concepts…' },
        { progress: 34, message: transparent ? 'Refining crisp details & transparency (1–4)…' : 'Refining lighting & color (1–4)…' },
        { progress: 44, message: 'Finishing your first 4 concepts…' },
        { progress: 46, message: 'Preparing first 4 previews…' },
      ]
    }
    return [
      { progress: 58, message: 'First 4 ready — composing 4 more concepts…' },
      { progress: 70, message: transparent ? 'Refining crisp details & transparency (5–8)…' : 'Refining lighting & color (5–8)…' },
      { progress: 82, message: 'Polishing your final 4 concepts…' },
      { progress: 92, message: 'Almost ready — wrapping up all 8 images…' },
    ]
  }

  if (isEdit) {
    return [
      { progress: 15, message: 'Preparing your reference image…' },
      { progress: 42, message: 'Applying your creative edits…' },
      { progress: 74, message: transparent ? 'Refining crisp details & transparency…' : 'Refining crisp details & lighting…' },
      { progress: 92, message: 'Finishing touches…' },
    ]
  }

  if (requestedCount === 1) {
    return [
      { progress: 14, message: activeLora ? `Loading ${styleName ?? 'custom'} style model…` : 'Setting up your studio…' },
      { progress: 45, message: styleName ? `Composing your ${styleName} concept…` : 'Composing your concept…' },
      { progress: 76, message: transparent ? 'Refining crisp details & transparency…' : 'Refining crisp details & lighting…' },
      { progress: 92, message: 'Polishing your artwork…' },
    ]
  }

  return [
    { progress: 12, message: activeLora ? `Loading ${styleName ?? 'custom'} style model…` : 'Setting up your studio…' },
    { progress: 38, message: `Composing ${requestedCount} concepts…` },
    { progress: 68, message: transparent ? 'Refining crisp details & transparency…' : 'Refining lighting, color & crisp detail…' },
    { progress: 92, message: 'Polishing your gallery…' },
  ]
}

/**
 * Strictly monotonic progress controller:
 * - Never emits a lower progress value than previously emitted.
 * - Never emits duplicate (progress, message) frames.
 * - Returns 'idle' on tick() once the current batch step list is exhausted.
 */
export function createMonotonicProgressController(
  onEmit: (payload: ProgressEventPayload) => void,
): MonotonicProgressController {
  let lastProgress = 0
  let lastMessage = ''
  let steps: ProgressStep[] = []
  let stepIdx = 0

  const emit = (stage: string, progress: number, message: string): boolean => {
    const clamped = Math.max(lastProgress, Math.min(99, Math.round(progress)))
    if (clamped === lastProgress && message === lastMessage) {
      return false
    }
    lastProgress = clamped
    lastMessage = message
    onEmit({ stage, progress: clamped, message })
    return true
  }

  const setSteps = (nextSteps: ProgressStep[]) => {
    steps = nextSteps
    stepIdx = 0
    if (steps.length > 0) {
      emit('working', steps[0].progress, steps[0].message)
    }
  }

  const tick = (): 'progress' | 'idle' => {
    if (stepIdx + 1 < steps.length) {
      stepIdx += 1
      const s = steps[stepIdx]
      const emitted = emit('working', s.progress, s.message)
      return emitted ? 'progress' : 'idle'
    }
    if (lastProgress < 98) {
      const waiting =
        lastMessage.includes('Polishing') || lastMessage.includes('Finishing') || lastMessage.includes('Almost ready')
          ? 'Still rendering your image…'
          : lastMessage
      emit('working', lastProgress + 1, waiting)
      return 'progress'
    }
    return 'idle'
  }

  return {
    emit,
    setSteps,
    tick,
    currentProgress: () => lastProgress,
  }
}
