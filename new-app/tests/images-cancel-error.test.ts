import { describe, expect, it } from 'vitest'
import {
  ImageGenerationCancelledError,
  sanitizeImageError,
} from '@/lib/server/images/stream-helpers'

describe('images generate cancel vs timeout', () => {
  it('maps user cancel to a clear customer message, not studio timeout copy', () => {
    expect(sanitizeImageError(new ImageGenerationCancelledError())).toBe('Generation cancelled.')
    expect(sanitizeImageError(new DOMException('Aborted', 'AbortError'))).toBe('Generation cancelled.')
  })

  it('still maps provider timeout AbortError separately when not cancelled', () => {
    expect(
      sanitizeImageError(
        new Error('This creation took a little too long while the studio was busy. Please try again.'),
      ),
    ).toContain('too long')
  })
})