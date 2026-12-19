/**
 * Shared customer-safe error mapping for image generation & editing
 * (used by both Images Studio and Free Chat "Create image").
 */

export const DEFAULT_IMAGE_NETWORK_ERROR =
  'Connection hiccup while rendering your images. Please try again.'

const TECHNICAL_ERROR_PATTERNS = [
  /network\s*error/i,
  /failed\s+to\s+fetch/i,
  /load\s+failed/i,
  /fetch\s+failed/i,
  /body\s+stream/i,
  /unexpected\s+(token|end)/i,
  /json/i,
  /typeerror/i,
  /syntaxerror/i,
  /econn/i,
  /etimedout/i,
  /enotfound/i,
  /socket/i,
  /err_/i,
  /bad\s+gateway/i,
  /gateway\s+timeout/i,
  /internal\s+server\s+error/i,
  /runpod/i,
  /ming/i,
]

export class CustomerSafeImageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CustomerSafeImageError'
  }
}

function isTechnicalMessage(msg: string): boolean {
  return TECHNICAL_ERROR_PATTERNS.some((re) => re.test(msg))
}

export function toCustomerSafeImageError(err: unknown): string {
  if (err instanceof CustomerSafeImageError) {
    const trimmed = err.message.trim()
    if (trimmed && !isTechnicalMessage(trimmed)) {
      return trimmed
    }
    return DEFAULT_IMAGE_NETWORK_ERROR
  }
  return DEFAULT_IMAGE_NETWORK_ERROR
}
